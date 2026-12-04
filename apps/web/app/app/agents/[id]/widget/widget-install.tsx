"use client";

import { useState } from "react";
import Link from "next/link";
import type { Deployment } from "../../../../../../../packages/contracts/client";

export function WidgetInstall({
  workspace,
  agent,
  published,
  canDeploy,
  website,
  initial,
  origin,
}: {
  workspace: string;
  agent: string;
  published: boolean;
  canDeploy: boolean;
  website: string | null;
  initial: Deployment | null;
  origin: string;
}) {
  const [deployment, setDeployment] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const snippet = deployment
    ? `<script src="${origin}/widget.js" data-agent-id="${deployment.public_id}" async></script>`
    : "";

  async function enable() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/widget-deployment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace, agent }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not prepare the widget.");
      setDeployment(result as Deployment);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not prepare the widget.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="op-widget-steps">
      <section className="op-soft-panel">
        <h2>1. Agent and website</h2>
        <p>Agent: {published ? "Published" : "Publish a version first"}</p>
        <p>Website: {website ?? "Add a website to your business profile"}</p>
        {!website && (
          <Link href={`/app/business?workspace=${workspace}`}>
            Edit business profile
          </Link>
        )}
        <button
          type="button"
          className="site-button primary"
          disabled={busy || !canDeploy || !published || !website}
          onClick={enable}
        >
          {busy
            ? "Preparing…"
            : deployment
              ? "Refresh website settings"
              : "Enable website widget"}
        </button>
        {!canDeploy && (
          <p>Ask the workspace owner to enable or refresh the widget.</p>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="op-soft-panel">
        <h2>2. Add the script</h2>
        {deployment ? (
          <>
            <p>
              Allowed website origin:{" "}
              <strong>{deployment.allowed_origin}</strong>
            </p>
            <pre>
              <code>{snippet}</code>
            </pre>
            <button
              type="button"
              className="site-button quiet"
              onClick={() => void navigator.clipboard.writeText(snippet)}
            >
              Copy installation code
            </button>
            <p>
              Paste this before the closing body tag. Conversations and
              consented leads will appear in Operix AI.
            </p>
            {origin.startsWith("http://localhost") && (
              <p role="status">
                This local address is for development. Install from your
                deployed Operix AI domain when it is available.
              </p>
            )}
          </>
        ) : (
          <p>Enable the widget to generate its public installation code.</p>
        )}
      </section>
    </div>
  );
}
