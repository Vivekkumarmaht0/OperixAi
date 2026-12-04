from datetime import UTC, datetime
from uuid import uuid4
import hashlib
import hmac
import json

from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import settings
from app.main import create_app
from app.core.identity import Identity
from app.db.session import authorize, transaction
from tests.test_foundation import BASE, create

pytest_plugins = ["tests.test_foundation"]


def test_inbox_requires_paid_tenant_and_keeps_history_scoped(stack):
    _, _, (owner_id, email, owner), (other_id, other_email, other) = stack
    secret = "inbox-fixture-" + uuid4().hex
    cfg = settings().model_copy(
        update={"billing_mode": "sandbox", "sandbox_billing_secret": SecretStr(secret)}
    )
    with TestClient(create_app(cfg)) as client:
        workspace = create(client, owner)
        outside = create(client, other)
        root = f"{BASE}/{workspace}/inbox"
        assert client.get(root).status_code == 401
        assert client.get(root, headers=owner).status_code == 402
        assert client.get(root, headers=other).status_code == 404
        plan = next(p for p in client.get("/api/v1/plans").json() if p["interval"] == "month")
        checkout = client.post(
            f"{BASE}/{workspace}/billing/checkout", headers=owner, json={"plan_id": plan["id"]}
        )
        assert checkout.status_code == 200
        # The signed sandbox fixture is the only way to activate access.
        from sqlalchemy import text
        from uuid import UUID

        async def subscription_data():
            async with transaction(
                client.app.state.sessions, Identity(UUID(owner_id), email)
            ) as db:
                access = await authorize(db, Identity(UUID(owner_id), email), UUID(workspace))
                return (
                    await access.session.execute(
                        text("""SELECT id,provider_subscription_id,provider_plan_id
                    FROM operix.subscriptions WHERE workspace_id=:w"""),
                        {"w": workspace},
                    )
                ).one()

        assert client.portal is not None
        intent, subscription, provider_plan = client.portal.call(subscription_data)
        now = int(datetime.now(UTC).timestamp())
        raw = json.dumps(
            {
                "event": "subscription.charged",
                "account_id": "acc_sandbox",
                "created_at": now,
                "payload": {
                    "subscription": {
                        "entity": {
                            "id": subscription,
                            "plan_id": provider_plan,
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
        created = client.post(
            root,
            headers=owner,
            json={"channel": "website", "customer_name": "Customer", "message": "Need help"},
        )
        assert created.status_code == 201, created.text
        thread = created.json()["id"]
        invitation = client.post(
            f"{BASE}/{workspace}/members/invitations",
            headers={**owner, "Idempotency-Key": str(uuid4())},
            json={"email": other_email, "role": "support"},
        )
        assert invitation.status_code == 201
        accepted = client.post(
            f"{BASE}/{workspace}/members/invitations/accept",
            headers=other,
            json={"token": invitation.json()["code"].split(".")[1]},
        )
        assert accepted.status_code == 204
        assert client.get(root, headers=other).json() == []
        assert client.get(f"{root}/{thread}/messages", headers=other).status_code == 404
        assert client.get(root, headers=owner).json()[0]["id"] == thread
        assert (
            client.get(f"{root}/{thread}/messages", headers=owner).json()[0]["body"] == "Need help"
        )
        assert (
            client.post(
                f"{root}/{thread}/messages",
                headers=owner,
                json={"kind": "note", "body": "Follow up"},
            ).status_code
            == 201
        )
        assigned = client.patch(f"{root}/{thread}", headers=owner, json={"assignee_id": owner_id})
        assert assigned.status_code == 200 and assigned.json()["assignee_id"] == owner_id
        assert (
            client.patch(
                f"{root}/{thread}", headers=owner, json={"assignee_id": other_id}
            ).status_code
            == 200
        )
        assert client.get(root, headers=other).json()[0]["id"] == thread
        assert client.get(f"{root}/{thread}/messages", headers=other).status_code == 200
        assert (
            client.patch(f"{root}/{thread}", headers=other, json={"assignee_id": None}).status_code
            == 403
        )
        cleared = client.patch(f"{root}/{thread}", headers=owner, json={"assignee_id": None})
        assert cleared.status_code == 200 and cleared.json()["assignee_id"] is None
        assert (
            client.get(f"{BASE}/{outside}/inbox/{thread}/messages", headers=other).status_code
            == 402
        )
        assert (
            client.get(f"{BASE}/{outside}/inbox/{thread}/messages", headers=owner).status_code
            == 404
        )
        assert (
            client.post(
                root,
                headers=owner,
                json={"channel": "whatsapp", "customer_name": "Customer", "message": "Hello"},
            ).status_code
            == 409
        )
