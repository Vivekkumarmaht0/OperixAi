import hashlib
import hmac
import json
from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import text

from app.core.config import settings
from app.core.identity import Identity
from app.db.session import authorize, transaction
from app.main import create_app
from tests.test_foundation import BASE, create

pytest_plugins = ["tests.test_foundation"]


def test_workflows_execute_internal_actions_with_approval_and_tenant_scope(stack):
    _, runtime, (owner_id, email, owner), (_, other_email, other) = stack
    secret = "workflow-fixture-" + uuid4().hex
    cfg = settings().model_copy(
        update={"billing_mode": "sandbox", "sandbox_billing_secret": SecretStr(secret)}
    )
    with TestClient(create_app(cfg)) as client:
        workspace = create(client, owner)
        outside = create(client, other)
        path = f"{BASE}/{workspace}/workflows"
        assert client.get(path).status_code == 401
        assert client.get(path, headers=owner).status_code == 402
        assert client.get(path, headers=other).status_code == 404
        plan = next(
            item for item in client.get("/api/v1/plans").json() if item["interval"] == "month"
        )
        assert (
            client.post(
                f"{BASE}/{workspace}/billing/checkout", headers=owner, json={"plan_id": plan["id"]}
            ).status_code
            == 200
        )

        async def billing_identity():
            actor = Identity(UUID(owner_id), email)
            async with transaction(client.app.state.sessions, actor) as db:
                access = await authorize(db, actor, UUID(workspace))
                return (
                    await access.session.execute(
                        text("""SELECT id,provider_subscription_id,provider_plan_id
                    FROM operix.subscriptions WHERE workspace_id=:w"""),
                        {"w": workspace},
                    )
                ).one()

        assert client.portal is not None
        intent, provider_id, provider_plan = client.portal.call(billing_identity)
        now = int(datetime.now(UTC).timestamp())
        raw = json.dumps(
            {
                "event": "subscription.charged",
                "account_id": "acc_sandbox",
                "created_at": now,
                "payload": {
                    "subscription": {
                        "entity": {
                            "id": provider_id,
                            "plan_id": provider_plan,
                            "start_at": now - 60,
                            "current_start": now - 60,
                            "current_end": now + 28 * 86400,
                            "notes": {"operix_intent": str(intent), "operix_workspace": workspace},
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
        assert (
            client.post(
                "/api/v1/webhooks/razorpay/billing",
                content=raw,
                headers={"X-Razorpay-Signature": signature},
            ).status_code
            == 204
        )
        invitation = client.post(
            f"{BASE}/{workspace}/members/invitations",
            headers={**owner, "Idempotency-Key": str(uuid4())},
            json={"email": other_email, "role": "manager"},
        )
        assert invitation.status_code == 201
        assert client.post(
            f"{BASE}/{workspace}/members/invitations/accept", headers=other,
            json={"token": invitation.json()["code"].split(".")[1]},
        ).status_code == 204
        assert client.get(path, headers=other).status_code == 403

        manual = {
            "name": "Priority check",
            "trigger_kind": "manual",
            "condition_contains": "urgent",
            "notification_text": "Review an urgent enquiry",
            "requires_approval": False,
            "enabled": True,
        }
        key = str(uuid4())
        created = client.post(path, headers={**owner, "Idempotency-Key": key}, json=manual)
        assert created.status_code == 201, created.text
        workflow_id = created.json()["id"]
        assert (
            client.post(path, headers={**owner, "Idempotency-Key": key}, json=manual).status_code
            == 201
        )
        changed = {**manual, "name": "Different"}
        assert (
            client.post(path, headers={**owner, "Idempotency-Key": key}, json=changed).status_code
            == 409
        )
        assert client.get(f"{BASE}/{outside}/workflows", headers=owner).status_code == 404

        skipped = client.post(
            f"{path}/{workflow_id}/run",
            headers={**owner, "Idempotency-Key": str(uuid4())},
            json={"sample_text": "normal enquiry"},
        )
        assert skipped.status_code == 201 and skipped.json()["state"] == "skipped"
        run_key = str(uuid4())
        matched = client.post(
            f"{path}/{workflow_id}/run",
            headers={**owner, "Idempotency-Key": run_key},
            json={"sample_text": "Urgent enquiry"},
        )
        assert matched.status_code == 201 and matched.json()["state"] == "completed"
        assert (
            client.post(
                f"{path}/{workflow_id}/run",
                headers={**owner, "Idempotency-Key": run_key},
                json={"sample_text": "Urgent enquiry"},
            ).json()["id"]
            == matched.json()["id"]
        )
        assert (
            client.post(
                f"{path}/{workflow_id}/run",
                headers={**owner, "Idempotency-Key": run_key},
                json={"sample_text": "different"},
            ).status_code
            == 409
        )
        assert (
            client.post(f"{path}/runs/{matched.json()['id']}/retry", headers=owner).status_code
            == 409
        )
        assert len(client.get(f"{path}/notifications", headers=owner).json()) == 1

        auto = {
            "name": "Enquiry approval",
            "trigger_kind": "inbox_created",
            "condition_contains": "urgent",
            "notification_text": "Review the new enquiry",
            "requires_approval": True,
            "enabled": True,
        }
        created_auto = client.post(
            path, headers={**owner, "Idempotency-Key": str(uuid4())}, json=auto
        )
        assert created_auto.status_code == 201, created_auto.text
        first = client.post(
            f"{BASE}/{workspace}/inbox",
            headers=other,
            json={"channel": "website", "customer_name": "A", "message": "normal"},
        )
        assert first.status_code == 201, first.text
        second = client.post(
            f"{BASE}/{workspace}/inbox",
            headers=owner,
            json={"channel": "website", "customer_name": "B", "message": "urgent help"},
        )
        assert second.status_code == 201, second.text
        runs = client.get(f"{path}/runs", headers=owner).json()
        pending = next(run for run in runs if run["state"] == "pending_approval")
        assert any(
            run["state"] == "skipped" and run["trigger_kind"] == "inbox_created" for run in runs
        )
        assert (
            client.post(
                f"{path}/runs/{pending['id']}/decision", headers=other, json={"approve": True}
            ).status_code
            == 403
        )
        approved = client.post(
            f"{path}/runs/{pending['id']}/decision", headers=owner, json={"approve": True}
        )
        assert approved.status_code == 200 and approved.json()["state"] == "completed"
        assert len(client.get(f"{path}/notifications", headers=owner).json()) == 2
        assert (
            client.post(
                f"{path}/runs/{pending['id']}/decision", headers=owner, json={"approve": True}
            ).status_code
            == 409
        )
        rejected_thread = client.post(
            f"{BASE}/{workspace}/inbox",
            headers=owner,
            json={"customer_name": "C", "message": "urgent"},
        )
        assert rejected_thread.status_code == 201
        newest = next(
            run
            for run in client.get(f"{path}/runs", headers=owner).json()
            if run["state"] == "pending_approval"
        )
        rejected = client.post(
            f"{path}/runs/{newest['id']}/decision", headers=owner, json={"approve": False}
        )
        assert rejected.status_code == 200 and rejected.json()["state"] == "rejected"
        assert len(client.get(f"{path}/notifications", headers=owner).json()) == 2
        assert (
            client.post(
                f"{BASE}/{workspace}/inbox",
                headers=owner,
                json={"customer_name": "Retry", "message": "urgent"},
            ).status_code
            == 201
        )
        retry_id = next(
            run["id"]
            for run in client.get(f"{path}/runs", headers=owner).json()
            if run["state"] == "pending_approval"
        )

        async def mark_failed():
            actor = Identity(UUID(owner_id), email)
            async with transaction(client.app.state.sessions, actor) as db:
                access = await authorize(db, actor, UUID(workspace))
                await access.session.execute(
                    text("""UPDATE operix.workflow_runs SET state='failed'
                    WHERE workspace_id=:w AND id=:id"""),
                    {"w": workspace, "id": retry_id},
                )

        client.portal.call(mark_failed)
        retried = client.post(f"{path}/runs/{retry_id}/retry", headers=owner)
        assert retried.status_code == 200 and retried.json()["state"] == "completed"
        assert retried.json()["attempts"] == 2
        assert len(client.get(f"{path}/notifications", headers=owner).json()) == 3
        updated = client.patch(
            f"{path}/{created_auto.json()['id']}",
            headers=owner,
            json={**auto, "revision": 1, "enabled": False},
        )
        assert updated.status_code == 200 and updated.json()["revision"] == 2
        assert (
            client.patch(
                f"{path}/{created_auto.json()['id']}",
                headers=owner,
                json={**auto, "revision": 1, "enabled": True},
            ).status_code
            == 409
        )
        assert (
            client.post(
                f"{BASE}/{workspace}/inbox",
                headers=owner,
                json={"customer_name": "D", "message": "urgent"},
            ).status_code
            == 201
        )
        assert len(client.get(f"{path}/runs", headers=owner).json()) == 6
        assert runtime.execute("SELECT count(*) FROM operix.workflows").fetchone()[0] == 0
        assert runtime.execute("SELECT count(*) FROM operix.workflow_runs").fetchone()[0] == 0
