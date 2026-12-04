export function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (
    process.env.AUTH_MODE !== "supabase" ||
    !url?.startsWith("https://") ||
    !key
  )
    return null;
  return {
    url,
    key,
    cookieOptions: {
      name: "operix-supabase",
      path: "/",
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.WEB_ORIGIN?.startsWith("https://") ?? true,
    },
  };
}

export const recoveryCookie = "operix-recovery";
export const googleReturnCookie = "operix-google-return";
