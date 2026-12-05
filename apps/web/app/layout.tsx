import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { OptionMenuDismissal } from "./option-menu-dismissal";
import { TextFieldFocus } from "./text-field-focus";
import "./globals.css";
import "./brand.css";

const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: {
    default: "Operix AI · AI for business operations",
    template: "%s · Operix AI",
  },
  description:
    "Operix AI brings business workspaces, customer operations and AI agents together.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <a href="#main" className="skip">
          Skip to content
        </a>
        {children}
        <OptionMenuDismissal />
        <TextFieldFocus />
      </body>
    </html>
  );
}
