import "server-only";
import { cookies } from "next/headers";
import {
  createClient,
  type Transport,
} from "../../../packages/contracts/client";
import { sessionName } from "./routes";
import { supabaseServer } from "./supabase-server";

export const sandbox = () =>
  process.env.AUTH_MODE === "sandbox" &&
  ["local", "test"].includes(process.env.APP_ENV ?? "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api({ authenticated = true } = {}) {
  let token: string | undefined;
  if (authenticated) {
    if (sandbox()) token = (await cookies()).get(sessionName)?.value;
    else {
      const client = await supabaseServer(true);
      // Use the cookie token for transport only. FastAPI verifies every authenticated request.
      token = (await client?.auth.getSession())?.data.session?.access_token;
    }
  }
  const send: Transport = async <T>(
    method: string,
    path: string,
    body?: unknown,
    key?: string,
  ): Promise<T> => {
    const base = process.env.API_INTERNAL_URL;
    if (!base) throw new ApiError(503, "The workspace service is unavailable.");
    let res: Response;
    try {
      res = await fetch(new URL(path, base), {
        method,
        cache: "no-store",
        signal: AbortSignal.timeout(
          path.endsWith("/widget/message") ||
            path.endsWith("/knowledge/crawl") ||
            path.endsWith("/billing/checkout") ||
            path.endsWith("/billing/verify") ||
            path.endsWith("/billing")
            ? path.endsWith("/knowledge/crawl")
              ? 240000
              : 35000
            : path.includes("/assistant/") || path.endsWith("/test")
              ? 45000
              : 10000,
        ),
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
          ...(key && { "Idempotency-Key": key }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new ApiError(
        503,
        "The workspace service is unavailable. Try again.",
      );
    }
    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      throw new ApiError(
        res.status,
        typeof payload?.error?.message === "string"
          ? payload.error.message
          : "The request could not be completed.",
      );
    }
    // The generated operation supplies T for this trusted API response.
    return res.status === 204 ? (undefined as T) : res.json();
  };
  return createClient(send);
}
