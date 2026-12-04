import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { loginDestination } from "../routes";

export const metadata: Metadata = { title: "Register" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  return (
    <AuthForm
      signup
      next={next === undefined ? undefined : loginDestination(next)}
    />
  );
}
