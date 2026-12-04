import { NextResponse } from "next/server";
import { checkoutPath, planId } from "../../routes";

// Razorpay's browser callback is a convenience return path only. It carries no
// entitlement authority; CheckoutProgress obtains verified status from FastAPI.
export function GET(request: Request) {
  const workspace = planId(new URL(request.url).searchParams.get("workspace"));
  return NextResponse.redirect(
    new URL(checkoutPath(undefined, workspace), request.url),
    303,
  );
}
