import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Operix AI home">
      <svg
        className="brand-mark"
        viewBox="0 0 22 22"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M0 0h22v10.56H10.56V22H0V0Z" />
      </svg>
      Operix<span>AI</span>
    </Link>
  );
}
