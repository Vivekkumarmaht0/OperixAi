export function developerPreviewEnabled() {
  if (
    process.env.APP_ENV !== "local" ||
    process.env.DEVELOPER_PREVIEW !== "true"
  )
    return false;
  try {
    const origin = new URL(process.env.WEB_ORIGIN ?? "");
    return (
      origin.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
    );
  } catch {
    return false;
  }
}
