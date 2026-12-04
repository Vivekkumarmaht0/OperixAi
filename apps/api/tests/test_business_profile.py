from uuid import uuid4

from tests.test_foundation import BASE, create

pytest_plugins = ["tests.test_foundation"]


def test_business_profile_resumes_and_remains_owner_scoped(stack):
    client, runtime, (_, _, owner), (_, other_email, other) = stack
    workspace = create(client, owner)
    outside = create(client, other)
    path = f"{BASE}/{workspace}/business-profile"

    assert client.get(path).status_code == 401
    assert client.get(path, headers=other).status_code == 404
    assert client.get(f"{BASE}/{outside}/business-profile", headers=owner).status_code == 404
    initial = client.get(path, headers=owner)
    assert initial.status_code == 200
    assert initial.json()["revision"] == 0
    assert initial.json()["completed_at"] is None

    first = client.patch(
        path,
        headers=owner,
        json={
            "business_name": "The Corner Shop",
            "website_url": "https://example.com",
            "industry": "Independent clothing repair",
            "description": "Repairs and alterations",
            "step": 2,
            "revision": 0,
        },
    )
    assert first.status_code == 200, first.text
    assert first.json()["revision"] == 1
    assert first.json()["business_name"] == "The Corner Shop"
    assert first.json()["industry"] == "Independent clothing repair"
    assert first.json()["website_url"] == "https://example.com/"
    assert client.get(f"{BASE}/{workspace}", headers=owner).json()["name"] == "The Corner Shop"
    assert (
        client.patch(
            path,
            headers=owner,
            json={
                "business_name": "Stale",
                "step": 2,
                "revision": 0,
            },
        ).status_code
        == 409
    )
    assert client.get(path, headers=owner).json()["business_name"] == "The Corner Shop"

    completed = client.patch(
        path,
        headers=owner,
        json={
            "business_name": "The Corner Shop",
            "website_url": "https://example.com",
            "industry": "Independent clothing repair",
            "description": "Repairs and alterations",
            "business_email": "shop@example.com",
            "business_phone": "+91 98765 43210",
            "business_location": "Hyderabad",
            "products_services": "Alterations and repairs",
            "target_customers": "Local residents",
            "business_goals": "Answer enquiries quickly",
            "preferred_language": "Telugu",
            "working_hours": "Monday to Saturday, 10–6",
            "step": 4,
            "revision": 1,
            "complete": True,
        },
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["completed_at"] is not None
    assert client.get(path, headers=owner).json()["business_goals"] == "Answer enquiries quickly"
    assert (
        client.patch(
            path,
            headers=owner,
            json={
                "business_name": "The Corner Shop",
                "business_email": "invalid",
                "step": 4,
                "revision": 2,
            },
        ).status_code
        == 422
    )

    invitation = client.post(
        f"{BASE}/{workspace}/members/invitations",
        headers={**owner, "Idempotency-Key": str(uuid4())},
        json={"email": other_email, "role": "manager"},
    )
    assert invitation.status_code == 201
    assert (
        client.post(
            f"{BASE}/{workspace}/members/invitations/accept",
            headers=other,
            json={"token": invitation.json()["code"].split(".")[1]},
        ).status_code
        == 204
    )
    assert client.get(path, headers=other).status_code == 403
    assert (
        client.patch(
            path,
            headers=other,
            json={
                "business_name": "Wrong",
                "step": 4,
                "revision": 2,
            },
        ).status_code
        == 403
    )
    assert runtime.execute("SELECT count(*) FROM operix.business_profiles").fetchone()[0] == 0
    actions = [
        item["action"] for item in client.get(f"{BASE}/{workspace}/audit", headers=owner).json()
    ]
    assert "business_profile.saved" in actions
