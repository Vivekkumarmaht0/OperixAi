import asyncio
import socket

import pytest

from app.core.errors import Problem
from app.modules import knowledge


def test_website_import_pins_public_dns_and_obeys_robots(monkeypatch):
    async def approved(url):
        assert url == "https://example.com/about"
        return "93.184.215.14"

    calls = []

    def fetch(host, address, path, limit):
        calls.append((host, address, path, limit))
        if path == "/robots.txt":
            return 200, "text/plain", b"User-agent: *\nAllow: /about"
        return 200, "text/html", b"<h1>Real business page</h1>"

    monkeypatch.setattr(knowledge, "public_https", approved)
    monkeypatch.setattr(knowledge, "pinned_get", fetch)
    assert "Real business page" in asyncio.run(
        knowledge.fetch_public_page("https://example.com/about")
    )
    assert calls == [
        ("example.com", "93.184.215.14", "/robots.txt", 200_000),
        ("example.com", "93.184.215.14", "/about", knowledge.MAX_FILE),
    ]

    def disallowed(host, address, path, limit):
        return 200, "text/plain", b"User-agent: *\nDisallow: /about"

    monkeypatch.setattr(knowledge, "pinned_get", disallowed)
    with pytest.raises(Problem) as denied:
        asyncio.run(knowledge.fetch_public_page("https://example.com/about"))
    assert denied.value.status == 403

    def redirect(host, address, path, limit):
        return (404, "text/plain", b"") if path == "/robots.txt" else (302, "text/html", b"")

    monkeypatch.setattr(knowledge, "pinned_get", redirect)
    with pytest.raises(Problem) as redirected:
        asyncio.run(knowledge.fetch_public_page("https://example.com/about"))
    assert redirected.value.status == 422


def test_website_import_rejects_private_dns(monkeypatch):
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *args, **kwargs: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))],
    )
    with pytest.raises(Problem) as blocked:
        asyncio.run(knowledge.public_https("https://internal.example/"))
    assert blocked.value.status == 422
