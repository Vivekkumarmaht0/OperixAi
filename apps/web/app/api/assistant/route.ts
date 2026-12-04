import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  if (error instanceof ApiError)
    return Response.json(
      { error: error.message },
      { status: error.status, headers },
    );
  return Response.json(
    { error: "AI Workspace is unavailable. Please try again." },
    { status: 503, headers },
  );
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const workspace = planId(query.get("workspace"));
  const conversation = planId(query.get("conversation"));
  if (!workspace)
    return Response.json(
      { error: "Choose a workspace." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    const conversations = await client.listAssistantConversations(workspace);
    const turns = conversation
      ? await client.getAssistantConversation(workspace, conversation)
      : [];
    return Response.json({ conversations, turns }, { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid message." },
      { status: 400, headers },
    );
  }
  const workspace = planId(body?.workspace);
  const conversation = planId(body?.conversation);
  if (!workspace || !conversation)
    return Response.json(
      { error: "Choose a workspace and conversation." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    if (body.confirm_turn) {
      const turn = planId(body.confirm_turn);
      if (!turn)
        return Response.json(
          { error: "Choose an action." },
          { status: 400, headers },
        );
      return Response.json(
        await client.confirmAssistantAction(workspace, conversation, turn),
        { headers },
      );
    }
    const key = planId(body.request_id);
    if (!key || typeof body.message !== "string")
      return Response.json(
        { error: "Enter a message." },
        { status: 400, headers },
      );
    return Response.json(
      await client.sendAssistantMessage(
        workspace,
        conversation,
        { message: body.message },
        key,
      ),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const workspace = planId(body?.workspace);
  const conversation = planId(body?.conversation);
  if (!workspace || !conversation || typeof body?.title !== "string")
    return Response.json(
      { error: "Enter a conversation name." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    const updated = await client.renameAssistantConversation(
      workspace,
      conversation,
      {
        title: body.title,
      },
    );
    return Response.json(updated, { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  const query = new URL(request.url).searchParams;
  const workspace = planId(query.get("workspace"));
  const conversation = planId(query.get("conversation"));
  if (!workspace || !conversation)
    return Response.json(
      { error: "Choose a conversation." },
      { status: 400, headers },
    );
  try {
    await (await api()).deleteAssistantConversation(workspace, conversation);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return failure(error);
  }
}
