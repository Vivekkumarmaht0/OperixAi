import Link from "next/link";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Brand } from "./brand";

import { NavigationDrawer } from "./navigation-drawer";
import { ScrollHeader } from "./scroll-header";
import { SupportChat } from "./support-chat";

const siteLinks = [
  ["/solutions", "Solutions"],
  ["/integrations", "Integrations"],
  ["/pricing", "Pricing"],
] as const;

const productLinks = [
  ["/features", "Features"],
  ["/features#ai-agents", "AI Agents"],
] as const;

const resourceLinks = [
  ["/docs", "Documentation"],
  ["/contact", "Contact"],
] as const;

function SiteLinks({
  links,
}: {
  links: ReadonlyArray<readonly [string, string]>;
}) {
  return links.map(([href, label]) => (
    <Link key={href} href={href}>
      {label}
    </Link>
  ));
}

export async function SiteHeader() {
  const authenticated = (await headers()).get("x-operix-authenticated") === "1";
  return (
    <ScrollHeader>
      <div className="bar">
        <Brand />
        <nav className="desktop-nav" aria-label="Product">
          <details data-option-menu>
            <summary>Product</summary>
            <div className="site-dropdown">
              <SiteLinks links={productLinks} />
            </div>
          </details>
          <SiteLinks links={siteLinks} />
          <details data-option-menu>
            <summary>Resources</summary>
            <div className="site-dropdown">
              <SiteLinks links={resourceLinks} />
            </div>
          </details>
        </nav>
        <div className="bar-actions">
          {authenticated ? (
            <Link className="site-button primary" href="/app">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link className="sign-in-link" href="/login">
                Sign in
              </Link>
              <Link
                className="site-button primary desktop-cta"
                href="/register"
              >
                Get started
              </Link>
            </>
          )}
          <NavigationDrawer
            iconOnly
            className="mobile-nav"
            title="Explore Operix AI"
            breakpoint={1024}
          >
            <nav aria-label="Product">
              <SiteLinks links={productLinks} />
              <SiteLinks links={siteLinks} />
              <SiteLinks links={resourceLinks} />
              {!authenticated && <Link href="/login">Sign in</Link>}
              <Link href={authenticated ? "/app" : "/register"}>
                {authenticated ? "Open dashboard" : "Get started"}
              </Link>
            </nav>
          </NavigationDrawer>
        </div>
      </div>
    </ScrollHeader>
  );
}

const footer = [
  {
    label: "Product",
    links: [
      ["/features", "Features"],
      ["/#product-demo", "Product demo"],
      ["/pricing", "Pricing"],
      ["/integrations", "Integrations"],
    ],
  },
  {
    label: "Resources",
    links: [
      ["/docs", "Documentation"],
      ["/solutions", "Industry solutions"],
      ["/#security", "Security and privacy"],
      ["/#faq", "FAQ"],
    ],
  },
  {
    label: "Company",
    links: [
      ["/about", "About"],
      ["/contact", "Contact"],
      ["/login", "Sign in"],
      ["/register", "Register"],
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="op-footer">
      <div className="op-wrap">
        <div className="op-footer-grid">
          <div>
            <Brand />
            <p>AI business operating system</p>
          </div>
          {footer.map(({ label, links }) => (
            <div key={label}>
              <h2>{label}</h2>
              {links.map(([href, text]) => (
                <Link key={href} href={href}>
                  {text}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <p className="op-copyright">© Operix AI</p>
      </div>
    </footer>
  );
}

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div className="op-site op-public-page">
      <SiteHeader />
      {children}
      <SiteFooter />
      <SupportChat />
    </div>
  );
}
