import { PasswordField } from "../password-field";
import Link from "next/link";
import { cookies } from "next/headers";
import { updatePassword } from "../actions";
import { ActionForm } from "../form";
import { PageHeading } from "../page-frame";
import { PublicPage } from "../site-chrome";
import { recoveryCookie } from "../supabase-config";
import { supabaseServer } from "../supabase-server";

export default async function ResetPassword() {
  const recovery = (await cookies()).get(recoveryCookie)?.value;
  const client = recovery ? await supabaseServer(true) : null;
  const current = client ? await client.auth.getUser() : null;
  const canReset = recovery && current?.data.user?.id === recovery;
  return (
    <PublicPage>
      <main id="main" className="op-wrap op-interior">
        <PageHeading label="Workspace access" title="Set a new password" />
        <section className="op-soft-panel op-access-panel">
          {canReset ? (
            <ActionForm action={updatePassword} submit="Update password">
              <PasswordField label="New password" newPassword />
              <PasswordField
                label="Confirm password"
                name="confirmation"
                newPassword
              />
            </ActionForm>
          ) : (
            <>
              <p>Open a valid password reset link to continue.</p>
              <Link href="/forgot-password" className="op-text-link">
                Request a new link
              </Link>
            </>
          )}
        </section>
      </main>
    </PublicPage>
  );
}
