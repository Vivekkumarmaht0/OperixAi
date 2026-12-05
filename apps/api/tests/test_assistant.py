import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import settings
from app.core.errors import Problem
from app.main import create_app
from app.modules import assistant_provider as provider
from test_foundation import BASE, bind, create, stack  # noqa: F401


@pytest.mark.parametrize("failure", ["busy", "invalid_json", "timeout"])
def test_owner_chat_history_quota_and_confirmed_actions(request, monkeypatch, failure):
    _, runtime, (owner, _, auth), (other_id, other_email, other) = request.getfixturevalue("stack")
    secret = "assistant-test-webhook-secret-only-local"
    cfg = settings().model_copy(
        update={
            "billing_mode": "sandbox",
            "sandbox_billing_secret": SecretStr(secret),
            "gemini_api_key": SecretStr("fixture-key"),
            "gemini_model": "primary-fixture",
            "erix_fallback_model": "fallback-fixture",
        }
    )
    with TestClient(create_app(cfg)) as client:
        workspace = create(client, auth)
        foreign = create(client, other)
        base = f"{BASE}/{workspace}"
        plan = next(
            p
            for p in client.get("/api/v1/plans").json()
            if p["code"] == "starter" and p["interval"] == "month"
        )
        assert (
            client.post(
                base + "/billing/checkout", headers=auth, json={"plan_id": plan["id"]}
            ).status_code
            == 200
        )
        with runtime.transaction():
            bind(runtime, owner, workspace)
            intent, sub, plan_id = runtime.execute(
                "SELECT id,provider_subscription_id,provider_plan_id FROM operix.subscriptions"
            ).fetchone()
        now = datetime.now(UTC)
        raw = json.dumps(
            {
                "event": "subscription.charged",
                "account_id": "acc_sandbox",
                "created_at": int(now.timestamp()),
                "payload": {
                    "subscription": {
                        "entity": {
                            "id": sub,
                            "plan_id": plan_id,
                            "current_start": int((now - timedelta(seconds=5)).timestamp()),
                            "current_end": int(
                                (now + timedelta(days=30) - timedelta(seconds=5)).timestamp()
                            ),
                            "notes": {"operix_intent": str(intent), "operix_workspace": workspace},
                        }
                    },
                    "payment": {
                        "entity": {
                            "id": f"pay_{uuid4().hex}",
                            "status": "captured",
                            "captured": True,
                            "amount": 49900,
                            "currency": "INR",
                        }
                    },
                },
            }
        ).encode()
        assert (
            client.post(
                "/api/v1/webhooks/razorpay/billing",
                content=raw,
                headers={
                    "X-Razorpay-Signature": hmac.new(
                        secret.encode(), raw, hashlib.sha256
                    ).hexdigest()
                },
            ).status_code
            == 204
        )
        endpoint = base + "/assistant/conversations"
        assert client.get(endpoint).status_code == 401
        assert client.get(endpoint, headers=other).status_code == 404
        assert (
            client.get(f"{BASE}/{foreign}/assistant/conversations", headers=other).status_code
            == 402
        )
        conversation, key = str(uuid4()), str(uuid4())
        calls = []

        async def generate_json(config, *, model, system, contents, schema):
            calls.append((model, contents))
            assert "You are Erix" in system
            snapshot = json.loads(contents[0]["parts"][0]["text"].split("\n", 1)[1])
            assert snapshot["business"] == "Shared shop"
            assert all("secret" not in k for k in snapshot)
            assert snapshot["usage"]["active_agents"] == 0
            assert len(snapshot["as_of"]) == 10
            assert len(snapshot["usage"]["window_start"]) == 10
            assert len(snapshot["usage"]["window_end"]) == 10
            assert "Format the answer string as Markdown" in system
            if model == cfg.gemini_model:
                if failure == "busy":
                    raise Problem(503, "ai_provider_busy", "Fixture unavailable.")
                if failure == "timeout":
                    raise TimeoutError
                return "invalid JSON", 0, 0
            result = provider.GeneratedAnswer(
                answer="I can create Support after you confirm. Source: agent registry.",
                action=provider.Proposal(kind="create_agent", agent_id="", name="Support"),
            )
            return result.model_dump_json(), 10, 10

        monkeypatch.setattr(provider, "generate_json", generate_json)
        url = endpoint + "/" + conversation + "/turns"
        headers = {**auth, "Idempotency-Key": key}
        response = client.post(url, headers=headers, json={"message": "Create Support"})
        assert response.status_code == 200, response.text
        assert not response.json()["action_completed"]
        assert client.get(base + "/agents", headers=auth).json() == []
        assert (
            client.post(url, headers=headers, json={"message": "Create Support"}).json()
            == response.json()
        )
        assert [model for model, _ in calls] == ["primary-fixture", "fallback-fixture"]
        assert calls[0][1] == calls[1][1]
        assert client.get(base + "/billing/usage", headers=auth).json()["replies_used"] == 1
        assert client.post(url, headers=headers, json={"message": "Different"}).status_code == 409
        assert (
            client.post(
                endpoint + "/" + str(uuid4()) + "/turns",
                headers=headers,
                json={"message": "Create Support"},
            ).status_code
            == 409
        )
        confirm = url + "/" + key + "/confirm"
        assert client.post(confirm, headers=other).status_code == 404
        assert client.post(confirm, headers=auth).json()["action_completed"]
        assert client.post(confirm, headers=auth).json()["action_completed"]
        assert len(client.get(base + "/agents", headers=auth).json()) == 1
        assert client.get(endpoint + "/" + conversation, headers=auth).json()[0]["answer"]
        assert client.get(endpoint + "/" + str(uuid4()), headers=auth).status_code == 404

        async def unavailable(*args, **kwargs):
            raise Problem(503, "ai_unavailable", "AI is temporarily unavailable.")

        monkeypatch.setattr(provider, "generate_json", unavailable)
        failed = client.post(
            url, headers={**auth, "Idempotency-Key": str(uuid4())}, json={"message": "Report"}
        )
        assert failed.status_code == 503
        usage = client.get(base + "/billing/usage", headers=auth).json()
        assert usage["replies_used"] == 1 and usage["replies_reserved"] == 0

        blocked_attempts = []

        async def blocked(*args, model, **kwargs):
            blocked_attempts.append(model)
            raise Problem(422, "ai_response_blocked", "Fixture blocked.")

        monkeypatch.setattr(provider, "generate_json", blocked)
        denied = client.post(
            url, headers={**auth, "Idempotency-Key": str(uuid4())}, json={"message": "Blocked"}
        )
        assert denied.status_code == 422
        assert blocked_attempts == ["primary-fixture"]
        invite = client.post(
            base + "/members/invitations",
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={"email": other_email, "role": "manager"},
        )
        assert invite.status_code == 201
        assert (
            client.post(
                base + "/members/invitations/accept",
                headers=other,
                json={"token": invite.json()["code"].split(".")[1]},
            ).status_code
            == 204
        )
        assert client.get(endpoint, headers=other).status_code == 403
        assert client.post(confirm, headers=other).status_code == 403
        chat = f"{endpoint}/{conversation}"
        assert client.patch(chat, headers=other, json={"title": "Foreign title"}).status_code == 403
        assert client.delete(chat, headers=other).status_code == 403
        assert client.patch(chat, headers=auth, json={"title": "   "}).status_code == 422
        renamed = client.patch(chat, headers=auth, json={"title": "  Support setup  "})
        assert renamed.status_code == 200
        assert renamed.json()["title"] == "Support setup"
        assert client.get(endpoint, headers=auth).json()[0]["title"] == "Support setup"
        assert client.delete(chat, headers=auth).status_code == 204
        assert client.delete(chat, headers=auth).status_code == 204
        assert client.get(chat, headers=auth).status_code == 404
        assert client.get(endpoint, headers=auth).json() == []
        assert (
            client.post(url, headers=headers, json={"message": "Create Support"}).status_code == 404
        )
        assert client.post(confirm, headers=auth).status_code == 404
        assert len(client.get(base + "/agents", headers=auth).json()) == 1
        with runtime.transaction():
            bind(runtime, owner, workspace)
            assert runtime.execute("SELECT count(*) FROM operix.assistant_turns").fetchone()[0] == 0
        with runtime.transaction():
            bind(runtime, other_id, workspace)
            assert runtime.execute("SELECT count(*) FROM operix.assistant_turns").fetchone()[0] == 0
            assert (
                runtime.execute("SELECT count(*) FROM operix.assistant_conversations").fetchone()[0]
                == 0
            )
