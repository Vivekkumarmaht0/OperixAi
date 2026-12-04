import type { VerifyPayment } from "../../../../packages/contracts/client";

type Options = {
  key: string;
  subscription_id: string;
  name: string;
  prefill: { email?: string };
  theme: { color: string };
  retry: { enabled: boolean };
  handler: (receipt: VerifyPayment) => void;
  modal: { ondismiss: () => void };
};

type CheckoutWindow = Window & {
  Razorpay?: new (options: Options) => {
    open(): void;
    close(): void;
    on(event: "payment.failed", callback: () => void): void;
  };
};

let loading: Promise<void> | undefined;

export async function loadRazorpay() {
  const browser: CheckoutWindow = window;
  if (!browser.Razorpay) {
    loading ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      const timeout = window.setTimeout(fail, 10000);
      function fail() {
        window.clearTimeout(timeout);
        script.remove();
        reject(new Error("Could not load Razorpay."));
      }
      script.onload = () => {
        window.clearTimeout(timeout);
        if (browser.Razorpay) resolve();
        else fail();
      };
      script.onerror = fail;
      document.head.append(script);
    }).finally(() => {
      loading = undefined;
    });
    await loading;
  }
  if (!browser.Razorpay) throw new Error("Could not load Razorpay.");
  return browser.Razorpay;
}
