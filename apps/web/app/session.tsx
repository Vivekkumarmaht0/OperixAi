import "server-only";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, LogOut, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { signOut } from "./actions";
import { api, ApiError, sandbox } from "./api-client";
import { loginPath, sessionName, settingsPath } from "./routes";
import { Brand } from "./brand";

export async function requireSession(destination: string) {
  const login = loginPath(destination);
  if (sandbox() && !(await cookies()).get(sessionName)?.value) redirect(login);
  const client = await api();
  try {
    return { client, workspaces: await client.listWorkspaces() };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect(login);
    if (error instanceof ApiError && error.status === 403) notFound();
    throw error;
  }
}

function PrivateHeader() {
  return (
    <header className="site-header op-private-header">
      <div className="bar">
        <Brand />
        <div className="bar-actions">
          {sandbox() && (
            <span className="op-status-chip private-mode">Local sandbox</span>
          )}
          <Link className="site-button quiet" href={settingsPath()}>
            <Settings size={15} /> Settings
          </Link>
          <form action={signOut}>
            <button className="op-sign-out">
              <LogOut size={15} /> Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

export function PrivatePage({
  children,
  back = { href: "/app/dashboard", label: "Back to dashboard" },
}: {
  children: ReactNode;
  back?: { href: string; label: string } | null;
}) {
  return (
    <div className="op-site op-private-page">
      <PrivateHeader />
      <main id="main" className="op-wrap op-interior">
        {back && (
          <Link href={back.href} className="op-text-link op-back-link">
            <ArrowLeft size={16} aria-hidden="true" /> {back.label}
          </Link>
        )}
        {children}
      </main>
    </div>
  );
}
