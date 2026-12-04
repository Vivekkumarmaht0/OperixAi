import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CircleHelp,
  CreditCard,
  Globe2,
  Plug,
  Radio,
  ShieldCheck,
} from "lucide-react";
import type {
  IntegrationOverview,
  Workspace,
} from "../../../../../packages/contracts/client";
import "./integrations.css";

const providers = [
  {
    code: "whatsapp",
    name: "WhatsApp Business",
    initials: "WA",
    category: "Messaging",
    description:
      "Customer messages through the official WhatsApp Business Platform.",
    requirement:
      "Meta business verification, approved phone number and webhook setup.",
  },
  {
    code: "instagram",
    name: "Instagram",
    initials: "IG",
    category: "Messaging",
    description: "Instagram direct messages in the Unified Inbox.",
    requirement: "Meta app review and an authorized professional account.",
  },
  {
    code: "facebook",
    name: "Facebook Messenger",
    initials: "FB",
    category: "Messaging",
    description: "Messenger conversations in the Unified Inbox.",
    requirement: "Meta app review and a connected Facebook Page.",
  },
  {
    code: "shopify",
    name: "Shopify",
    initials: "SH",
    category: "Commerce",
    description: "Keep catalog and order data in sync with a Shopify store.",
    requirement: "A scoped Shopify app and verified store authorization.",
  },
  {
    code: "woocommerce",
    name: "WooCommerce",
    initials: "WC",
    category: "Commerce",
    description: "Bring product and order information from WooCommerce.",
    requirement: "Store authorization and verified webhook delivery.",
  },
  {
    code: "razorpay_merchant",
    name: "Razorpay merchant payments",
    initials: "RP",
    category: "Commerce",
    description: "Merchant checkout and payment status for customer orders.",
    requirement: "A separate merchant account and verified payment webhooks.",
  },
  {
    code: "google_sheets",
    name: "Google Sheets",
    initials: "GS",
    category: "Productivity",
    description: "Controlled import and export with a selected spreadsheet.",
    requirement: "Google OAuth consent and limited spreadsheet scopes.",
  },
  {
    code: "google_calendar",
    name: "Google Calendar",
    initials: "GC",
    category: "Productivity",
    description: "Calendar availability and booking updates.",
    requirement: "Google OAuth consent and calendar access.",
  },
  {
    code: "email",
    name: "Email providers",
    initials: "EM",
    category: "Productivity",
    description: "Customer email conversations in one inbox.",
    requirement: "An authorized mailbox and provider webhook or sync adapter.",
  },
  {
    code: "custom_api",
    name: "Custom API",
    initials: "API",
    category: "Developer",
    description: "Connect a business system through a scoped API integration.",
    requirement: "Scoped credentials, field mapping and audited actions.",
  },
  {
    code: "webhooks",
    name: "Webhooks",
    initials: "WH",
    category: "Developer",
    description: "Configure signed inbound and outbound event delivery.",
    requirement: "Signing secrets, retries and delivery history.",
  },
] as const;

function activity(value?: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "No activity recorded";
}

export function IntegrationHub({
  workspace,
  overview,
}: {
  workspace: Workspace;
  overview: IntegrationOverview;
}) {
  const states = new Map(overview.connections.map((item) => [item.code, item]));
  const website = states.get("website_content")!;
  const billing = states.get("razorpay_billing")!;
  const workspaceQuery = `?workspace=${encodeURIComponent(workspace.id)}`;
  return (
    <div className="ih-page">
      <nav className="ih-breadcrumb" aria-label="Breadcrumb">
        <Link href={`/app/dashboard${workspaceQuery}`}>Workspace</Link>
        <span>/</span>
        <span>Integrations</span>
      </nav>
      <header className="ih-hero">
        <div>
          <p className="ih-eyebrow">
            <Plug size={14} /> OPERIX / CONNECTIONS
          </p>
          <h1>Integrations</h1>
          <p>
            Connect your business tools to one workspace. Connection states
            below reflect what Operix can verify today.
          </p>
        </div>
      </header>
      <div className="ih-layout">
        <aside className="ih-side">
          <strong>{workspace.name}</strong>
          <span>Workspace connections</span>
          <nav aria-label="Integration sections">
            <a href="#available">Available tools</a>
            <a href="#catalog">Provider catalog</a>
            <a href="#health">Connection health</a>
          </nav>
          <div className="ih-side-note">
            <ShieldCheck size={17} />
            <p>
              Credentials and provider approvals stay outside the browser.
              Operix never labels an unverified account connected.
            </p>
          </div>
        </aside>
        <div className="ih-main">
          <section id="available" aria-labelledby="ih-available-title">
            <div className="ih-section-head">
              <div>
                <p className="ih-eyebrow">AVAILABLE NOW</p>
                <h2 id="ih-available-title">Built into this workspace</h2>
              </div>
              <span>
                {billing.state === "not_available" ? "01" : "02"} capabilities
              </span>
            </div>
            <div className="ih-feature-grid">
              <article className="ih-feature">
                <div className="ih-feature-top">
                  <span className="ih-icon">
                    <Globe2 size={22} />
                  </span>
                  <span className="ih-badge">
                    {overview.workspace_eligible ? "Available" : "Plan needed"}
                  </span>
                </div>
                <h3>Website content import</h3>
                <p>
                  Scan a public HTTPS website for business knowledge. This does
                  not install a website chat widget.
                </p>
                <div className="ih-feature-foot">
                  <span>
                    <BookOpen size={14} /> {website.item_count ?? 0} imported{" "}
                    {website.item_count === 1 ? "page" : "pages"}
                  </span>
                  <Link
                    href={
                      overview.workspace_eligible
                        ? `/app/agents${workspaceQuery}&step=knowledge`
                        : `/app/billing${workspaceQuery}`
                    }
                  >
                    {overview.workspace_eligible
                      ? "Scan website"
                      : "View subscription"}{" "}
                    <ArrowUpRight size={16} />
                  </Link>
                </div>
              </article>
              <article className="ih-feature">
                <div className="ih-feature-top">
                  <span className="ih-icon">
                    <CreditCard size={22} />
                  </span>
                  <span
                    className={`ih-badge ${billing.state === "not_available" ? "muted" : ""}`}
                  >
                    {billing.state === "test_configured"
                      ? "Test mode"
                      : billing.state === "sandbox"
                        ? "Local sandbox"
                        : "Unavailable"}
                  </span>
                </div>
                <h3>Razorpay subscriptions</h3>
                <p>
                  Operix workspace billing only. Customer order payments require
                  a separate merchant integration.
                </p>
                <div className="ih-feature-foot">
                  <span>
                    <Radio size={14} /> {billing.detail}
                  </span>
                  <Link href={`/app/billing${workspaceQuery}`}>
                    Open billing <ArrowUpRight size={16} />
                  </Link>
                </div>
              </article>
            </div>
          </section>
          <section id="catalog" aria-labelledby="ih-catalog-title">
            <div className="ih-section-head">
              <div>
                <p className="ih-eyebrow">PROVIDER CATALOG</p>
                <h2 id="ih-catalog-title">Connections on the roadmap</h2>
              </div>
              <span>Setup unavailable</span>
            </div>
            <p className="ih-section-intro">
              These providers cannot be connected from Operix yet. Each card
              lists the setup needed before an authenticated connection can be
              enabled.
            </p>
            {Array.from(new Set(providers.map((item) => item.category))).map(
              (category) => (
                <details className="ih-provider-group" key={category}>
                  <summary>{category}</summary>
                  <div className="ih-catalog">
                    {providers
                      .filter((item) => item.category === category)
                      .map((provider) => (
                        <article key={provider.code} className="ih-provider">
                          <div className="ih-provider-icon" aria-hidden="true">
                            {provider.initials}
                          </div>
                          <div>
                            <div className="ih-provider-title">
                              <h3>{provider.name}</h3>
                              <span>{provider.category}</span>
                            </div>
                            <p>{provider.description}</p>
                            <small>{provider.requirement}</small>
                          </div>
                          <span className="ih-unavailable">Not available</span>
                        </article>
                      ))}
                  </div>
                </details>
              ),
            )}
          </section>
          <section
            id="health"
            aria-labelledby="ih-health-title"
            className="ih-health"
          >
            <div className="ih-section-head">
              <div>
                <p className="ih-eyebrow">WORKSPACE ACTIVITY</p>
                <h2 id="ih-health-title">Connection health</h2>
              </div>
              <CircleHelp size={19} />
            </div>
            <div className="ih-health-rows">
              <div>
                <span>
                  <Globe2 size={17} /> Website imports
                </span>
                <strong>{activity(website.last_activity_at)}</strong>
                <small>Last local import</small>
              </div>
              <div>
                <span>
                  <CreditCard size={17} /> Subscription billing
                </span>
                <strong>{activity(billing.last_activity_at)}</strong>
                <small>Last verified billing event</small>
              </div>
              <div>
                <span>
                  <Check size={17} /> External provider probes
                </span>
                <strong>Not configured</strong>
                <small>Health checks begin with a verified connection</small>
              </div>
            </div>
            <p>
              This activity view does not test provider uptime. It reports saved
              workspace events only.
            </p>
          </section>
          <div className="ih-help">
            <div>
              <h2>Need a provider connection?</h2>
              <p>
                Provider adapters require official account authorization and
                webhook verification before messages or payments can flow.
              </p>
            </div>
            <Link href="/contact">
              Contact Operix <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
