import Link from "next/link";
import { requestPasswordReset } from "../actions";
import { ActionForm } from "../form";
import { PageHeading } from "../page-frame";
import { PublicPage } from "../site-chrome";
import { supabaseConfig } from "../supabase-config";

export default function ForgotPassword() {
  return (
    <PublicPage>
      <main id="main" className="op-wrap op-interior">
        <PageHeading
          label="Workspace access"
          title="Reset your password"
          description="Request a password reset link for your account."
        />
        <section className="op-soft-panel op-access-panel">
          {supabaseConfig() ? (
            <ActionForm action={requestPasswordReset} submit="Send reset link">
              <label>
                Email address{" "}
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </label>
            </ActionForm>
          ) : (
            <p>Password reset is unavailable in this environment.</p>
          )}
          <Link href="/login" className="op-text-link">
            Return to sign in
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
