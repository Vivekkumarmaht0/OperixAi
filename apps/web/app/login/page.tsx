import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { loginDestination } from "../routes";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[];
    reset?: string;
    error?: string;
  }>;
}) {
  const query = await searchParams;
  return (
    <AuthForm
      next={query.next === undefined ? undefined : loginDestination(query.next)}
      feedback={
        query.reset === "complete"
          ? "Password updated. Sign in with your new password."
          : query.error === "callback"
            ? "This link is unavailable. Request a new link or sign in."
            : query.error === "google"
              ? "Google sign-in could not be completed. Try again or continue with email."
              : undefined
      }
    />
  );
}
