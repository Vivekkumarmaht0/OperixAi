import asyncio

from app.core.errors import Problem
from app.modules import knowledge, website_crawl


def test_crawl_sitemap_links_duplicates_and_boundary(monkeypatch):
    async def public(_url):
        return "93.184.215.14"

    def pinned(host, address, path, limit):
        assert host == "example.com" and address == "93.184.215.14"
        if path == "/robots.txt":
            return 200, "text/plain", b"Sitemap: https://example.com/sitemap.xml\n"
        assert path == "/sitemap.xml" and limit == 200_000
        return (
            200,
            "application/xml",
            (
                b"<urlset><url><loc>https://example.com/services</loc></url>"
                b"<url><loc>https://elsewhere.test/private</loc></url>"
                b"<url><loc>https://example.com/duplicate</loc></url>"
                b"<url><loc>https://example.com/private</loc></url></urlset>"
            ),
        )

    seen = []

    async def page(url):
        seen.append(url)
        if url.endswith("/private"):
            raise Problem(403, "robots_disallowed", "Not permitted")
        if url.endswith("/services") or url.endswith("/duplicate"):
            return "<title>Services</title><h1>Consulting</h1><p>We advise teams.</p>"
        if url.endswith("/contact"):
            return "<title>Contact</title><p>Email hello@example.com.</p>"
        return (
            "<title>Home</title><a href='/contact'>Contact</a>"
            "<a href='https://elsewhere.test/secret'>Outside</a>"
        )

    monkeypatch.setattr(knowledge, "public_https", public)
    monkeypatch.setattr(knowledge, "pinned_get", pinned)
    monkeypatch.setattr(knowledge, "fetch_public_page", page)
    pages, skipped = asyncio.run(website_crawl.collect("https://example.com/", 5))
    assert [item.url for item in pages] == [
        "https://example.com/",
        "https://example.com/services",
        "https://example.com/contact",
    ]
    assert pages[1].category == "service" and pages[1].headings == ["Consulting"]
    assert ("https://example.com/duplicate", "duplicate_content") in skipped
    assert ("https://example.com/private", "robots_disallowed") in skipped
    assert all("elsewhere" not in url for url in seen)
    assert website_crawl.normalize("https://example.com", "https://127.0.0.1/x") is None
    assert website_crawl.normalize("https://example.com", "https://example.com:bad/x") is None
