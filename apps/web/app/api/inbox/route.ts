import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  return Response.json(
    {
      error:
        error instanceof ApiError ? error.message : "Inbox is unavailable.",
    },
    { status: error instanceof ApiError ? error.status : 503, headers },
  );
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const workspace = planId(params.get("workspace"));
  const thread = planId(params.get("thread"));
  if (!workspace)
    return Response.json(
      { error: "Invalid workspace." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    return Response.json(
      thread
        ? await client.listInboxMessages(workspace, thread)
        : await client.listInboxThreads(workspace),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const workspace = planId(body.workspace);
    if (!workspace)
      return Response.json(
        { error: "Invalid workspace." },
        { status: 400, headers },
      );
    const client = await api();
    const thread = planId(body.thread);
    if (thread && (body.kind === "human" || body.kind === "note"))
      return Response.json(
        await client.addInboxMessage(workspace, thread, {
          kind: body.kind,
          body: body.body,
        }),
        { headers },
      );
    if (body.operation === "create")
      return Response.json(
        await client.createInboxThread(workspace, body.input),
        { headers },
      );
    return Response.json(
      { error: "Invalid action." },
      { status: 400, headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const workspace = planId(body.workspace);
    const thread = planId(body.thread);
    if (!workspace || !thread)
      return Response.json(
        { error: "Invalid conversation." },
        { status: 400, headers },
      );
    return Response.json(
      await (await api()).updateInboxThread(workspace, thread, body.update),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
