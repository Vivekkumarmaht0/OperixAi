import { PasswordField } from "./password-field";
import Link from "next/link";
import { ArrowUpRight, KeyRound } from "lucide-react";
import { register, signIn, signInWithGoogle } from "./actions";
import { sandbox } from "./api-client";
import { ActionForm } from "./form";
import { PublicPage } from "./site-chrome";
import { supabaseConfig } from "./supabase-config";

export function AuthForm({
  signup = false,
  next,
  feedback,
}: {
  signup?: boolean;
  next?: string;
  feedback?: string;
}) {
  const local = sandbox();
  const switchRoute = signup ? "/login" : "/register";
  return (
    <PublicPage>
      <main id="main" className="op-wrap op-auth">
        <section className="op-auth-intro">
          <p className="op-kicker">
            <span />
            Workspace access
          </p>
          <h1>{signup ? "Create an account" : "Sign in to Operix AI"}</h1>
          <p className="op-section-copy">
            {signup
              ? "Get started with your business workspace."
              : "Access your workspace and manage your team."}
          </p>
          <Link href="/docs" className="op-text-link">
            Workspace guide <ArrowUpRight size={16} />
          </Link>
        </section>
        <section className="op-auth-card">
          <div className="op-auth-card-top">
            <span className="op-icon-tile">
              <KeyRound size={20} />
            </span>
            {local && <span className="op-status-chip">Local sandbox</span>}
          </div>
          {signup && local ? (
            <>
              <h2>Registration unavailable</h2>
              <p>Use a sandbox account to explore workspace settings.</p>
              <Link
                className="site-button primary"
                href={next ? { pathname: "/login", query: { next } } : "/login"}
              >
                Go to sign in
              </Link>
            </>
          ) : (
            <>
              <h2>{signup ? "Register" : "Sign in"}</h2>
              {feedback && <p role="status">{feedback}</p>}
              {local && (
                <p>
                  Use owner@example.com or staff@example.com with the matching
                  password in your local .env file.
                </p>
              )}
              {supabaseConfig() && (
                <div className="op-auth-google">
                  <ActionForm
                    action={signInWithGoogle}
                    submit="Continue with Google"
                    pendingLabel="Connecting to Google…"
                    secondary
                  >
                    {next && <input type="hidden" name="next" value={next} />}
                  </ActionForm>
                  <p className="op-auth-divider">or continue with email</p>
                </div>
              )}
              <ActionForm
                action={signup ? register : signIn}
                submit={signup ? "Create account" : "Sign in"}
                pendingLabel={signup ? "Creating account…" : "Signing in…"}
              >
                {next && <input type="hidden" name="next" value={next} />}
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete={signup ? "email" : "username"}
                    required
                  />
                </label>
                <PasswordField newPassword={signup} />
              </ActionForm>
              {!local && (
                <p>
                  <Link
                    href={
                      next
                        ? { pathname: switchRoute, query: { next } }
                        : switchRoute
                    }
                  >
                    {signup
                      ? "Already have an account? Sign in"
                      : "Create an account"}
                  </Link>
                </p>
              )}
              {!local && !signup && (
                <Link className="op-text-link" href="/forgot-password">
                  Forgot password?
                </Link>
              )}
            </>
          )}
        </section>
      </main>
    </PublicPage>
  );
}
