import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const workspace = planId(body.workspace);
    const agent = planId(body.agent);
    if (!workspace || !agent)
      return Response.json(
        { error: "Choose a workspace and agent." },
        { status: 400 },
      );
    return Response.json(await (await api()).deployWidget(workspace, agent), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof ApiError
            ? error.message
            : "Could not prepare the website widget.",
      },
      { status: error instanceof ApiError ? error.status : 503 },
    );
  }
}
