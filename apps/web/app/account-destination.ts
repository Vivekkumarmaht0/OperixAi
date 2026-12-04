import "server-only";
import { api } from "./api-client";
import { dashboardPath, loginDestination } from "./routes";

export async function accountDestination(next?: string | null) {
  const client = await api();
  await client.ensureAccount();
  const home = await client.getAccountHome();
  if (home.paid_workspace_id) return dashboardPath(home.paid_workspace_id);
  const target = next ? loginDestination(next) : "/app";
  return target.startsWith("/app/dashboard") ? "/app" : target;
}
