import type { ReactNode } from "react";

export function PageHeading({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="op-page-heading">
      <div>
        <p className="op-kicker">
          <span />
          {label}
        </p>
        <h1>{title}</h1>
        {description && <p className="op-section-copy">{description}</p>}
      </div>
      {children}
    </div>
  );
}
