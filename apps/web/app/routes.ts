const settings = "/app/settings";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const sessionName = "operix_session";

export const businessServices = new Map([
  ["business", "Business profile"],
  ["leads", "Website leads"],
  ["dashboard", "Dashboard"],
  ["ai-workspace", "AI Workspace"],
  ["agents", "Agent Studio"],
  ["knowledge", "Knowledge Base"],
  ["inbox", "Unified Inbox"],
  ["customers", "Customers"],
  ["orders", "Orders"],
  ["inventory", "Inventory"],
  ["analytics", "Analytics"],
  ["marketing", "Marketing"],
  ["workflows", "Workflows"],
  ["integrations", "Business Integrations"],
]);

const loginPaths = new Set([
  "/app",
  settings,
  "/app/billing",
  "/checkout",
  "/onboarding",
  ...Array.from(businessServices.keys(), (service) => `/app/${service}`),
]);

export function settingsPath(workspace?: string) {
  return workspace
    ? `${settings}?workspace=${encodeURIComponent(workspace)}`
    : settings;
}

export function requiresSession(path: string) {
  return loginPaths.has(path);
}

export function planId(value: unknown) {
  return typeof value === "string" && uuid.test(value)
    ? value.toLowerCase()
    : undefined;
}

export function checkoutPath(plan?: string, workspace?: string) {
  const query = new URLSearchParams();
  if (plan) query.set("plan", plan);
  if (workspace) query.set("workspace", workspace);
  return query.size ? `/checkout?${query}` : "/checkout";
}

export function dashboardPath(workspace: string) {
  return `/app/dashboard?workspace=${encodeURIComponent(workspace)}`;
}

export function loginPath(destination: string) {
  return `/login?next=${encodeURIComponent(loginDestination(destination))}`;
}

export function loginDestination(value: unknown): string {
  if (typeof value !== "string" || value.length > 128) return settings;
  const [path, query, ...extra] = value.split("?");
  if (!loginPaths.has(path) || extra.length) return settings;
  if (query === undefined) return path;
  if (path === "/checkout") {
    const params = new URLSearchParams(query);
    if (
      params.getAll("plan").length > 1 ||
      params.getAll("workspace").length > 1
    )
      return path;
    return checkoutPath(
      planId(params.get("plan")),
      planId(params.get("workspace")),
    );
  }
  if (!path.startsWith("/app/")) return path;
  return /^workspace=[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(query)
    ? `${path}?${query}`
    : path;
}
