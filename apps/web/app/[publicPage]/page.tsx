import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  Cable,
  Mail,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { PageHeading } from "../page-frame";
import { PublicPage } from "../site-chrome";

const agents = [
  [
    "Customer Support",
    "Answer common policy questions and flag conversations that need a teammate.",
  ],
  ["Sales", "Guide product discovery using approved catalog information."],
  ["Marketing", "Draft campaigns for review using consented audiences."],
  [
    "Analytics",
    "Summarize workspace trends with time ranges and supporting data.",
  ],
  ["Inventory", "Answer stock questions using verified inventory records."],
  ["Order Management", "Prepare order details for customer confirmation."],
  ["Finance", "Summarize recorded payment information for authorized staff."],
  ["Appointment", "Help customers find available appointment slots."],
  ["Voice", "Handle routine call enquiries with human escalation."],
  [
    "Custom",
    "Configure an agent around your own business knowledge and permissions.",
  ],
] as const;

const solutions = [
  ["Retail", "Answer store-hours and product-availability questions."],
  ["Restaurants", "Share current menu and location information."],
  ["E-commerce", "Handle common delivery and order questions."],
  ["Education", "Route admissions and scheduling enquiries."],
  [
    "Healthcare administration",
    "Help with opening hours and appointment routing.",
  ],
  ["Real estate", "Share approved listing details and route viewing requests."],
  ["Hotels", "Answer questions about check-in, amenities and policies."],
  ["Salons", "Help customers find services and appointment availability."],
  [
    "Professional services",
    "Collect intake details and direct enquiries to the right team.",
  ],
  [
    "Local businesses",
    "Centralize everyday enquiries and hand them off to staff.",
  ],
] as const;

const integrations = [
  {
    title: "Customer channels",
    Icon: Cable,
    items: [
      "WhatsApp Business",
      "Instagram",
      "Facebook Messenger",
      "Website chat",
      "Gmail",
      "Telegram",
    ],
  },
  {
    title: "Commerce and payments",
    Icon: Store,
    items: ["Razorpay", "Shopify", "WooCommerce"],
  },
  {
    title: "Business tools",
    Icon: BookOpen,
    items: ["Google Sheets", "Google Calendar", "Custom APIs"],
  },
] as const;

function Directory({
  items,
  icon: Icon,
}: {
  items: ReadonlyArray<readonly [string, string]>;
  icon: typeof Bot;
}) {
  return (
    <div className="op-directory">
      {items.map(([title, description]) => (
        <article key={title}>
          <Icon size={19} aria-hidden="true" />
          <div>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

function Features() {
  return (
    <>
      <section className="op-public-section op-available">
        <div>
          <h2>Build your website agent</h2>
          <p>
            Bring in your website and documents, review what customers can see,
            and test your agent before publishing.
          </p>
          <Link className="site-button primary" href="/login">
            Open your workspace <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="op-status-list">
          <div>
            <Users size={21} />
            <div>
              <h3>Workspace and team</h3>
              <p>
                Create workspaces, invite teammates and manage member access.
              </p>
            </div>
          </div>
          <div>
            <ShieldCheck size={21} />
            <div>
              <h3>Workspace activity</h3>
              <p>Owners can review changes to the workspace and its members.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="op-public-section" id="ai-agents">
        <h2>Planned AI agents</h2>
        <p>
          Explore examples of the jobs an agent could handle within its assigned
          permissions.
        </p>
        <Directory items={agents} icon={Bot} />
        <Link href="/#chat-demo" className="op-text-link">
          Try the scripted assistant <ArrowUpRight size={16} />
        </Link>
      </section>
    </>
  );
}

function Solutions() {
  return (
    <section className="op-public-section">
      <h2>Where Operix AI could help</h2>
      <Directory items={solutions} icon={Store} />
      <Link className="op-text-link" href="/#product-demo">
        Explore the sample workspace <ArrowUpRight size={16} />
      </Link>
    </section>
  );
}

function Integrations() {
  return (
    <div className="op-public-section op-integration-directory">
      {integrations.map(({ title, items, Icon }) => (
        <section className="op-integration-group" key={title}>
          <div>
            <Icon size={21} aria-hidden="true" />
            <h2>{title}</h2>
          </div>
          <ul>
            {items.map((item) => (
              <li key={item}>
                <span>{item}</span>
                <span className="op-status-chip">
                  {item === "Website chat"
                    ? "Website widget"
                    : item === "Razorpay"
                      ? "Workspace subscriptions"
                      : "Planned"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function About() {
  return (
    <section className="op-public-section op-about-grid">
      <div>
        <h2>Make room for the work only your team can do.</h2>
        <p>
          We started with the fundamentals. Businesses can set up workspaces,
          invite their teams and manage access from one place.
        </p>
        <Link className="op-text-link" href="/features">
          See what’s available <ArrowUpRight size={16} />
        </Link>
      </div>
      <div className="op-soft-panel">
        <h2>Customer channels</h2>
        <p>
          Connect a website widget today. Additional messaging channels and
          commerce integrations are on the roadmap.
        </p>
        <Link className="op-text-link" href="/solutions">
          Explore the use cases <ArrowUpRight size={16} />
        </Link>
      </div>
    </section>
  );
}

function Contact() {
  const email = process.env.PUBLIC_SUPPORT_EMAIL?.trim();
  return (
    <div className="op-public-section op-contact-grid">
      <section className="op-soft-panel">
        <Mail size={24} aria-hidden="true" />
        <h2>Email support</h2>
        {email && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ? (
          <p>
            Email <a href={`mailto:${email}`}>{email}</a>.
          </p>
        ) : (
          <p>Support contact details are currently unavailable.</p>
        )}
      </section>
      <section className="op-soft-panel">
        <BookOpen size={24} aria-hidden="true" />
        <h2>Workspace help</h2>
        <p>
          Find guides for creating workspaces, joining a team and managing
          access.
        </p>
        <Link className="op-text-link" href="/docs">
          Open documentation <ArrowUpRight size={16} />
        </Link>
      </section>
    </div>
  );
}

function Docs() {
  return (
    <div className="op-public-section op-docs">
      <nav aria-label="On this page">
        <strong>On this page</strong>
        <a href="#first-agent">Publish your first agent</a>
        <a href="#create-or-join">Create or join a workspace</a>
        <a href="#team-access">Team access</a>
      </nav>
      <div>
        <section id="first-agent">
          <h2>Publish your first agent</h2>
          <ol>
            <li>
              Choose a plan on the <Link href="/pricing">pricing page</Link>.
              Sign in to complete checkout.
            </li>
            <li>
              From your dashboard, open Agent Studio. Add your website, upload a
              document or enter an FAQ in Business knowledge. Review the sources
              you want customers to see.
            </li>
            <li>
              Create your agent, save its instructions and test typical customer
              questions in the Playground.
            </li>
            <li>
              Publish a version, choose Install website widget, and copy the
              installation code onto your approved website.
            </li>
          </ol>
        </section>
        <section id="create-or-join">
          <h2>Create or join a workspace</h2>
          <ol>
            <li>
              <Link href="/login">Sign in</Link> to open workspace settings.
            </li>
            <li>Create a workspace with your business name.</li>
            <li>
              To join an existing team, use the invitation code from its owner.
            </li>
          </ol>
        </section>
        <section id="team-access">
          <h2>Team access</h2>
          <p>
            Workspace owners can invite teammates, manage member access and
            review recent activity. The API checks identity and permissions on
            every protected request.
          </p>
          <Link className="op-text-link" href="/#security">
            Explore workspace security <ArrowUpRight size={16} />
          </Link>
        </section>
      </div>
    </div>
  );
}

const pages = {
  features: {
    title: "Features",
    label: "Platform",
    lead: "Explore the workspace your team can use today and the AI workflows planned for future releases.",
    Content: Features,
  },
  solutions: {
    title: "Solutions",
    label: "Use cases",
    lead: "See how planned Operix AI workflows could fit the questions your customers already ask.",
    Content: Solutions,
  },
  integrations: {
    title: "Integrations",
    label: "Platform",
    lead: "See which connections are available today and which providers are on the roadmap.",
    Content: Integrations,
  },
  about: {
    title: "About Operix AI",
    label: "Company",
    lead: "Operix AI is building a business workspace for teams that want to manage customer operations in one place.",
    Content: About,
  },
  contact: {
    title: "Contact",
    label: "Support",
    lead: "Get help with your Operix AI workspace.",
    Content: Contact,
  },
  docs: {
    title: "Documentation",
    label: "Resources",
    lead: "Set up a workspace, find your team and understand who can do what.",
    Content: Docs,
  },
} as const;

type PageProps = { params: Promise<{ publicPage: string }> };

function lookup(slug: string) {
  return Object.hasOwn(pages, slug)
    ? pages[slug as keyof typeof pages]
    : undefined;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const page = lookup((await params).publicPage);
  return page ? { title: page.title, description: page.lead } : {};
}

export default async function InformationPage({ params }: PageProps) {
  const page = lookup((await params).publicPage);
  if (!page) notFound();
  return (
    <PublicPage>
      <main id="main" className="op-wrap op-interior">
        <PageHeading
          label={page.label}
          title={page.title}
          description={page.lead}
        />
        <page.Content />
      </main>
    </PublicPage>
  );
}
