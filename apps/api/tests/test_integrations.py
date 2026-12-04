from uuid import uuid4

from tests.test_foundation import BASE, create

pytest_plugins = ["tests.test_foundation"]


def test_integration_inventory_is_owner_scoped_and_truthful(stack):
    client, _, (_, _, owner), (_, staff_email, staff) = stack
    workspace = create(client, owner)
    outside = create(client, staff)
    path = f"{BASE}/{workspace}/integrations"
    assert client.get(path).status_code == 401
    assert client.get(path, headers=staff).status_code == 404
    assert client.get(f"{BASE}/{outside}/integrations", headers=owner).status_code == 404

    response = client.get(path, headers=owner)
    assert response.status_code == 200, response.text
    assert response.json()["workspace_eligible"] is False
    items = {item["code"]: item for item in response.json()["connections"]}
    assert items["website_content"]["state"] == "available"
    assert items["website_content"]["item_count"] == 0
    assert items["razorpay_billing"]["state"] in {"sandbox", "not_available"}
    for provider in (
        "whatsapp",
        "instagram",
        "facebook",
        "shopify",
        "woocommerce",
        "razorpay_merchant",
        "google_sheets",
        "google_calendar",
        "email",
        "custom_api",
        "webhooks",
    ):
        assert items[provider]["state"] == "not_available"

    invitation = client.post(
        f"{BASE}/{workspace}/members/invitations",
        headers={**owner, "Idempotency-Key": str(uuid4())},
        json={"email": staff_email, "role": "support"},
    )
    assert invitation.status_code == 201
    token = invitation.json()["code"].split(".")[1]
    assert (
        client.post(
            f"{BASE}/{workspace}/members/invitations/accept",
            headers=staff,
            json={"token": token},
        ).status_code
        == 204
    )
    assert client.get(path, headers=staff).status_code == 403
