import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { accountDestination } from "../../account-destination";
import {
  googleReturnCookie,
  recoveryCookie,
  supabaseConfig,
} from "../../supabase-config";
import { supabaseServer } from "../../supabase-server";

export async function GET(request: Request) {
  const origin = process.env.WEB_ORIGIN ?? new URL(request.url).origin;
  const query = new URL(request.url).searchParams;
  const client = await supabaseServer();
  const hash = query.get("token_hash");
  const type = query.get("type");
  const code = query.get("code");
  const storage = await cookies();
  const googleReturn = storage.get(googleReturnCookie);
  const fromGoogle = googleReturn !== undefined && !hash;
  if (fromGoogle) storage.delete(googleReturnCookie);
  function redirectTo(path: string) {
    const response = NextResponse.redirect(new URL(path, origin));
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  const failure = fromGoogle ? "/login?error=google" : "/login?error=callback";
  if (!client || query.has("error") || query.has("error_code"))
    return redirectTo(failure);
  const result =
    hash &&
    !code &&
    hash.length <= 512 &&
    (type === "email" || type === "recovery")
      ? await client.auth.verifyOtp({ token_hash: hash, type })
      : code && !hash && code.length <= 512
        ? await client.auth.exchangeCodeForSession(code)
        : null;
  const user = result?.data.user;
  if (
    !result ||
    result.error ||
    !result.data.session ||
    !user?.email_confirmed_at
  ) {
    if (result?.data.session) await client.auth.signOut({ scope: "local" });
    return redirectTo(failure);
  }
  const isRecovery = hash
    ? type === "recovery"
    : "redirectType" in result.data && result.data.redirectType === "recovery";
  if (isRecovery) {
    storage.set(recoveryCookie, user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 900,
      secure: supabaseConfig()?.cookieOptions.secure ?? true,
    });
    return redirectTo("/reset-password");
  }
  storage.delete(recoveryCookie);
  const next = fromGoogle ? googleReturn?.value : query.get("next");
  try {
    return redirectTo(await accountDestination(next));
  } catch {
    return redirectTo("/login?error=callback");
  }
}
