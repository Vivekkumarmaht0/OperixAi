"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="op-site">
      <main id="main" className="op-wrap op-interior">
        <div className="op-page-heading">
          <h1>Page unavailable</h1>
        </div>
        <div className="op-soft-panel op-access-panel">
          <p role="alert">The service could not load this page. Try again.</p>
          <button className="quiet" type="button" onClick={reset}>
            Try again
          </button>
        </div>
      </main>
    </div>
  );
}
