import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  CalendarDays,
  Cable,
  Check,
  Cloud,
  Globe,
  Inbox,
  KeyRound,
  ListChecks,
  MessageCircle,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  WalletCards,
  Workflow,
} from "lucide-react";

export function SectionTitle({
  label,
  title,
  id,
  children,
}: {
  label: string;
  title: string;
  id: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="op-section-heading">
      <p className="op-kicker">
        <span />
        {label}
      </p>
      <h2 id={id}>{title}</h2>
      {children && <p className="op-section-copy">{children}</p>}
    </div>
  );
}

const integrations = [
  { name: "WhatsApp Business", Icon: MessageCircle },
  { name: "Website chat", Icon: Globe },
  { name: "Razorpay", Icon: WalletCards },
  { name: "Shopify", Icon: ShoppingBag },
  { name: "Google Workspace", Icon: Cloud },
];

export function Integrations() {
  return (
    <section
      className="op-wrap op-integrations"
      aria-labelledby="op-integrations-title"
    >
      <div className="op-integration-heading">
        <h2 id="op-integrations-title">Planned integrations</h2>
        <Link href="/integrations" className="op-text-link">
          View integration status <ArrowUpRight size={15} />
        </Link>
      </div>
      <ul className="op-integration-list">
        {integrations.map(({ name, Icon }) => (
          <li key={name}>
            <Icon size={20} aria-hidden="true" />
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

const features = [
  {
    id: "agents",
    title: "AI agents",
    summary:
      "Give each agent the knowledge and permissions to do a specific job.",
    Icon: Bot,
    example:
      "A support agent can read approved store policies and draft a reply within its assigned permissions.",
  },
  {
    id: "inbox",
    title: "Conversations",
    summary:
      "Give your team a shared place to see and take over customer enquiries.",
    Icon: Inbox,
    example:
      "A staff member takes over an exchange request and the agent pauses automated replies for that conversation.",
  },
  {
    id: "orders",
    title: "Orders",
    summary: "Move from an enquiry to a confirmed order with verified details.",
    Icon: PackageCheck,
    example:
      "The business checks the size, price and stock, then asks the customer to confirm before reserving the item.",
  },
  {
    id: "analytics",
    title: "Analytics",
    summary:
      "See how conversations lead to orders and where your team spends time.",
    Icon: BarChart3,
    example:
      "Compare resolved enquiries and confirmed orders over a selected period. Paid revenue comes from verified captures.",
  },
  {
    id: "automation",
    title: "Automation",
    summary:
      "Define what can happen automatically and where someone needs to approve it.",
    Icon: Workflow,
    example:
      "A requested price change is sent to an owner for review. The workflow waits for approval before it can continue.",
  },
];

function FeatureExample({ id }: { id: string }) {
  switch (id) {
    case "agents":
      return (
        <div className="op-feature-art op-agent-art" aria-hidden="true">
          <span>
            <Bot size={18} /> Store assistant
          </span>
          <div>
            <i />
            <b>Catalogue</b>
            <b>Store policies</b>
            <b>Handoff</b>
          </div>
        </div>
      );
    case "inbox":
      return (
        <div className="op-feature-art op-inbox-art" aria-hidden="true">
          <span>Can I exchange this item?</span>
          <span>
            Assigned to store team <Check size={14} />
          </span>
        </div>
      );
    case "orders":
      return (
        <div className="op-feature-art op-order-art" aria-hidden="true">
          <span>
            <PackageCheck size={17} /> Order #1048
          </span>
          <b>Awaiting payment</b>
        </div>
      );
    case "analytics":
      return (
        <div className="op-feature-art op-analytics-art" aria-hidden="true">
          <span>Enquiries → orders</span>
          <div>
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      );
    default:
      return (
        <div className="op-feature-art op-flow-art" aria-hidden="true">
          <span>Request</span>
          <i />
          <span>Owner review</span>
          <i />
          <span>Approved</span>
        </div>
      );
  }
}

export function Platform() {
  return (
    <section
      id="platform"
      className="op-section op-tinted"
      aria-labelledby="op-platform-title"
    >
      <div className="op-wrap">
        <SectionTitle
          label="Platform"
          title="One workspace for the work that follows a conversation."
          id="op-platform-title"
        >
          Explore planned workflows through sample scenarios.
        </SectionTitle>
        <div className="op-bento">
          {features.map(({ id, title, summary, Icon, example }) => (
            <article className={`op-feature op-feature-${id}`} key={id}>
              <Icon className="op-feature-icon" size={22} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{summary}</p>
              <FeatureExample id={id} />
              <details>
                <summary>
                  <span>View {title.toLowerCase()} example</span>
                  <Plus size={16} />
                </summary>
                <p>{example}</p>
              </details>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const steps = [
  {
    title: "Set up your workspace",
    note: "Add your business profile and public website address.",
    Icon: Store,
  },
  {
    title: "Connect your knowledge",
    note: "Scan your site, upload documents, and approve the information your agent may share.",
    Icon: Cable,
  },
  {
    title: "Create and publish your agent",
    note: "Test business questions in Agent Studio, then publish and install the website widget.",
    Icon: ListChecks,
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="op-section op-wrap op-how"
      aria-labelledby="op-how-title"
    >
      <SectionTitle
        label="How it works"
        title="Start with what your team knows."
        id="op-how-title"
      >
        Build a website assistant from your own approved business information.
      </SectionTitle>
      <ol className="op-steps">
        {steps.map(({ title, note, Icon }) => (
          <li key={title}>
            <span>
              <Icon size={20} aria-hidden="true" />
            </span>
            <div>
              <h3>{title}</h3>
              <p>{note}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const industries = [
  {
    title: "Retail",
    note: "Check availability, answer product questions and hand off complex exchanges.",
    Icon: Store,
  },
  {
    title: "E-commerce",
    note: "Help with delivery questions and guide customers through order follow-up.",
    Icon: ShoppingBag,
  },
  {
    title: "Service businesses",
    note: "Handle repeat enquiries about hours, available slots and what to bring.",
    Icon: CalendarDays,
  },
];

export function Industries() {
  return (
    <section
      id="industries"
      className="op-section op-wrap"
      aria-labelledby="op-industries-title"
    >
      <SectionTitle
        label="Use cases"
        title="Built around the questions your customers ask."
        id="op-industries-title"
      />
      <div className="op-industries">
        {industries.map(({ title, note, Icon }) => (
          <article key={title}>
            <Icon size={26} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{note}</p>
          </article>
        ))}
      </div>
      <Link href="/solutions" className="op-text-link">
        Explore industry solutions <ArrowUpRight size={16} />
      </Link>
    </section>
  );
}

export function Security() {
  return (
    <section
      id="security"
      className="op-section op-security"
      aria-labelledby="op-security-title"
    >
      <div className="op-wrap op-security-inner">
        <SectionTitle
          label="Security and privacy"
          title="Your workspace stays yours."
          id="op-security-title"
        >
          Operix AI checks identity and workspace permissions before returning
          private data.
        </SectionTitle>
        <div className="op-security-items">
          <div>
            <ShieldCheck size={22} />
            <h3>Workspace isolation</h3>
            <p>Database access is scoped to the authorized workspace.</p>
          </div>
          <div>
            <KeyRound size={22} />
            <h3>Role-based permissions</h3>
            <p>Verified members receive the access assigned to their role.</p>
          </div>
          <div>
            <ListChecks size={22} />
            <h3>Activity history</h3>
            <p>
              Workspace owners can review recorded changes to the team and
              workspace.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

const faq = [
  {
    question: "What can I use today?",
    reply: (
      <>
        Build an agent with your business information, test its answers and
        publish it on your website.{" "}
        <Link href="/docs">Read the workspace guide</Link>.
      </>
    ),
  },
  {
    question: "Does the demo access my business data?",
    reply: (
      <>
        The dashboard and sample chat use fictional data. The chat runs in your
        browser and sends no messages to a provider.
      </>
    ),
  },
  {
    question: "Can I buy a subscription now?",
    reply: (
      <>
        Choose a billing period on the <Link href="/pricing">pricing page</Link>{" "}
        and select an available plan to continue to checkout.
      </>
    ),
  },
  {
    question: "Can my team take over from an agent?",
    reply: (
      <>
        Visitors can request a follow-up through the website widget. Try a
        sample handoff in the <a href="#chat-demo">scripted chat</a>.
      </>
    ),
  },
];

export function Questions() {
  return (
    <section
      id="faq"
      className="op-section op-wrap op-faq"
      aria-labelledby="op-faq-title"
    >
      <SectionTitle label="FAQ" title="Common questions." id="op-faq-title" />
      <div className="op-faq-list">
        {faq.map(({ question, reply }) => (
          <details name="op-questions" key={question}>
            <summary>
              {question}
              <Plus size={18} />
            </summary>
            <p>{reply}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function FinalCall() {
  return (
    <section className="op-final" aria-labelledby="op-final-title">
      <div className="op-wrap op-final-inner">
        <h2 id="op-final-title">
          Make room for the work only your team can do.
        </h2>
        <div className="op-actions">
          <Link href="/register" className="site-button primary">
            Get started <ArrowRight size={17} />
          </Link>
          <Link href="/contact" className="site-button quiet">
            Contact us
          </Link>
        </div>
      </div>
    </section>
  );
}
