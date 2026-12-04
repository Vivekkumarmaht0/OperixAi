import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";

export async function GET(request: Request) {
  const workspace = planId(new URL(request.url).searchParams.get("workspace"));
  const headers = { "Cache-Control": "private, no-store" };
  if (!workspace) return Response.json(null, { status: 400, headers });
  try {
    return Response.json(await (await api()).getBilling(workspace), {
      headers,
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return Response.json(null, { status: error.status, headers });
  }
}
