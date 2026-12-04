import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfig } from "./supabase-config";

export async function supabaseServer(readOnly = false) {
  const config = supabaseConfig();
  if (!config) return null;
  const storage = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: config.cookieOptions,
    cookies: {
      getAll: () => storage.getAll(),
      setAll: (values) => {
        if (!readOnly)
          values.forEach(({ name, value, options }) =>
            storage.set(name, value, options),
          );
      },
    },
  });
}
