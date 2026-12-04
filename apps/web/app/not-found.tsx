import Link from "next/link";
import { PageHeading } from "./page-frame";
import { PublicPage } from "./site-chrome";

export default function NotFoundPage() {
  return (
    <PublicPage>
      <main id="main" className="op-wrap op-interior">
        <PageHeading
          label="404"
          title="Page not found"
          description="Check the address or return to Operix AI."
        />
        <div className="op-public-section">
          <Link className="site-button primary" href="/">
            Back to home
          </Link>
        </div>
      </main>
    </PublicPage>
  );
}
