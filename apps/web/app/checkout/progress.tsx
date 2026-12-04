"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { BillingStatus } from "../../../../packages/contracts/client";
import { startBilling, verifyBilling } from "../actions";
import { dashboardPath } from "../routes";
import { loadRazorpay } from "./razorpay";

export function CheckoutProgress({
  initial,
  workspace,
  plan,
  email,
}: {
  initial: BillingStatus;
  workspace: string;
  plan?: string;
  email?: string;
}) {
  const [status, setStatus] = useState(initial);
  const [phase, setPhase] = useState<
    "ready" | "opening" | "verifying" | "waiting" | "retry"
  >("ready");
  const [notice, setNotice] = useState("");
  const [paused, setPaused] = useState(false);
  const router = useRouter();
  const waiting = ["pending", "provisioning", "past_due"].includes(
    status.state,
  );
  const canStart = [
    "none",
    "failed",
    "completed",
    "cancelled",
    "expired",
  ].includes(status.state);

  useEffect(() => {
    if (!status.eligible) return;
    const timer = setTimeout(
      () => router.replace(dashboardPath(workspace)),
      1500,
    );
    return () => clearTimeout(timer);
  }, [router, status.eligible, workspace]);

  useEffect(() => {
    if (
      status.eligible ||
      !waiting ||
      paused ||
      phase === "opening" ||
      phase === "verifying"
    )
      return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function poll() {
      try {
        const response = await fetch(
          `/api/billing-status?workspace=${encodeURIComponent(workspace)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (response.status === 401) {
          router.refresh();
          return;
        }
        if (response.ok) {
          const next: BillingStatus = await response.json();
          if (!controller.signal.aborted) setStatus(next);
        }
      } catch {
        // Retry transient connection failures within the polling window.
      }
      if (controller.signal.aborted) return;
      if (++attempts < 40) timer = setTimeout(poll, 2500);
      else setPaused(true);
    }
    timer = setTimeout(poll, 1500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [status.eligible, waiting, paused, phase, router, workspace]);

  async function pay() {
    setPhase("opening");
    setNotice("");
    setPaused(false);
    try {
      let current = status;
      const Razorpay =
        current.mode === "razorpay_test" ? await loadRazorpay() : undefined;
      if (canStart && plan) {
        const result = await startBilling(workspace, plan);
        if (!result.status) throw new Error(result.error);
        current = result.status;
        setStatus(current);
      }
      if (
        current.eligible ||
        current.mode === "sandbox" ||
        current.state === "provisioning"
      ) {
        setPhase("waiting");
        return;
      }
      if (
        !Razorpay ||
        !current.checkout_key_id ||
        !current.checkout_subscription_id
      ) {
        throw new Error(
          "Checkout is unavailable. Check billing status before retrying.",
        );
      }
      let completed = false;
      const checkout = new Razorpay({
        key: current.checkout_key_id,
        subscription_id: current.checkout_subscription_id,
        name: "Operix AI",
        prefill: { email },
        theme: { color: "#ff5900" },
        retry: { enabled: false },
        handler: async (receipt) => {
          completed = true;
          setPhase("verifying");
          setPaused(false);
          try {
            const result = await verifyBilling(workspace, receipt);
            if (result.status) setStatus(result.status);
            else
              setNotice(
                "The payment response could not be verified. We’ll check with the payment service before you retry.",
              );
          } catch {
            setNotice(
              "Verification is still pending. Check your payment status before retrying.",
            );
          } finally {
            setPhase("waiting");
          }
        },
        modal: {
          ondismiss: () => {
            if (!completed) {
              setNotice("Checkout closed. You can resume payment here.");
              setPhase("ready");
            }
          },
        },
      });
      checkout.on("payment.failed", () => {
        completed = true;
        setNotice(
          "Payment failed. Try again or use a different payment method.",
        );
        setPhase("retry");
        checkout.close();
      });
      checkout.open();
    } catch (error) {
      setNotice(
        error instanceof Error && error.message
          ? error.message
          : "Could not open checkout. Try again.",
      );
      setPhase("retry");
    }
  }

  const canPay = Boolean(
    (status.checkout_subscription_id || (canStart && plan)) &&
    (phase === "ready" ||
      phase === "retry" ||
      (phase === "waiting" && status.state === "failed")),
  );

  if (status.eligible)
    return <p role="status">Payment Successful! Welcome to Operix AI.</p>;
  return (
    <div className="op-checkout-payment">
      {status.mode === "sandbox" && (
        <p>Local simulator. No payment is collected.</p>
      )}
      {notice && <p role="alert">{notice}</p>}
      {status.state === "past_due" && (
        <p role="alert">
          A payment failed. Check Billing for recovery options.
        </p>
      )}
      {status.state === "failed" && (
        <p role="alert">
          This checkout expired.{" "}
          {plan
            ? "Retry payment to start a new checkout."
            : "Select a plan to retry payment."}
        </p>
      )}
      {phase === "opening" && <p role="status">Opening checkout…</p>}
      {phase === "verifying" && <p role="status">Verifying payment…</p>}
      {waiting && phase !== "opening" && phase !== "verifying" && !canPay && (
        <p role="status">
          {paused ? "Confirmation is still pending." : "Confirming payment…"}
        </p>
      )}
      {canPay && (
        <button type="button" className="site-button primary" onClick={pay}>
          {phase === "retry" || status.state === "failed"
            ? "Retry Payment"
            : status.mode === "sandbox"
              ? "Start sandbox checkout"
              : "Pay Now"}
        </button>
      )}
      {paused && (
        <button
          type="button"
          className="site-button quiet"
          onClick={() => setPaused(false)}
        >
          Check payment status
        </button>
      )}
      <Link
        className="op-text-link"
        href={`/app/billing?workspace=${workspace}`}
      >
        View billing
      </Link>
    </div>
  );
}
