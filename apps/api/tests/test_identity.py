import asyncio
import secrets
import unittest
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from pydantic import ValidationError
from unittest.mock import patch

from app.core.config import Settings
from app.core.errors import Problem
from app.core.identity import ACCOUNTS, Verifier, issue_local
from app.modules.workspaces.schemas import Invite, Login, Profile, Redeem


def config(**overrides: object) -> Settings:
    values = dict(
        app_env="test",
        auth_mode="sandbox",
        web_origin="http://localhost:3000",
        database_url="postgresql+psycopg://operix_runtime:unused@localhost/test",
        redis_url="redis://localhost",
        sandbox_signing_key=secrets.token_urlsafe(32),
        invitation_secret=secrets.token_urlsafe(32),
        sandbox_owner_password=secrets.token_urlsafe(24),
        sandbox_staff_password=secrets.token_urlsafe(24),
    )
    return Settings.model_validate({**values, **overrides})


class IdentityTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.cfg = config()
        self.verifier = Verifier(self.cfg)
        self.email = "owner@example.com"
        self.token = issue_local(
            self.email, self.cfg.sandbox_owner_password.get_secret_value(), self.cfg
        )
        self.key = self.cfg.sandbox_signing_key.get_secret_value()

    async def test_signed_sandbox_identity(self) -> None:
        identity = await self.verifier.verify(self.token)
        self.assertEqual((identity.id, identity.email), (ACCOUNTS[self.email], self.email))

    async def test_invalid_claims_and_signatures(self) -> None:
        original = jwt.decode(self.token, self.key, algorithms=["HS256"], audience="authenticated")
        for change in (
            {"exp": 1},
            {"aud": "another"},
            {"iss": "untrusted"},
            {"sub": "invalid"},
            {"role": "service_role"},
            {"is_anonymous": True},
            {"email": "invalid"},
            {"iat": 4102444800},
        ):
            with self.subTest(change=change), self.assertRaises(Problem) as error:
                await self.verifier.verify(
                    jwt.encode({**original, **change}, self.key, algorithm="HS256")
                )
            self.assertEqual(error.exception.status, 401)
        for token in [
            jwt.encode(original, secrets.token_urlsafe(32), algorithm="HS256"),
            jwt.encode(original, None, algorithm="none"),
            "invalid",
            "x" * 8200,
        ]:
            with self.assertRaises(Problem):
                await self.verifier.verify(token)

    async def test_supabase_project_jwks_and_unknown_key(self) -> None:
        cfg = config(auth_mode="supabase", supabase_url="https://project.example.com")
        private = ec.generate_private_key(ec.SECP256R1())
        public = jwt.algorithms.ECAlgorithm.to_jwk(private.public_key(), as_dict=True)
        public.update(kid="local-test", alg="ES256", use="sig")
        calls = []

        def discovery(request: httpx.Request) -> httpx.Response:
            calls.append(str(request.url))
            return httpx.Response(200, json={"keys": [public]})

        transport = httpx.MockTransport(discovery)
        now = datetime.now(UTC)
        claims = dict(
            iat=now,
            exp=now + timedelta(minutes=5),
            iss=cfg.supabase_url + "/auth/v1",
            aud="authenticated",
            role="authenticated",
            sub=str(uuid4()),
            email=self.email,
        )
        token = jwt.encode(claims, private, algorithm="ES256", headers={"kid": "local-test"})
        verifier = Verifier(cfg)
        client = httpx.AsyncClient(transport=transport)
        with patch("app.core.identity.httpx.AsyncClient", return_value=client):
            self.assertEqual((await verifier.verify(token)).email, self.email)
            self.assertEqual((await verifier.verify(token)).email, self.email)
            with self.assertRaises(Problem):
                await verifier.verify(
                    jwt.encode(claims, private, algorithm="ES256", headers={"kid": "other"})
                )
            with self.assertRaises(Problem):
                await verifier.verify(self.token)
        self.assertEqual(calls, [cfg.supabase_url + "/auth/v1/.well-known/jwks.json"])

    async def test_jwks_outage(self) -> None:
        cfg = config(auth_mode="supabase", supabase_url="https://project.example.com")
        private = ec.generate_private_key(ec.SECP256R1())
        public = jwt.algorithms.ECAlgorithm.to_jwk(private.public_key(), as_dict=True)
        public.update(kid="example", alg="ES256", use="sig")
        provider_response = httpx.Response(503)
        attempts = 0
        now = 0.0

        def discovery(_: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return provider_response

        make_client = httpx.AsyncClient
        verifier = Verifier(cfg)
        with (
            patch(
                "app.core.identity.httpx.AsyncClient",
                side_effect=lambda **options: make_client(
                    transport=httpx.MockTransport(discovery), **options
                ),
            ),
            patch("app.core.identity.monotonic", side_effect=lambda: now),
        ):
            outcomes = await asyncio.gather(
                *(verifier.signing_key("example") for _ in range(5)), return_exceptions=True
            )
            for outcome in outcomes:
                assert isinstance(outcome, Problem)
                self.assertEqual(outcome.code, "identity_unavailable")
            self.assertEqual(attempts, 1)

            now = 11.0
            provider_response = httpx.Response(200, json={"keys": [public]})
            self.assertEqual((await verifier.signing_key("example")).key_id, "example")
            self.assertEqual(attempts, 2)

            now = 22.0
            provider_response = httpx.Response(200, json=["invalid"])
            with self.assertRaises(Problem) as malformed:
                await verifier.signing_key("new-key")
            self.assertEqual(malformed.exception.status, 503)
            self.assertEqual((await verifier.signing_key("example")).key_id, "example")
            self.assertEqual(attempts, 3)

            now = 312.0
            provider_response = httpx.Response(200, json={"keys": []})
            with self.assertRaises(Problem) as expired:
                await verifier.signing_key("example")
            self.assertEqual(expired.exception.status, 503)
            self.assertEqual(attempts, 4)

    def test_local_credentials_and_mode(self) -> None:
        for email, password in [
            (self.email, "wrong"),
            ("unknown@example.com", self.cfg.sandbox_staff_password.get_secret_value()),
        ]:
            with self.assertRaises(Problem):
                issue_local(email, password, self.cfg)
        with self.assertRaises(Problem):
            issue_local(
                self.email,
                "unused",
                config(auth_mode="supabase", supabase_url="https://project.example.com"),
            )

    def test_fail_closed_settings(self) -> None:
        for invalid in [
            {"app_env": "production"},
            {"app_env": "staging", "web_origin": "https://web.example.com"},
            {"web_origin": "*"},
            {"database_url": "postgresql://postgres@localhost/db"},
            {"auth_mode": "supabase", "supabase_url": "http://127.0.0.1"},
            {"sandbox_signing_key": "short"},
            {"invitation_secret": "short"},
        ]:
            with self.subTest(invalid=invalid), self.assertRaises(ValidationError):
                config(**invalid)

    def test_request_boundaries(self) -> None:
        self.assertEqual(Login(email=self.email, password="example").email, self.email)
        self.assertEqual(Profile(name="  Store  ").name, "Store")
        for model, data in [
            (Profile, {"name": " "}),
            (Profile, {"name": "Store", "workspace_id": str(uuid4())}),
            (Invite, {"email": self.email, "role": "owner"}),
            (Redeem, {"token": "invalid"}),
        ]:
            with self.assertRaises(ValidationError):
                model.model_validate(data)
