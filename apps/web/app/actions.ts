"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type {
  BillingStatus,
  VerifyPayment,
} from "../../../packages/contracts/client";
import { api, ApiError, sandbox } from "./api-client";
import { loginDestination, planId, sessionName, settingsPath } from "./routes";
import { accountDestination } from "./account-destination";
import { supabaseServer } from "./supabase-server";
import {
  googleReturnCookie,
  recoveryCookie,
  supabaseConfig,
} from "./supabase-config";

export type Result = { error?: string; notice?: string; invite?: string };
const field = (form: FormData, key: string) => String(form.get(key) ?? "");
const message = (e: unknown): Result => ({
  error:
    e instanceof ApiError
      ? e.message
      : "The service is unavailable. Try again.",
});

export async function signIn(_: Result, form: FormData): Promise<Result> {
  const email = field(form, "email").trim();
  const password = field(form, "password");
  if (!email || !password || password.length > 512)
    return { error: "Enter your email and password." };
  let destination: string;
  try {
    if (sandbox()) {
      const auth = await (
        await api({ authenticated: false })
      ).sandboxLogin({ email, password });
      (await cookies()).set(sessionName, auth.access_token, {
        httpOnly: true,
        secure: process.env.WEB_ORIGIN?.startsWith("https://") ?? true,
        sameSite: "strict",
        path: "/",
        maxAge: Math.min(auth.expires_in ?? 1800, 3600),
      });
    } else {
      const client = await supabaseServer();
      if (!client) return { error: "Hosted sign-in is unavailable." };
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user?.email_confirmed_at) {
        if (data.session) await client.auth.signOut({ scope: "local" });
        return {
          error: "Check your credentials and confirm your email address.",
        };
      }
    }
    const storage = await cookies();
    storage.delete(recoveryCookie);
    storage.delete(googleReturnCookie);
    const next = field(form, "next");
    destination = await accountDestination(next);
  } catch (error) {
    return message(error);
  }
  redirect(destination);
}

export async function signInWithGoogle(
  _: Result,
  form: FormData,
): Promise<Result> {
  const config = supabaseConfig();
  const client = await supabaseServer();
  const origin = process.env.WEB_ORIGIN;
  if (!config || !client || !origin)
    return { error: "Google sign-in is unavailable in this environment." };

  let location: string;
  try {
    const settings = await fetch(new URL("/auth/v1/settings", config.url), {
      headers: { apikey: config.key },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!settings.ok)
      return {
        error:
          "Google sign-in is temporarily unavailable. Try again or continue with email.",
      };
    const providers: { external?: { google?: boolean } } =
      await settings.json();
    if (providers.external?.google !== true)
      return {
        error:
          "Google sign-in hasn't been enabled for Operix AI. You can continue with email.",
      };

    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: new URL("/auth/callback", origin).href,
        skipBrowserRedirect: true,
      },
    });
    if (error || !data.url)
      return { error: "Could not start Google sign-in. Try again." };
    const authorization = new URL(data.url);
    if (
      authorization.origin !== new URL(config.url).origin ||
      authorization.pathname !== "/auth/v1/authorize"
    ) {
      return { error: "Could not start Google sign-in. Try again." };
    }
    const next = field(form, "next");
    (await cookies()).set(
      googleReturnCookie,
      next ? loginDestination(next) : "",
      {
        httpOnly: true,
        sameSite: "lax",
        secure: config.cookieOptions.secure,
        path: "/",
        maxAge: 600,
      },
    );
    location = authorization.href;
  } catch (error) {
    return message(error);
  }
  redirect(location);
}

export async function register(_: Result, form: FormData): Promise<Result> {
  const email = field(form, "email").trim();
  const password = field(form, "password");
  if (!email || password.length < 8 || password.length > 512)
    return {
      error: "Enter your email and a password of at least eight characters.",
    };
  const client = await supabaseServer();
  const origin = process.env.WEB_ORIGIN;
  if (!client || !origin)
    return { error: "Registration is unavailable in this environment." };
  const callback = new URL("/auth/callback", origin);
  const next = field(form, "next");
  if (next) callback.searchParams.set("next", loginDestination(next));
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: callback.href },
  });
  if (data.session) {
    await client.auth.signOut({ scope: "local" });
    return { error: "Email confirmation must be enabled for registration." };
  }
  if (error)
    return {
      error: "Could not start registration. Check your details and try again.",
    };
  return { notice: "Check your email for the confirmation link." };
}

export async function signOut() {
  const client = await supabaseServer();
  await client?.auth.signOut({ scope: "local" });
  const storage = await cookies();
  storage.delete(sessionName);
  storage.delete(recoveryCookie);
  storage.delete(googleReturnCookie);
  const name = supabaseConfig()?.cookieOptions.name;
  if (name) {
    storage
      .getAll()
      .filter(
        (cookie) => cookie.name === name || cookie.name.startsWith(name + "."),
      )
      .forEach((cookie) => storage.delete(cookie.name));
  }
  redirect("/login");
}

export async function requestPasswordReset(
  _: Result,
  form: FormData,
): Promise<Result> {
  const email = field(form, "email").trim();
  if (!email) return { error: "Enter your email address." };
  const client = await supabaseServer();
  const origin = process.env.WEB_ORIGIN;
  if (!client || !origin)
    return { error: "Password reset is unavailable in this environment." };
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: new URL("/auth/callback?kind=recovery", origin).href,
  });
  if (error?.status === 429)
    return { error: "Too many attempts. Try again later." };
  return {
    notice: "If this address has an account, you’ll receive a reset link.",
  };
}

export async function updatePassword(
  _: Result,
  form: FormData,
): Promise<Result> {
  const password = field(form, "password");
  if (
    password.length < 8 ||
    password.length > 512 ||
    password !== field(form, "confirmation")
  )
    return { error: "Enter matching passwords of at least eight characters." };
  const client = await supabaseServer();
  const storage = await cookies();
  const recovery = storage.get(recoveryCookie)?.value;
  if (!client || !recovery)
    return { error: "Request a new password reset link." };
  const { data } = await client.auth.getUser();
  if (data.user?.id !== recovery)
    return { error: "Request a new password reset link." };
  const { error } = await client.auth.updateUser({ password });
  if (error)
    return {
      error:
        "Could not reset your password. Request a new link or choose a different password.",
    };
  await client.auth.signOut({ scope: "global" });
  storage.delete(recoveryCookie);
  redirect("/login?reset=complete");
}

export async function startBilling(
  workspaceId: string,
  planSelection: string,
): Promise<{ status?: BillingStatus; error?: string }> {
  const workspace = planId(workspaceId);
  const plan = planId(planSelection);
  if (!workspace || !plan)
    return { error: "Choose a workspace and a published plan." };
  try {
    return {
      status: await (await api()).startCheckout(workspace, { plan_id: plan }),
    };
  } catch (error) {
    return message(error);
  }
}

export async function verifyBilling(
  workspaceId: string,
  payment: VerifyPayment,
): Promise<{ status?: BillingStatus; error?: string }> {
  const workspace = planId(workspaceId);
  if (!workspace) return { error: "The workspace is unavailable." };
  try {
    return { status: await (await api()).verifyCheckout(workspace, payment) };
  } catch (error) {
    return message(error);
  }
}

export async function createAgent(_: Result, form: FormData): Promise<Result> {
  const workspace = planId(field(form, "workspace"));
  const key = planId(field(form, "key"));
  if (!workspace || !key) return { error: "Select a workspace and try again." };
  try {
    await (
      await api()
    ).createAgent(workspace, { name: field(form, "name") }, key);
    return { notice: "Agent added." };
  } catch (error) {
    return message(error);
  }
}

export async function setAgentState(
  _: Result,
  form: FormData,
): Promise<Result> {
  const workspace = planId(field(form, "workspace"));
  const agent = planId(field(form, "agent"));
  const active = field(form, "active");
  if (!workspace || !agent || !["true", "false"].includes(active)) {
    return { error: "Select an agent and try again." };
  }
  try {
    await (
      await api()
    ).setAgentState(workspace, agent, { active: active === "true" });
    return { notice: active === "true" ? "Agent activated." : "Agent paused." };
  } catch (error) {
    return message(error);
  }
}

export async function cancelBilling(
  _: Result,
  form: FormData,
): Promise<Result> {
  const workspace = planId(field(form, "workspace"));
  if (!workspace) return { error: "Select a workspace." };
  try {
    await (await api()).cancelSubscription(workspace);
    return {
      notice:
        "Cancellation requested. Access continues through the paid-through date.",
    };
  } catch (error) {
    return message(error);
  }
}

export async function renameWorkspace(
  _: Result,
  form: FormData,
): Promise<Result> {
  try {
    await (
      await api()
    ).renameWorkspace(field(form, "workspace"), {
      name: field(form, "name").trim(),
    });
  } catch (e) {
    return message(e);
  }
  return { notice: "Workspace name saved." };
}

export async function inviteMember(_: Result, form: FormData): Promise<Result> {
  const role = field(form, "role");
  if (role !== "support" && role !== "manager" && role !== "viewer")
    return { error: "Select a staff role." };
  try {
    const result = await (
      await api()
    ).inviteMember(
      field(form, "workspace"),
      { email: field(form, "email"), role },
      field(form, "key"),
    );
    return {
      invite: result.code,
      notice:
        "Share this code privately with the invited person. It expires in 48 hours.",
    };
  } catch (e) {
    return message(e);
  }
}

export async function joinWorkspace(
  _: Result,
  form: FormData,
): Promise<Result> {
  const code = field(form, "code").trim();
  if (!/^[0-9a-f-]{36}\.[a-f0-9]{64}$/.test(code))
    return { error: "Enter the complete invitation code." };
  const [id, token] = code.split(".");
  try {
    await (await api()).acceptInvite(id, { token });
  } catch (e) {
    return message(e);
  }
  redirect(settingsPath(id));
}

export async function removeMember(_: Result, form: FormData): Promise<Result> {
  try {
    await (
      await api()
    ).removeMember(field(form, "workspace"), field(form, "member"));
  } catch (e) {
    return message(e);
  }
  return { notice: "Member access removed." };
}
