export default function Loading() {
  return (
    <div className="op-site">
      <main id="main" className="op-wrap op-interior">
        <p role="status" className="op-kicker">
          <span />
          Loading…
        </p>
        <div className="op-loading-lines" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </main>
    </div>
  );
}
