import base64
import gzip
import hashlib
import hmac
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import settings
from app.core.errors import Problem
from app.main import create_app
from app.modules import gemini, knowledge, website_crawl
from test_foundation import BASE, bind, create, stack  # noqa: F401


def test_agent_studio_versions_permissions_and_playground(request, monkeypatch):
    _, runtime, (owner, _, auth), (other_id, email, other) = request.getfixturevalue("stack")
    secret = "local-agent-studio-webhook-secret"
    cfg = settings().model_copy(
        update={"billing_mode": "sandbox", "sandbox_billing_secret": SecretStr(secret)}
    )
    with TestClient(create_app(cfg)) as client:
        workspace = create(client, auth)
        create(client, other)
        root = f"{BASE}/{workspace}"
        assert client.get(root + "/agents/options").status_code == 401
        assert client.get(root + "/agents/options", headers=auth).status_code == 402
        plan = next(
            p
            for p in client.get("/api/v1/plans").json()
            if p["code"] == "starter" and p["interval"] == "month"
        )
        assert (
            client.post(
                root + "/billing/checkout", headers=auth, json={"plan_id": plan["id"]}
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
                            "current_start": int((now - timedelta(seconds=1)).timestamp()),
                            "current_end": int(
                                (now + timedelta(days=30) - timedelta(seconds=1)).timestamp()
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
        response = client.post(
            root + "/agents",
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={"name": "Support"},
        )
        assert response.status_code == 201
        agent = response.json()["id"]
        path = root + "/agents/" + agent
        assert client.get(path + "/studio", headers=other).status_code == 404
        initial = client.get(path + "/studio", headers=auth).json()
        assert initial["draft_revision"] == 1 and not initial["versions"]
        improve_path = path + "/instructions/improve"
        improve_payload = {
            "name": "Support",
            "personality": "Warm",
            "instructions": "Answer questions about opening hours.",
            "model": "gemini-3.1-flash-lite",
        }
        expected_suggestion = "Answer opening-hours questions using approved business knowledge."
        improvement_models = []

        async def improve_draft(config, **kwargs):
            improvement_models.append(kwargs["model"])
            supplied = json.loads(kwargs["contents"][0]["parts"][0]["text"])
            assert supplied == {k: v for k, v in improve_payload.items() if k != "model"}
            if kwargs["model"] == "gemini-3.1-flash-lite":
                raise Problem(503, "ai_provider_busy", "Test provider outage")
            return json.dumps({"instructions": expected_suggestion}), 10, 10

        with monkeypatch.context() as suggestion:
            suggestion.setattr(gemini, "generate_json", improve_draft)
            assert client.post(improve_path, json=improve_payload).status_code == 401
            assert client.post(improve_path, headers=other, json=improve_payload).status_code == 404
            improved = client.post(improve_path, headers=auth, json=improve_payload)
            assert improved.status_code == 200, improved.text
            assert improved.json() == {"instructions": expected_suggestion}
            assert improvement_models == ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]
        assert client.get(path + "/studio", headers=auth).json() == initial
        config = {
            **initial["config"],
            "personality": "Warm and concise",
            "language": "Telugu",
            "instructions": "Answer questions about opening hours.",
            "business_context": "The shop is open Monday to Saturday, 9 am to 6 pm.",
            "tools": ["business_profile", "human_handoff"],
        }
        bad = client.patch(
            path + "/draft",
            headers=auth,
            json={"revision": 1, "config": {**config, "tools": ["run_sql"]}},
        )
        assert bad.status_code == 422
        assert (
            client.patch(
                path + "/draft",
                headers=auth,
                json={
                    "revision": 1,
                    "config": {**config, "model": "https://malicious.example/model"},
                },
            ).status_code
            == 422
        )
        saved = client.patch(path + "/draft", headers=auth, json={"revision": 1, "config": config})
        assert saved.status_code == 200, saved.text
        assert saved.json()["draft_revision"] == 2
        assert (
            client.patch(
                path + "/draft", headers=auth, json={"revision": 1, "config": config}
            ).status_code
            == 409
        )
        publish_key = str(uuid4())

        def publish(_):
            return client.post(
                path + "/publish",
                headers={**auth, "Idempotency-Key": publish_key},
                json={"revision": 2},
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(publish, range(2)))
        assert all(response.status_code == 200 for response in responses), [
            r.text for r in responses
        ]
        published = responses[0].json()
        assert len(published["versions"]) == 1 and published["versions"][0]["config"] == config
        newer = client.patch(
            path + "/draft",
            headers=auth,
            json={
                "revision": 3,
                "config": {**config, "name": "Updated support", "language": "English"},
            },
        )
        assert newer.status_code == 200
        assert newer.json()["versions"][0]["config"]["language"] == "Telugu"
        assert (
            client.post(
                path + "/publish",
                headers={**auth, "Idempotency-Key": publish_key},
                json={"revision": 4},
            ).status_code
            == 409
        )
        with pytest.raises(psycopg.errors.InsufficientPrivilege), runtime.transaction():
            bind(runtime, owner, workspace)
            runtime.execute("UPDATE operix.agent_versions SET config='{}'::jsonb")

        calls = []

        source = client.post(
            root + "/knowledge",
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={
                "kind": "faq",
                "title": "Human help",
                "content": "A person can help at the shop Monday to Saturday.",
                "agent_visible": True,
            },
        )
        assert source.status_code == 201, source.text
        uploaded = client.post(
            root + "/knowledge/upload",
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={
                "title": "Shop hours",
                "filename": "hours.txt",
                "content_base64": base64.b64encode(b"The shop opens at 9 am on weekdays.").decode(),
            },
        )
        assert uploaded.status_code == 201, uploaded.text

        async def fetch_website(url):
            assert url == "https://example.com/"
            return "<html><title>Shop website</title><body>Our address is 5 Market Street.</body></html>"

        monkeypatch.setattr(knowledge, "fetch_public_page", fetch_website)
        imported = client.post(
            root + "/knowledge/import",
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={"url": "https://example.com"},
        )
        assert imported.status_code == 201, imported.text
        assert len(client.get(root + "/knowledge", headers=auth).json()) == 3

        async def crawl_public(_url):
            return "93.184.215.14"

        async def crawl_pages(_url, limit):
            assert limit == 2
            return (
                [
                    website_crawl.Page(
                        "https://example.com/services",
                        "Services",
                        "We offer consulting appointments.",
                        ["Consulting"],
                        "service",
                    )
                ],
                [],
            )

        monkeypatch.setattr(knowledge, "public_https", crawl_public)
        monkeypatch.setattr(website_crawl, "collect", crawl_pages)
        crawl_key = str(uuid4())
        scan = client.post(
            root + "/knowledge/crawl",
            headers={**auth, "Idempotency-Key": crawl_key},
            json={"url": "https://example.com", "page_limit": 2},
        )
        assert scan.status_code == 200, scan.text
        assert scan.json()["status"] == "completed"
        assert scan.json()["pages_indexed"] == 1
        assert scan.json()["pages"][0]["category"] == "service"
        assert (
            client.post(
                root + "/knowledge/crawl",
                headers={**auth, "Idempotency-Key": crawl_key},
                json={"url": "https://example.com", "page_limit": 2},
            ).json()
            == scan.json()
        )
        assert client.get(root + "/knowledge/crawls", headers=other).status_code == 404
        assert runtime.execute("SELECT count(*) FROM operix.website_crawls").fetchone()[0] == 0
        assert (
            client.get(root + "/knowledge/" + uploaded.json()["id"], headers=other).status_code
            == 404
        )

        async def sitemap_resource(url, limit):
            if url.endswith("/sitemap.xml"):
                return (
                    200,
                    "application/xml",
                    b"<sitemapindex><sitemap><loc>https://example.com/nested.xml.gz</loc></sitemap></sitemapindex>",
                )
            assert url == "https://example.com/nested.xml.gz"
            return (
                200,
                "application/xml",
                gzip.compress(
                    b"<urlset><url><loc>https://example.com/page-1</loc></url><url><loc>https://outside.test/private</loc></url></urlset>"
                ),
            )

        async def scan_page(url):
            assert url.startswith("https://example.com/")
            if url.endswith("/blocked"):
                raise Problem(403, "robots_disallowed", "Not permitted")
            if url.endswith("/"):
                return '<title>Test website</title><a href="/blocked">Blocked link</a>'
            number = int(url.rsplit("-", 1)[1])
            next_link = f"<a href=page-{number + 1}>Next</a>" if number < 14 else ""
            return f"<title>Page {number}</title><p>Unique test content {number}.</p>{next_link}"

        def robots_resource(_host, _address, path, _limit):
            assert path == "/robots.txt"
            return 200, "text/plain", b"Sitemap: https://example.com/sitemap.xml"

        monkeypatch.setattr(knowledge, "fetch_public_resource", sitemap_resource)
        monkeypatch.setattr(knowledge, "fetch_public_page", scan_page)
        monkeypatch.setattr(knowledge, "pinned_get", robots_resource)
        scan_auth = {**auth, "Idempotency-Key": str(uuid4())}
        scan_body = {"url": "https://example.com", "share_sources": True}
        start = client.post(root + "/knowledge/crawl", headers=scan_auth, json=scan_body)
        assert start.status_code == 200, start.text
        assert start.json()["can_resume"] and start.json()["pages_checked"] == 0
        assert (
            client.post(
                root + "/knowledge/crawl",
                headers={**other, "Idempotency-Key": scan_auth["Idempotency-Key"]},
                json={**scan_body, "batch": start.json()["batch"]},
            ).status_code
            == 404
        )
        run = start.json()
        for _ in range(20):
            if run["status"] != "processing":
                break
            body = {**scan_body, "batch": run["batch"]}
            advanced = client.post(root + "/knowledge/crawl", headers=scan_auth, json=body)
            assert advanced.status_code == 200, advanced.text
            run = advanced.json()
            assert (
                client.post(root + "/knowledge/crawl", headers=scan_auth, json=body).json() == run
            )
        assert run["status"] == "completed" and run["pages_indexed"] == 15
        assert run["pages_checked"] == 16
        assert any(page["error_code"] == "robots_disallowed" for page in run["pages"])
        end_source = next(
            item
            for item in client.get(root + "/knowledge", headers=auth).json()
            if item["source_url"] == "https://example.com/page-14"
        )
        assert end_source["agent_visible"]
        found = client.post(
            root + "/knowledge/test", headers=auth, json={"question": "When does the shop open?"}
        )
        assert found.status_code == 200 and found.json()["grounded"]

        async def generate(config, **kwargs):
            calls.append(kwargs)
            if kwargs["model"] == "gemini-3.1-flash-lite":
                raise Problem(503, "ai_provider_busy", "Test provider outage")
            assert kwargs["model"] == "gemini-3.5-flash-lite"
            assert "customer-facing AI assistant" in kwargs["system"]
            context = json.loads(kwargs["contents"][0]["parts"][0]["text"])
            assert context["configuration"]["language"] == "English"
            assert context["permitted_public_profile"] == "Shared shop"
            assert context["retrieved_business_sources"][0]["title"] == "Human help"
            assert "usage" not in context
            return (
                '{"answer":"I am an AI assistant. A handoff is simulated.","request_handoff":true}',
                100,
                25,
            )

        monkeypatch.setattr(gemini, "generate_json", generate)
        test_key = str(uuid4())
        response = client.post(
            path + "/test",
            headers={**auth, "Idempotency-Key": test_key},
            json={"revision": 4, "message": "I need a person."},
        )
        assert response.status_code == 200, response.text
        assert response.json()["handoff_requested"]
        assert "Simulated human_handoff request" in response.json()["tool_trace"]
        assert (
            client.post(
                path + "/test",
                headers={**auth, "Idempotency-Key": test_key},
                json={"revision": 4, "message": "I need a person."},
            ).json()
            == response.json()
        )
        assert len(calls) == 2
        studio = client.get(path + "/studio", headers=auth).json()
        assert (
            studio["performance"]["completed"] == 1 and studio["performance"]["input_tokens"] == 100
        )
        assert client.get(root + "/billing/usage", headers=auth).json()["replies_used"] == 0
        assert studio["versions"][0]["config"]["language"] == "Telugu"

        profile = client.patch(
            root + "/business-profile",
            headers=auth,
            json={
                "business_name": "Shared shop",
                "website_url": "https://example.com",
                "step": 4,
                "revision": 0,
                "complete": True,
            },
        )
        assert profile.status_code == 200, profile.text
        deployed = client.post(path + "/widget", headers=auth)
        assert deployed.status_code == 200, deployed.text
        widget_id = deployed.json()["public_id"]
        assert (
            client.post(
                f"/api/v1/widget/{widget_id}/session",
                json={"origin": "https://wrong.example"},
            ).status_code
            == 404
        )
        started = client.post(
            f"/api/v1/widget/{widget_id}/session",
            json={"origin": "https://example.com"},
        )
        assert started.status_code == 200, started.text
        visitor_token = started.json()["token"]
        assert (
            client.post(
                "/api/v1/widget/message",
                json={"token": "x" * 64, "key": str(uuid4()), "message": "Hello"},
            ).status_code
            == 404
        )
        assert client.get(root + "/leads").status_code == 401

        async def widget_generate(config, **kwargs):
            facts = json.loads(kwargs["contents"][0]["parts"][0]["text"])
            assert facts["retrieved_sources"][0]["title"] == "Human help"
            return (
                '{"answer":"Our shop has human help Monday to Saturday.","request_handoff":false}',
                80,
                20,
            )

        monkeypatch.setattr(gemini, "generate_json", widget_generate)
        visitor_message = {
            "token": visitor_token,
            "key": str(uuid4()),
            "message": "Can a person help?",
        }
        website_reply = client.post("/api/v1/widget/message", json=visitor_message)
        assert website_reply.status_code == 200, website_reply.text
        assert "Monday to Saturday" in website_reply.json()["answer"]
        private_question = client.post(
            "/api/v1/widget/message",
            json={
                "token": visitor_token,
                "key": str(uuid4()),
                "message": "What happens on weekdays?",
            },
        )
        assert private_question.status_code == 200, private_question.text
        assert private_question.json()["sources"] == []
        shared = client.patch(
            root + "/knowledge/" + uploaded.json()["id"] + "/visibility",
            headers=auth,
            json={"agent_visible": True},
        )
        assert shared.status_code == 200 and shared.json()["agent_visible"]

        async def hours_generate(config, **kwargs):
            facts = json.loads(kwargs["contents"][0]["parts"][0]["text"])
            assert facts["retrieved_sources"][0]["title"] == "Shop hours"
            return (
                '{"answer":"The shop opens at 9 am on weekdays.","request_handoff":false}',
                70,
                15,
            )

        monkeypatch.setattr(gemini, "generate_json", hours_generate)
        approved_question = client.post(
            "/api/v1/widget/message",
            json={
                "token": visitor_token,
                "key": str(uuid4()),
                "message": "What happens on weekdays?",
            },
        )
        assert approved_question.status_code == 200, approved_question.text
        assert approved_question.json()["sources"] == ["Shop hours"]
        assert (
            client.post("/api/v1/widget/message", json=visitor_message).json()["answer"]
            == website_reply.json()["answer"]
        )
        assert client.get(root + "/billing/usage", headers=auth).json()["replies_used"] == 3
        assert (
            client.post(
                "/api/v1/widget/lead",
                json={
                    "token": visitor_token,
                    "name": "Visitor",
                    "email": "visitor@example.com",
                    "consent": False,
                },
            ).status_code
            == 422
        )
        lead = client.post(
            "/api/v1/widget/lead",
            json={
                "token": visitor_token,
                "name": "Visitor",
                "email": "visitor@example.com",
                "requirement": "Human help",
                "consent": True,
            },
        )
        assert lead.status_code == 201, lead.text
        assert (
            client.post(
                "/api/v1/widget/lead",
                json={
                    "token": visitor_token,
                    "name": "Visitor",
                    "email": "visitor@example.com",
                    "requirement": "Human help",
                    "consent": True,
                },
            ).json()["id"]
            == lead.json()["id"]
        )
        assert len(client.get(root + "/leads", headers=auth).json()) == 1
        assert client.get(root + "/leads", headers=other).status_code == 404
        assert runtime.execute("SELECT count(*) FROM operix.leads").fetchone()[0] == 0
        assert runtime.execute("SELECT count(*) FROM operix.widget_messages").fetchone()[0] == 0

        async def unavailable(*args, **kwargs):
            raise Problem(503, "ai_unavailable", "Provider unavailable")

        monkeypatch.setattr(gemini, "generate_json", unavailable)
        assert (
            client.post(
                path + "/test",
                headers={**auth, "Idempotency-Key": str(uuid4())},
                json={"revision": 4, "message": "Hello"},
            ).status_code
            == 503
        )
        assert client.get(path + "/studio", headers=auth).json()["performance"]["failed"] == 1
        for _ in range(8):
            assert (
                client.post(
                    path + "/test",
                    headers={**auth, "Idempotency-Key": str(uuid4())},
                    json={"revision": 4, "message": "Hello"},
                ).status_code
                == 503
            )
        assert (
            client.post(
                path + "/test",
                headers={**auth, "Idempotency-Key": str(uuid4())},
                json={"revision": 4, "message": "Hello"},
            ).status_code
            == 429
        )

        invite = client.post(
            root + "/members/invitations",
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={"email": email, "role": "manager"},
        )
        assert invite.status_code == 201
        assert (
            client.post(
                root + "/members/invitations/accept",
                headers=other,
                json={"token": invite.json()["code"].split(".")[1]},
            ).status_code
            == 204
        )
        assert client.get(path + "/studio", headers=other).status_code == 200
        assert client.post(path + "/widget", headers=other).status_code == 403
        assert (
            client.patch(
                root + "/knowledge/" + uploaded.json()["id"] + "/visibility",
                headers=other,
                json={"agent_visible": False},
            ).status_code
            == 403
        )
        assert (
            client.patch(
                path + "/draft", headers=other, json={"revision": 4, "config": config}
            ).status_code
            == 200
        )
        manager_publish = client.post(
            path + "/publish",
            headers={**other, "Idempotency-Key": str(uuid4())},
            json={"revision": 5},
        )
        assert manager_publish.status_code == 200, manager_publish.text
        assert len(manager_publish.json()["versions"]) == 2
        assert client.patch(path, headers=auth, json={"active": False}).status_code == 200
        assert (
            client.post(
                f"/api/v1/widget/{widget_id}/session", json={"origin": "https://example.com"}
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/v1/widget/message",
                json={"token": visitor_token, "key": str(uuid4()), "message": "Can a person help?"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                root + "/agents",
                headers={**auth, "Idempotency-Key": str(uuid4())},
                json={"name": "Replacement"},
            ).status_code
            == 201
        )
        assert (
            client.post(
                path + "/publish",
                headers={**auth, "Idempotency-Key": str(uuid4())},
                json={"revision": 6},
            ).status_code
            == 409
        )
        unicode_config = {
            **config,
            "name": "అ" * 80,
            "personality": "అ" * 300,
            "instructions": "అ" * 2000,
            "business_context": "అ" * 3000,
            "greeting": "అ" * 300,
            "fallback_message": "అ" * 300,
        }
        assert (
            client.patch(
                path + "/draft", headers=auth, json={"revision": 6, "config": unicode_config}
            ).status_code
            == 200
        )
        foreign = next(w for w in client.get(BASE, headers=other).json() if w["id"] != workspace)[
            "id"
        ]
        assert (
            client.get(f"{BASE}/{foreign}/agents/{agent}/studio", headers=other).status_code == 402
        )
        with runtime.transaction():
            bind(runtime, other_id, foreign)
            assert runtime.execute("SELECT count(*) FROM operix.agent_versions").fetchone()[0] == 0
            assert runtime.execute("SELECT count(*) FROM operix.agent_test_runs").fetchone()[0] == 0

        assert client.delete(path, headers=other).status_code == 403
        assert client.delete(path, headers=auth).status_code == 204
        assert client.get(path + "/studio", headers=auth).status_code == 404
        assert client.patch(path, headers=auth, json={"active": True}).status_code == 404
        assert agent not in {
            item["id"] for item in client.get(root + "/agents", headers=auth).json()
        }
