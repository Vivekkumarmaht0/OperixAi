"""Run under the local Compose API container against real PostgreSQL and Redis."""

import hashlib
import hmac
import json
import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4
from unittest.mock import AsyncMock

import jwt
import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.types.json import Jsonb
from pydantic import SecretStr
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.core.errors import Problem
from app.core.identity import Identity
from app.db.session import authorize, transaction
from app.main import create_app
from app.modules.billing import provider, quotas
from app.modules.billing.service import eligible

BASE = "/api/v1/workspaces"


@pytest.fixture
def stack():
    cfg = settings()
    assert cfg.app_env in {"local", "test"} and cfg.auth_mode == "sandbox"

    def actor():
        subject = str(uuid4())
        email = subject + "@example.com"
        now = datetime.now(UTC)
        token = jwt.encode(
            dict(
                sub=subject,
                email=email,
                iss="urn:operix:local",
                aud="authenticated",
                iat=now,
                exp=now + timedelta(minutes=5),
                role="authenticated",
            ),
            cfg.sandbox_signing_key.get_secret_value(),
            algorithm="HS256",
        )
        return subject, email, {"Authorization": "Bearer " + token}

    url = (
        make_url(cfg.database_url.get_secret_value())
        .set(drivername="postgresql")
        .render_as_string(hide_password=False)
    )
    with TestClient(create_app(cfg)) as client, psycopg.connect(url, autocommit=True) as conn:
        yield client, conn, actor(), actor()


def create(client, auth, key=None, name="Shared shop"):
    response = client.post(
        BASE, headers={**auth, "Idempotency-Key": key or str(uuid4())}, json={"name": name}
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_automatic_account_creation_is_scoped_and_retry_safe(stack):
    client, _, (_, _, owner), (_, _, other) = stack
    path = BASE + "/personal"
    assert client.post(path).status_code == 401
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.post(path, headers=owner), range(2)))
    assert all(result.status_code == 200 for result in responses)
    account = responses[0].json()
    assert responses[1].json() == account and account["role"] == "owner"
    assert client.get(BASE, headers=owner).json() == [account]
    assert client.post(path, headers=other).json()["id"] != account["id"]
    assert client.get(f"{BASE}/{account['id']}/dashboard", headers=owner).status_code == 402
    assert client.get("/api/v1/account/home", headers=owner).json() == {"paid_workspace_id": None}


def test_public_catalog_lists_only_active_plans_and_public_limits(stack):
    client, runtime, _, _ = stack
    code = f"test-{uuid4().hex}"
    url = make_url(os.environ["TEST_MIGRATION_URL"]).set(drivername="postgresql")
    limits = {
        "agents": 1,
        "team_members": 3,
        "ai_messages": 500,
        "ai_tokens": 2000,
        "integrations": 1,
        "knowledge_bytes": 5_000_000,
    }
    insert = """INSERT INTO operix.plans
        (code, name, interval, price_minor, provider_plan_id, active, entitlements, version)
        VALUES (%s, 'Test plan', %s, %s, %s, %s, %s, %s)"""
    with psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as admin:
        try:
            for interval, price in [("week", 9900), ("month", 49950), ("year", 499900)]:
                admin.execute(
                    insert,
                    (
                        code,
                        interval,
                        price,
                        f"{code}-{interval}",
                        True,
                        Jsonb({**limits, "private_flag": True}),
                        2,
                    ),
                )
            admin.execute(insert, (code, "month", 1, None, False, Jsonb(limits), 1))
            with pytest.raises(psycopg.errors.UniqueViolation):
                admin.execute(insert, (code, "month", 1, None, True, Jsonb(limits), 3))
            with pytest.raises(psycopg.errors.CheckViolation):
                admin.execute(insert, (code, "month", -1, None, False, Jsonb(limits), 3))
            with pytest.raises(psycopg.errors.CheckViolation):
                admin.execute(
                    insert, (code, "month", 1, None, False, Jsonb({**limits, "agents": -1}), 3)
                )

            response = client.get("/api/v1/plans")
            assert response.status_code == 200
            plans = [plan for plan in response.json() if plan["code"] == code]
            assert [(plan["interval"], plan["price_minor"]) for plan in plans] == [
                ("week", 9900),
                ("month", 49950),
                ("year", 499900),
            ]
            assert all(plan["limits"] == limits and plan["currency"] == "INR" for plan in plans)
            assert all("provider_plan_id" not in plan and "version" not in plan for plan in plans)
            assert client.post("/api/v1/plans", json={}).status_code == 405
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                runtime.execute("SELECT provider_plan_id FROM operix.plans")
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                runtime.execute("UPDATE operix.public_plans SET price_minor = 1")
        finally:
            admin.execute("DELETE FROM operix.plans WHERE code = %s", (code,))


def test_health_auth_and_retry(stack):
    client, _, (_, _, a), (_, _, b) = stack
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200
    assert client.get(BASE).status_code == 401
    assert client.get(BASE, headers=b).json() == []
    assert client.post(BASE, headers=a, json={"name": "One"}).status_code == 422
    key = str(uuid4())
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = list(pool.map(lambda _: create(client, a, key), range(2)))
    assert first == second
    assert (
        client.post(
            BASE, headers={**a, "Idempotency-Key": key}, json={"name": "Changed"}
        ).status_code
        == 409
    )
    assert len(client.get(BASE, headers=a).json()) == 1
    assert client.get(f"{BASE}/{first}", headers=b).status_code == 404
    assert client.patch(f"{BASE}/{first}", headers=b, json={"name": "Other"}).status_code == 404
    assert (
        client.patch(f"{BASE}/{first}", headers=a, json={"name": "Renamed"}).json()["name"]
        == "Renamed"
    )
    assert len(client.get(f"{BASE}/{first}/audit", headers=a).json()) == 2


def test_invitations_roles_and_revocation(stack):
    client, _, (owner, _, a), (staff, email, b) = stack
    wid = create(client, a)
    path = f"{BASE}/{wid}"
    assert client.delete(path + "/members/" + owner, headers=a).status_code == 409
    assert client.get(path + "/members", headers=b).status_code == 404
    key = str(uuid4())
    headers = {**a, "Idempotency-Key": key}

    def invitation(headers):
        r = client.post(
            path + "/members/invitations", headers=headers, json={"email": email, "role": "viewer"}
        )
        assert r.status_code == 201, r.text
        return r.json()["code"].split(".")[1]

    token = invitation(headers)
    assert invitation(headers) == token
    assert (
        client.post(
            path + "/members/invitations", headers=headers, json={"email": email, "role": "support"}
        ).status_code
        == 409
    )
    spare = invitation({**a, "Idempotency-Key": str(uuid4())})
    accept = path + "/members/invitations/accept"
    assert client.post(accept, headers=a, json={"token": token}).status_code == 404
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(
            pool.map(
                lambda _: client.post(accept, headers=b, json={"token": token}).status_code,
                range(2),
            )
        )
    assert sorted(outcomes) == [204, 404]
    assert client.get(path, headers=b).json()["role"] == "viewer"
    assert client.get(path + "/members", headers=b).status_code == 403
    assert client.get(path + "/audit", headers=b).status_code == 403
    assert client.patch(path, headers=b, json={"name": "Changed"}).status_code == 403
    assert len(client.get(path + "/members", headers=a).json()) == 2
    assert client.delete(path + "/members/" + staff, headers=a).status_code == 204
    assert client.delete(path + "/members/" + staff, headers=a).status_code == 204
    assert client.get(path, headers=b).status_code == 404
    assert client.post(accept, headers=b, json={"token": spare}).status_code == 404
    audit = client.get(path + "/audit", headers=a)
    assert audit.status_code == 200 and email not in audit.text and token not in audit.text


def bind(conn, actor=None, workspace=None):
    if actor:
        conn.execute("SELECT set_config('app.actor_id',%s,true)", (actor,))
    if workspace:
        conn.execute("SELECT set_config('app.workspace_id',%s,true)", (workspace,))


@pytest.mark.parametrize("mode", ["sandbox", "razorpay_test"])
def test_verified_billing_lifecycle(stack, monkeypatch, mode):
    _, runtime, (owner, _, auth), (_, staff_email, staff) = stack
    secret = secrets.token_hex(32)
    checkout_secret = secrets.token_hex(32)
    account = "acc_sandbox" if mode == "sandbox" else "acc_TestFixture"
    cfg = settings().model_copy(
        update={
            "billing_mode": mode,
            "sandbox_billing_secret": SecretStr(secret),
            "razorpay_webhook_secret": SecretStr(secret),
            "razorpay_key_secret": SecretStr(checkout_secret),
            "razorpay_key_id": "rzp_test_fixture",
            "razorpay_account_id": account,
        }
    )
    if mode == "razorpay_test":
        async def create_fixture(_, *, intent, **kwargs):
            return provider.Checkout(f"sub_{intent.hex}", None)

        async def cancel_fixture(_, subscription):
            assert subscription.startswith("sub_")

        monkeypatch.setattr(provider, "create_checkout", create_fixture)
        monkeypatch.setattr(provider, "cancel", cancel_fixture)
        monkeypatch.setattr(provider, "call", AsyncMock(return_value={}))
    plan = f"plan_{uuid4().hex}"
    code = f"test-{uuid4().hex}"
    url = make_url(os.environ["TEST_MIGRATION_URL"]).set(drivername="postgresql")
    limits = dict(
        agents=1,
        team_members=2,
        ai_messages=100,
        ai_tokens=2000,
        integrations=1,
        knowledge_bytes=10000,
        features=["dashboard"],
    )
    with (
        TestClient(create_app(cfg)) as client,
        psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as admin,
    ):
        plan_row = admin.execute(
            """INSERT INTO operix.plans
                (code,name,interval,price_minor,provider_plan_id,active,entitlements,version)
                VALUES (%s,'Monthly test','month',49900,%s,true,%s,1) RETURNING id""",
            (code, plan, Jsonb(limits)),
        ).fetchone()
        assert plan_row
        try:
            workspace = create(client, auth)
            create(client, staff)
            path = f"{BASE}/{workspace}"
            dashboard = path + "/dashboard"
            billing = path + "/billing"
            checkout = billing + "/checkout"
            selection = {"plan_id": str(plan_row[0])}
            assert client.get(dashboard).status_code == 401
            assert client.get(dashboard, headers=staff).status_code == 404
            assert client.get(billing, headers=staff).status_code == 404
            assert client.get(dashboard, headers=auth).status_code == 402

            invite = client.post(
                path + "/members/invitations",
                headers={**auth, "Idempotency-Key": str(uuid4())},
                json={"email": staff_email, "role": "viewer"},
            )
            assert invite.status_code == 201, invite.text
            token = invite.json()["code"].split(".")[1]
            assert (
                client.post(
                    path + "/members/invitations/accept", headers=staff, json={"token": token}
                ).status_code
                == 204
            )
            assert client.post(checkout, headers=staff, json=selection).status_code == 403

            def start_checkout(_):
                response = client.post(checkout, headers=auth, json=selection)
                assert response.status_code == 200, response.text
                assert not response.json()["eligible"]

            with ThreadPoolExecutor(max_workers=2) as pool:
                list(pool.map(start_checkout, range(2)))
            with runtime.transaction():
                bind(runtime, owner, workspace)
                subscriptions = runtime.execute(
                    "SELECT id, provider_subscription_id FROM operix.subscriptions"
                ).fetchall()
            assert len(subscriptions) == 1
            intent, provider_id = subscriptions[0]
            assert provider_id
            with pytest.raises(psycopg.errors.InsufficientPrivilege), runtime.transaction():
                bind(runtime, owner, workspace)
                runtime.execute(
                    "UPDATE operix.subscriptions SET period_start=now(), "
                    "paid_through=now() + interval '1 day' WHERE id=%s",
                    (intent,),
                )
            now = int(datetime.now(UTC).timestamp())
            day = 86400
            beginning = now - day
            ending = beginning + 30 * day
            payment_id = f"pay_{uuid4().hex}"
            if mode == "razorpay_test":
                verify = billing + "/verify"
                receipt = {
                    "razorpay_subscription_id": provider_id,
                    "razorpay_payment_id": payment_id,
                    "razorpay_signature": hmac.new(
                        checkout_secret.encode(),
                        f"{payment_id}|{provider_id}".encode(),
                        hashlib.sha256,
                    ).hexdigest(),
                }
                assert client.post(verify, json=receipt).status_code == 401
                assert client.post(verify, headers=staff, json=receipt).status_code == 403
                forged = {**receipt, "razorpay_signature": "0" * 64}
                assert client.post(verify, headers=auth, json=forged).status_code == 400
                verified = client.post(verify, headers=auth, json=receipt)
                assert verified.status_code == 200, verified.text
                assert verified.json()["state"] == "pending"
                assert not verified.json()["eligible"]
                assert client.get(dashboard, headers=auth).status_code == 402

            def event(
                kind,
                created,
                start=beginning,
                end=ending,
                payment=payment_id,
                event_plan=plan,
                event_workspace=workspace,
                amount=49900,
                forged=False,
            ):
                payload = {
                    "subscription": {
                        "entity": {
                            "id": provider_id,
                            "plan_id": event_plan,
                            "current_start": start,
                            "current_end": end,
                            "notes": {
                                "operix_intent": str(intent),
                                "operix_workspace": event_workspace,
                            },
                        }
                    },
                }
                if kind == "charged":
                    payload["payment"] = {
                        "entity": {
                            "id": payment,
                            "status": "captured",
                            "captured": "1",
                            "amount": amount,
                            "currency": "INR",
                        }
                    }
                raw = json.dumps(
                    {
                        "event": f"subscription.{kind}",
                        "created_at": created,
                        "account_id": account,
                        "payload": payload,
                    }
                ).encode()
                signature = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
                response = client.post(
                    "/api/v1/webhooks/razorpay/billing",
                    content=raw + b" " if forged else raw,
                    headers={"X-Razorpay-Signature": signature},
                )
                return response.status_code

            assert event("activated", now - 3) == 204
            assert client.get(dashboard, headers=auth).status_code == 402
            assert event("charged", now - 2, forged=True) == 401
            assert event("charged", now - 2, event_plan="plan_wrong") == 400
            assert event("charged", now - 2, event_workspace=str(uuid4())) == 400
            assert event("charged", now - 2, amount=1) == 400
            assert client.get(dashboard, headers=auth).status_code == 402

            if mode == "razorpay_test":
                remote_subscription = {
                    "id": provider_id, "plan_id": plan, "status": "active",
                    "start_at": beginning,
                    "notes": {"operix_intent": str(intent), "operix_workspace": workspace},
                }
                invoice = {
                    "id": "inv_Test", "subscription_id": provider_id, "status": "paid",
                    "payment_id": payment_id, "amount_paid": 49900, "currency": "INR",
                    "billing_start": beginning, "billing_end": ending, "paid_at": now - 2,
                }
                payment = {
                    "id": payment_id, "invoice_id": "inv_Test", "status": "captured",
                    "captured": True, "amount": 49900, "currency": "INR",
                }
                lookup = AsyncMock(side_effect=[
                    remote_subscription, {"items": [invoice]}, {**payment, "amount": 1},
                    remote_subscription, {"items": [invoice]}, payment,
                ])
                monkeypatch.setattr(provider, "call", lookup)
                assert not client.get(billing, headers=auth).json()["eligible"]
                recovered = client.get(billing, headers=auth)
                assert recovered.status_code == 200, recovered.text
                assert recovered.json()["eligible"]
                # Repeated reads retain the confirmed period without another provider call.
                assert client.get(billing, headers=auth).json()["eligible"]
                assert lookup.await_count == 6
            assert event("charged", now - 2) == 204
            response = client.get(dashboard, headers=auth)
            assert client.get("/api/v1/account/home", headers=auth).json() == {
                "paid_workspace_id": workspace
            }
            assert response.status_code == 200, response.text
            paid_through = response.json()["paid_through"]
            overview = response.json()
            assert overview["active_agents"] == 0
            assert overview["agent_limit"] == 1
            assert overview["activity_available"]
            assert any(event["action"] == "workspace.created" for event in overview["activity"])
            assert client.get(dashboard, headers=staff).status_code == 200
            staff_overview = client.get(dashboard, headers=staff).json()
            assert staff_overview["active_agents"] is None
            assert staff_overview["activity"] == []
            assert not staff_overview["activity_available"]
            assert event("charged", now - 2) == 204
            assert event("charged", now - 1, beginning + 2 * day, ending + 2 * day) == 204
            assert event("pending", now - 3) == 204
            status = client.get(billing, headers=auth).json()
            assert status["paid_through"] == paid_through and status["state"] == "active"

            assert event("pending", now - 1) == 204
            status = client.get(billing, headers=auth).json()
            assert status["state"] == "past_due" and status["eligible"]
            assert event("charged", now, ending, ending + 30 * day, f"pay_{uuid4().hex}") == 204
            renewed = client.get(billing, headers=auth).json()
            assert renewed["paid_through"] > paid_through and renewed["state"] == "active"
            assert client.post(billing + "/cancel", headers=staff).status_code == 403
            cancelled = client.post(billing + "/cancel", headers=auth)
            assert cancelled.status_code == 200, cancelled.text
            assert cancelled.json()["cancelling"] and cancelled.json()["eligible"]
            assert event("cancelled", now + 1) == 204
            assert event("activated", now + 2) == 204
            status = client.get(billing, headers=auth).json()
            assert status["state"] == "cancelled"
            assert status["paid_through"] == renewed["paid_through"]
            assert status["eligible"]
        finally:
            admin.execute("UPDATE operix.plans SET active=false WHERE code=%s", (code,))


def test_paid_period_expiry_and_grace():
    now = datetime.now(UTC)
    row = {
        "state": "active",
        "period_start": now - timedelta(days=29),
        "paid_through": now + timedelta(days=1),
        "cancel_at_period_end": False,
    }
    assert eligible(row, now)
    assert not eligible(row, now + timedelta(days=1))
    assert not eligible({**row, "period_start": now + timedelta(hours=1)}, now)
    assert eligible({**row, "state": "past_due"}, now + timedelta(days=2))
    assert not eligible({**row, "state": "past_due"}, now + timedelta(days=4))
    assert not eligible(
        {**row, "state": "past_due", "cancel_at_period_end": True}, now + timedelta(days=2)
    )
    assert eligible({**row, "state": "cancelled", "cancel_at_period_end": True}, now)


def test_approved_catalog_and_workspace_quota_enforcement(stack):
    _, _, (owner, email, auth), (_, manager_email, manager) = stack
    secret = secrets.token_hex(32)
    cfg = settings().model_copy(
        update={"billing_mode": "sandbox", "sandbox_billing_secret": SecretStr(secret)}
    )
    expected = {
        "starter": [(12900, 115), (49900, 500), (479000, 500)],
        "growth": [(37900, 460), (149900, 2000), (1439000, 2000)],
        "professional": [(99900, 1380), (399900, 6000), (3839000, 6000)],
    }
    now = datetime.now(UTC).replace(microsecond=0)
    with TestClient(create_app(cfg)) as client:
        plans = {(p["code"], p["interval"]): p for p in client.get("/api/v1/plans").json()}
        for (name, prices), agents in zip(expected.items(), [1, 3, 10], strict=True):
            for interval, (price, replies) in zip(("week", "month", "year"), prices, strict=True):
                item = plans[name, interval]
                assert item["price_minor"] == price
                assert item["limits"]["agents"] == agents
                assert item["limits"]["ai_messages"] == replies
                assert item["quota_reset_interval"] == ("week" if interval == "week" else "month")
                assert item["checkout_available"]
                assert "provider_plan_id" not in item

        identity = Identity(UUID(owner), email)
        portal = client.portal
        assert portal is not None

        async def scoped(workspace, operation, *args):
            async with transaction(client.app.state.sessions, identity) as db:
                access = await authorize(db, identity, UUID(workspace))
                return await operation(access, *args)

        async def intent_data(access):
            from sqlalchemy import text

            return (
                await access.session.execute(
                    text("""
                SELECT id,provider_subscription_id,provider_plan_id FROM operix.subscriptions
                WHERE workspace_id=:workspace
            """),
                    {"workspace": access.workspace_id},
                )
            ).one()

        def checkout(name, interval, start, end):
            workspace = create(client, auth)
            path = f"{BASE}/{workspace}"
            plan = plans[name, interval]
            assert client.get(path + "/billing/usage", headers=auth).status_code == 402
            response = client.post(
                path + "/billing/checkout", headers=auth, json={"plan_id": plan["id"]}
            )
            assert response.status_code == 200, response.text
            charge(workspace, plan, start, end, start)
            return workspace

        def charge(workspace, plan, start, end, anchor):
            intent, provider_id, provider_plan = portal.call(scoped, workspace, intent_data)
            raw = json.dumps(
                {
                    "event": "subscription.charged",
                    "account_id": "acc_sandbox",
                    "created_at": int(now.timestamp()),
                    "payload": {
                        "subscription": {
                            "entity": {
                                "id": provider_id,
                                "plan_id": provider_plan,
                                "start_at": int(anchor.timestamp()),
                                "current_start": int(start.timestamp()),
                                "current_end": int(end.timestamp()),
                                "notes": {
                                    "operix_intent": str(intent),
                                    "operix_workspace": workspace,
                                },
                            }
                        },
                        "payment": {
                            "entity": {
                                "id": f"pay_{uuid4().hex}",
                                "status": "captured",
                                "captured": True,
                                "amount": plan["price_minor"],
                                "currency": "INR",
                            }
                        },
                    },
                }
            ).encode()
            signature = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
            response = client.post(
                "/api/v1/webhooks/razorpay/billing",
                content=raw,
                headers={"X-Razorpay-Signature": signature},
            )
            assert response.status_code == 204, response.text

        week_start = now - timedelta(days=1)
        week = checkout("starter", "week", week_start, week_start + quotas.WEEK)
        agents_path = f"{BASE}/{week}/agents"
        assert client.get(agents_path, headers=manager).status_code == 404
        assert client.get(f"{BASE}/{week}/billing/usage", headers=manager).status_code == 404

        def add_agent(name, key):
            return client.post(
                agents_path, json={"name": name}, headers={**auth, "Idempotency-Key": str(key)}
            )

        keys = [uuid4(), uuid4()]
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda key: add_agent(str(key), key), keys))
        assert sorted(response.status_code for response in responses) == [201, 409]
        active = next(response.json() for response in responses if response.status_code == 201)
        assert add_agent(active["name"], active["id"]).json() == active
        assert (
            client.patch(
                agents_path + "/" + active["id"], headers=auth, json={"active": False}
            ).status_code
            == 200
        )
        replacement = add_agent("Replacement", uuid4())
        assert replacement.status_code == 201
        assert (
            client.patch(
                agents_path + "/" + active["id"], headers=auth, json={"active": True}
            ).status_code
            == 409
        )
        invite_path = f"{BASE}/{week}/members/invitations"
        invite = client.post(
            invite_path,
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={"email": manager_email, "role": "manager"},
        )
        assert invite.status_code == 201
        assert (
            client.post(
                invite_path + "/accept",
                headers=manager,
                json={"token": invite.json()["code"].split(".")[1]},
            ).status_code
            == 204
        )
        assert client.get(f"{BASE}/{week}/billing/usage", headers=manager).status_code == 200
        assert (
            client.patch(
                agents_path + "/" + replacement.json()["id"],
                headers=manager,
                json={"active": False},
            ).status_code
            == 200
        )
        assert (
            client.patch(
                agents_path + "/" + active["id"], headers=manager, json={"active": True}
            ).status_code
            == 200
        )
        actions = [
            event["action"] for event in client.get(f"{BASE}/{week}/audit", headers=auth).json()
        ]
        assert "agent.activated" in actions

        async def fill(access):
            for _ in range(114):
                generation = uuid4()
                lease = await quotas.reserve_reply(access, cfg, generation, now=now)
                assert lease
                assert await quotas.settle_reply(access, cfg, generation, lease, now=now)
                assert await quotas.reserve_reply(access, cfg, generation, now=now) is None

        portal.call(scoped, week, fill)

        async def reserve_one(access, generation, at=now):
            return await quotas.reserve_reply(access, cfg, generation, now=at)

        def compete(generation):
            try:
                return generation, portal.call(scoped, week, reserve_one, generation)
            except Problem as error:
                assert error.code == "reply_limit"
                return generation, None

        with ThreadPoolExecutor(max_workers=2) as pool:
            winners = [result for result in pool.map(compete, [uuid4(), uuid4()]) if result[1]]
        assert len(winners) == 1
        generation, lease = winners[0]
        assert portal.call(scoped, week, reserve_one, generation) is None
        renewed_lease = portal.call(scoped, week, reserve_one, generation, now + quotas.LEASE)
        assert renewed_lease and renewed_lease != lease
        portal.call(scoped, week, quotas.release_reply, generation, lease)
        data = client.get(f"{BASE}/{week}/billing/usage", headers=auth).json()
        assert (data["reply_limit"], data["replies_used"], data["replies_reserved"]) == (
            115,
            114,
            1,
        )
        assert datetime.fromisoformat(data["window_end"]) == week_start + quotas.WEEK

        month_start = now - timedelta(days=2)
        month_end = now + timedelta(days=28)
        monthly = checkout("growth", "month", month_start, month_end)
        month_usage = client.get(f"{BASE}/{monthly}/billing/usage", headers=auth).json()
        assert datetime.fromisoformat(month_usage["window_end"]) == month_end

        async def verify_renewal(access, start, end, next_end):
            sub = await quotas.entitled(access, cfg, end)
            previous = await quotas.quota_window(access, sub, end - timedelta(seconds=1))
            renewal = await quotas.quota_window(access, sub, end)
            assert previous == quotas.Window(start, end)
            assert renewal == quotas.Window(end, next_end)
            assert await quotas.reply_counts(access, sub["id"], renewal, end) == (0, 0)

        for workspace, plan, start, duration in (
            (week, plans["starter", "week"], week_start, quotas.WEEK),
            (monthly, plans["growth", "month"], month_start, timedelta(days=30)),
        ):
            end, next_end = start + duration, start + 2 * duration
            charge(workspace, plan, end, next_end, start)
            portal.call(scoped, workspace, verify_renewal, start, end, next_end)

        anchor = now.replace(day=1, hour=10, minute=0, second=0) - timedelta(days=1)
        annual = checkout("growth", "year", anchor, quotas.add_months(anchor, 12))

        async def verify_annual(access):
            first = await quotas.entitled(access, cfg, anchor)
            at = quotas.add_months(anchor, 1)
            prior_window = await quotas.quota_window(access, first, at - timedelta(seconds=1))
            new_window = await quotas.quota_window(access, first, at)
            assert prior_window.end == new_window.start == at
            first_generation = uuid4()
            first_lease = await quotas.reserve_reply(access, cfg, first_generation, now=anchor)
            assert first_lease
            assert await quotas.settle_reply(access, cfg, first_generation, first_lease, now=anchor)
            assert await quotas.reply_counts(access, first["id"], prior_window, at) == (1, 0)
            assert await quotas.reply_counts(access, first["id"], new_window, at) == (0, 0)
            assert first["reply_limit"] == 2000
            assert first["paid_through"] == quotas.add_months(anchor, 12)

        portal.call(scoped, annual, verify_annual)


def test_month_end_anniversary_and_leap_year():
    anchor = datetime(2024, 1, 31, 9, tzinfo=UTC)
    february = datetime(2024, 2, 29, 9, tzinfo=UTC)
    march = datetime(2024, 3, 31, 9, tzinfo=UTC)
    assert quotas.anchored_window(anchor, february, "month") == quotas.Window(february, march)
    assert quotas.add_months(anchor, 13) == datetime(2025, 2, 28, 9, tzinfo=UTC)


def test_database_scope_and_composite_keys(stack):
    client, conn, (aid, _, a), (bid, email, b) = stack
    alpha, beta = create(client, a), create(client, b)
    for user, wid, expected in [
        (None, None, []),
        (aid, beta, []),
        (aid, alpha, [alpha]),
        (bid, beta, [beta]),
        (None, None, []),
    ]:
        with conn.transaction():
            bind(conn, user, wid)
            assert [
                str(row[0]) for row in conn.execute("SELECT id FROM operix.workspaces")
            ] == expected
    with conn.transaction():
        bind(conn, aid, alpha)
        assert (
            conn.execute("UPDATE operix.workspaces SET name='other' WHERE id=%s", (beta,)).rowcount
            == 0
        )
        assert conn.execute(
            "SELECT count(*) FROM operix.audit_logs WHERE workspace_id=%s", (beta,)
        ).fetchone() == (0,)
        with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
            conn.execute("DELETE FROM operix.workspaces WHERE id=%s", (beta,))
        with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
            conn.execute(
                "INSERT INTO operix.audit_logs(workspace_id,actor_id,action,resource_type,resource_id,request_id) VALUES(%s,%s,'test','workspace',%s,%s)",
                (beta, aid, beta, uuid4()),
            )
        with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
            conn.execute(
                "INSERT INTO operix.memberships(workspace_id,user_id,role) VALUES(%s,%s,'viewer')",
                (alpha, bid),
            )
    # Exercise the FK independently of runtime RLS. Only the test runner receives this login.
    admin_url = make_url(os.environ["TEST_MIGRATION_URL"]).set(drivername="postgresql")
    with psycopg.connect(admin_url.render_as_string(hide_password=False)) as fixture:
        with pytest.raises(psycopg.errors.ForeignKeyViolation), fixture.transaction():
            fixture.execute("SET LOCAL ROLE operix_bootstrap")
            bind(fixture, bid, alpha)
            fixture.execute(
                "INSERT INTO operix.audit_logs(workspace_id,actor_id,action,resource_type,resource_id,request_id) VALUES(%s,%s,'test','workspace',%s,%s)",
                (alpha, bid, alpha, uuid4()),
            )
    raw = secrets.token_hex(32)
    with conn.transaction():
        bind(conn, aid, alpha)
        conn.execute(
            "INSERT INTO operix.invitations(workspace_id,email,role,token_hash,invited_by,expires_at) VALUES(%s,%s,'viewer',%s,%s,now()-interval '1 day')",
            (alpha, email, hashlib.sha256(raw.encode()).hexdigest(), aid),
        )
    assert (
        client.post(
            f"{BASE}/{alpha}/members/invitations/accept", headers=b, json={"token": raw}
        ).status_code
        == 404
    )
