"""Create and map the nine immutable Operix Razorpay *test* plans.

Run only with test credentials. The script intentionally requires --apply so
reading a plan catalog can never create provider-side records by accident.
"""

import argparse
import os
from typing import Any

import httpx
import psycopg

EXPECTED = {
    ("starter", "week"): (12900, "Starter Weekly", "weekly"),
    ("starter", "month"): (49900, "Starter Monthly", "monthly"),
    ("starter", "year"): (479000, "Starter Yearly", "yearly"),
    ("growth", "week"): (37900, "Growth Weekly", "weekly"),
    ("growth", "month"): (149900, "Growth Monthly", "monthly"),
    ("growth", "year"): (1439000, "Growth Yearly", "yearly"),
    ("professional", "week"): (99900, "Professional Weekly", "weekly"),
    ("professional", "month"): (399900, "Professional Monthly", "monthly"),
    ("professional", "year"): (3839000, "Professional Yearly", "yearly"),
}


def require(name: str) -> str:
    value = os.environ.get(name, "")
    if not value:
        raise SystemExit(f"{name} is required")
    return value


def database_url() -> str:
    return require("MIGRATION_DATABASE_URL").replace("postgresql+psycopg://", "postgresql://")


def valid(remote: dict[str, Any], amount: int, period: str) -> bool:
    item = remote.get("item")
    return (
        isinstance(remote.get("id"), str)
        and remote["id"].startswith("plan_")
        and remote.get("period") == period
        and remote.get("interval") == 1
        and isinstance(item, dict)
        and item.get("amount") == amount
        and item.get("currency") == "INR"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="create missing Razorpay test plans and map them")
    args = parser.parse_args()
    key_id = require("RAZORPAY_KEY_ID")
    secret = require("RAZORPAY_KEY_SECRET")
    if not key_id.startswith("rzp_test_"):
        raise SystemExit("Only Razorpay test keys are accepted")
    with psycopg.connect(database_url()) as db, httpx.Client(
        base_url="https://api.razorpay.com/v1/", auth=(key_id, secret), timeout=10
    ) as client:
        rows = db.execute(
            "SELECT id,code,interval,price_minor,provider_plan_id FROM operix.plans WHERE active ORDER BY code,interval"
        ).fetchall()
        if {(code, interval) for _, code, interval, _, _ in rows} != set(EXPECTED):
            raise SystemExit("The local active Operix plan catalog does not match the approved nine-plan matrix")
        for plan_id, code, interval, amount, mapped in rows:
            expected_amount, name, period = EXPECTED[code, interval]
            if amount != expected_amount:
                raise SystemExit(f"{code}/{interval} has an unexpected amount")
            remote: dict[str, Any] | None = None
            if mapped:
                response = client.get(f"plans/{mapped}")
                if response.status_code == 200:
                    remote = response.json()
                if not remote or not valid(remote, amount, period):
                    raise SystemExit(f"Mapped Razorpay plan for {code}/{interval} does not match Operix terms")
                print(f"verified {code}/{interval}: {mapped}")
                continue
            if not args.apply:
                print(f"would create {code}/{interval}: INR {amount} {period}")
                continue
            response = client.post(
                "plans",
                json={
                    "period": period,
                    "interval": 1,
                    "item": {
                        "name": f"Operix AI {name}",
                        "description": f"Operix AI {name} workspace subscription (test)",
                        "amount": amount,
                        "currency": "INR",
                    },
                    "notes": {"operix_code": code, "operix_interval": interval, "environment": "test"},
                },
            )
            response.raise_for_status()
            remote = response.json()
            if not valid(remote, amount, period):
                raise SystemExit(f"Razorpay returned an invalid plan for {code}/{interval}")
            db.execute("UPDATE operix.plans SET provider_plan_id=%s WHERE id=%s", (remote["id"], plan_id))
            print(f"created and mapped {code}/{interval}: {remote['id']}")
        if args.apply:
            db.commit()


if __name__ == "__main__":
    main()
