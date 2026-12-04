import asyncio
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from time import monotonic
from uuid import UUID

import httpx
import jwt
from pydantic import EmailStr, TypeAdapter, ValidationError

from .config import Settings
from .errors import identity_unavailable, unauthenticated

LOCAL_ISSUER = "urn:operix:local"
HOSTED_ALGORITHMS = ("RS256", "ES256")
KEY_MAX_AGE_SECONDS = 300
KEY_RETRY_SECONDS = 10
ACCOUNTS = {
    "owner@example.com": UUID("e9dab96d-bc10-450a-a0ad-320623b58e64"),
    "staff@example.com": UUID("e9dab96d-bc10-450a-a0ad-320623b58e65"),
}
EMAIL = TypeAdapter(EmailStr)


@dataclass(frozen=True)
class Identity:
    id: UUID
    email: str


def issue_local(email: str, password: str, config: Settings) -> str:
    if config.auth_mode != "sandbox" or config.app_env not in {"local", "test"}:
        raise unauthenticated()
    credential = (
        config.sandbox_owner_password
        if email == "owner@example.com"
        else config.sandbox_staff_password
    )
    assert credential and config.sandbox_signing_key
    matched = secrets.compare_digest(password.encode(), credential.get_secret_value().encode())
    if not matched or email not in ACCOUNTS:
        raise unauthenticated()
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(ACCOUNTS[email]),
            "email": email,
            "role": "authenticated",
            "iss": LOCAL_ISSUER,
            "aud": "authenticated",
            "iat": now,
            "exp": now + timedelta(minutes=30),
        },
        config.sandbox_signing_key.get_secret_value(),
        algorithm="HS256",
    )


class Verifier:
    def __init__(self, config: Settings) -> None:
        self.config = config
        self.keys: dict[str, jwt.PyJWK] = {}
        self.fetched = float("-inf")
        self.retry_after = float("-inf")
        self.lock = asyncio.Lock()

    async def signing_key(self, kid: str) -> jwt.PyJWK:
        async with self.lock:
            now = monotonic()
            age = now - self.fetched
            if age > KEY_MAX_AGE_SECONDS or (kid not in self.keys and age > KEY_RETRY_SECONDS):
                if now < self.retry_after:
                    raise identity_unavailable()
                try:
                    async with httpx.AsyncClient(timeout=4) as client:
                        response = await client.get(
                            self.config.supabase_url + "/auth/v1/.well-known/jwks.json"
                        )
                        response.raise_for_status()
                    payload = response.json()
                    if not isinstance(payload, dict):
                        raise ValueError("Expected a signing key set")
                    items = jwt.PyJWKSet.from_dict(payload).keys
                    keys = {
                        key_id: key
                        for key in items
                        if (key_id := key.key_id)
                        and key.public_key_use in (None, "sig")
                        and key.algorithm_name in HOSTED_ALGORITHMS
                    }
                    if not keys:
                        raise ValueError("No supported signing keys")
                except (
                    httpx.HTTPError,
                    ValueError,
                    jwt.PyJWTError,
                    KeyError,
                    TypeError,
                    AttributeError,
                ) as exc:
                    self.retry_after = monotonic() + KEY_RETRY_SECONDS
                    raise identity_unavailable() from exc
                self.keys = keys
                self.fetched = monotonic()
            if kid not in self.keys:
                raise unauthenticated()
            return self.keys[kid]

    async def verify(self, token: str) -> Identity:
        try:
            if len(token) > 8192:
                raise unauthenticated()
            key: str | jwt.PyJWK
            audience = self.config.supabase_audience
            if self.config.auth_mode == "sandbox":
                assert self.config.sandbox_signing_key
                key = self.config.sandbox_signing_key.get_secret_value()
                algorithms, issuer, audience = ["HS256"], LOCAL_ISSUER, "authenticated"
            else:
                header = jwt.get_unverified_header(token)
                if header.get("alg") not in HOSTED_ALGORITHMS or not isinstance(
                    header.get("kid"), str
                ):
                    raise unauthenticated()
                key = await self.signing_key(header["kid"])
                if key.algorithm_name != header["alg"]:
                    raise unauthenticated()
                algorithms, issuer = [key.algorithm_name], self.config.supabase_url + "/auth/v1"
            claims = jwt.decode(
                token,
                key,
                algorithms=algorithms,
                audience=audience,
                issuer=issuer,
                options={"require": ["exp", "iat", "iss", "aud", "sub", "email", "role"]},
            )
            if claims["role"] != "authenticated" or claims.get("is_anonymous"):
                raise unauthenticated()
            return Identity(UUID(claims["sub"]), EMAIL.validate_python(claims["email"]).lower())
        except (jwt.PyJWTError, ValidationError, ValueError, TypeError, AttributeError) as exc:
            raise unauthenticated() from exc
