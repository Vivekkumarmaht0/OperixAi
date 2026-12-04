import asyncio
import hashlib
import hmac
from unittest.mock import AsyncMock, call
from uuid import uuid4

import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.core.errors import Problem
from app.modules.billing import provider


def test_checkout_signature_is_bound_to_payment_and_stored_subscription():
    secret = b"checkout-fixture"
    cfg = settings().model_copy(update={"razorpay_key_secret": SecretStr(secret.decode())})
    signature = hmac.new(secret, b"pay_Test|sub_Stored", hashlib.sha256).hexdigest()
    provider.verify_payment(cfg, "sub_Stored", "pay_Test", signature)
    for subscription, payment in [("sub_Other", "pay_Test"), ("sub_Stored", "pay_Other")]:
        with pytest.raises(Problem) as invalid:
            provider.verify_payment(cfg, subscription, payment, signature)
        assert invalid.value.code == "invalid_signature"


@pytest.mark.parametrize("interval", ["week", "month", "year"])
def test_razorpay_subscription_contract(monkeypatch, interval):
    cfg = settings().model_copy(update={"billing_mode": "razorpay_test"})
    intent, workspace = uuid4(), uuid4()
    plan = "plan_OperixTest"
    notes = {"operix_intent": str(intent), "operix_workspace": str(workspace)}
    link = "https://rzp.io/rzp/operix-test"
    remote_plan = {
        "id": plan,
        "period": f"{interval}ly",
        "interval": 1,
        "item": {"amount": 49900, "currency": "INR"},
    }
    remote_sub = {"id": "sub_OperixTest", "plan_id": plan, "notes": notes, "short_url": link}
    request = AsyncMock(side_effect=[remote_plan, remote_sub, {"id": "sub_OperixTest"}])
    monkeypatch.setattr(provider, "call", request)
    inputs = {
        "intent": intent,
        "workspace": workspace,
        "plan": plan,
        "amount": 49900,
        "currency": "INR",
        "interval": interval,
    }
    checkout = asyncio.run(provider.create_checkout(cfg, **inputs))
    assert checkout.url == link
    asyncio.run(provider.cancel(cfg, checkout.provider_id))
    assert request.await_args_list == [
        call(cfg, "GET", f"plans/{plan}"),
        call(
            cfg,
            "POST",
            "subscriptions",
            {
                "plan_id": plan,
                "total_count": cfg.razorpay_total_count,
                "quantity": 1,
                "customer_notify": False,
                "notes": notes,
            },
        ),
        call(cfg, "POST", "subscriptions/sub_OperixTest/cancel", {"cancel_at_cycle_end": True}),
    ]

    request.reset_mock(side_effect=True)
    request.return_value = {**remote_plan, "item": {"amount": 50, "currency": "INR"}}
    with pytest.raises(Problem) as mismatch:
        asyncio.run(provider.create_checkout(cfg, **inputs))
    assert mismatch.value.code == "plan_mismatch"
    request.assert_awaited_once_with(cfg, "GET", f"plans/{plan}")
