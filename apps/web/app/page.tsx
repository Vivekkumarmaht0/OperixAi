import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Play } from "lucide-react";
import { Suspense } from "react";
import { ChatDemo } from "./landing/chat-demo";
import { DashboardDemo } from "./landing/dashboard-demo";
import { LandingPlans } from "./landing/pricing-demo";
import {
  FinalCall,
  HowItWorks,
  Industries,
  Integrations,
  Platform,
  Questions,
  SectionTitle,
  Security,
} from "./landing/sections";
import { getPublicPlans } from "./public-plans";
import { settingsPath } from "./routes";
import { PublicPage } from "./site-chrome";
import "./landing/landing.css";

const title = "Operix AI · AI for business operations";
const description =
  "Explore how Operix AI brings AI agents, customer conversations and everyday operations together in one business workspace.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { type: "website", siteName: "Operix AI", title, description },
  ...(process.env.WEB_ORIGIN?.startsWith("https://")
    ? { alternates: { canonical: new URL("/", process.env.WEB_ORIGIN) } }
    : {}),
};

async function PublicPricing() {
  return <LandingPlans plans={await getPublicPlans()} />;
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const { workspace } = await searchParams;
  if (
    typeof workspace === "string" &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(workspace)
  ) {
    redirect(settingsPath(workspace));
  }

  return (
    <PublicPage>
      <main id="main">
        <section className="op-hero" aria-labelledby="op-home-title">
          <div className="op-wrap">
            <div className="op-hero-intro">
              <div>
                <p className="op-kicker">
                  <span />
                  AI business operating system
                </p>
                <h1
                  id="op-home-title"
                  aria-label="Your business, ready to answer."
                >
                  <span className="op-hero-lead">Your business,</span>{" "}
                  <span className="op-hero-phrases" aria-hidden="true">
                    <span>ready to answer.</span>
                    <span>here to guide.</span>
                    <span>built to connect.</span>
                    <span>ready to grow.</span>
                  </span>
                </h1>
              </div>
              <div className="op-hero-copy">
                <p>
                  Turn your website, documents and FAQs into an AI agent that
                  answers customer questions and captures follow-up requests.
                </p>
                <div className="op-actions">
                  <Link className="site-button primary" href="/pricing">
                    Explore plans <ArrowRight size={17} />
                  </Link>
                  <a className="site-button quiet" href="#product-demo">
                    <Play size={15} /> Try the demo
                  </a>
                </div>
              </div>
            </div>
            <DashboardDemo />
          </div>
        </section>
        <Integrations />
        <Platform />
        <HowItWorks />
        <section
          id="chat-demo"
          className="op-section op-sample"
          aria-labelledby="op-chat-title"
        >
          <div className="op-wrap op-sample-inner">
            <div>
              <SectionTitle
                label="Try the assistant"
                title="See how an agent could answer your customers."
                id="op-chat-title"
              >
                Watch a sample conversation, or ask about stock, returns or
                speaking to a person.
              </SectionTitle>
              <p className="op-sample-note">
                This scripted preview uses a fictional store.
              </p>
            </div>
            <ChatDemo />
          </div>
        </section>
        <Industries />
        <Security />
        <section
          id="plans"
          className="op-section op-wrap op-pricing"
          aria-labelledby="op-pricing-title"
        >
          <SectionTitle
            label="Pricing"
            title="Find the right billing period."
            id="op-pricing-title"
          >
            Compare published plans and the limits included in each period.
          </SectionTitle>
          <Suspense
            fallback={
              <p className="op-plan-panel" role="status">
                Loading plans…
              </p>
            }
          >
            <PublicPricing />
          </Suspense>
        </section>
        <Questions />
        <FinalCall />
      </main>
    </PublicPage>
  );
}
