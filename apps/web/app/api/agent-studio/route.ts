import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";
const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  return Response.json(
    {
      error:
        error instanceof ApiError
          ? error.message
          : "Agent Studio is unavailable. Please try again.",
    },
    { status: error instanceof ApiError ? error.status : 503, headers },
  );
}
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const workspace = planId(params.get("workspace"));
  const agent = planId(params.get("agent"));
  if (!workspace || !agent)
    return Response.json(
      { error: "Choose a workspace and agent." },
      { status: 400, headers },
    );
  try {
    return Response.json(await (await api()).getAgentStudio(workspace, agent), {
      headers,
    });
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
      { error: "Invalid request." },
      { status: 400, headers },
    );
  }
  const workspace = planId(body?.workspace),
    agent = planId(body?.agent),
    key = planId(body?.key);
  if (!workspace)
    return Response.json(
      { error: "Choose a workspace." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    if (body.operation === "create" && key && typeof body.name === "string") {
      const created = await client.createAgent(
        workspace,
        { name: body.name },
        key,
      );
      return Response.json(await client.getAgentStudio(workspace, created.id), {
        headers,
      });
    }
    if (!agent)
      return Response.json(
        { error: "Choose an agent." },
        { status: 400, headers },
      );
    if (body.operation === "delete") {
      await client.deleteAgent(workspace, agent);
      return Response.json({ deleted: true }, { headers });
    }
    if (body.operation === "improve-instructions" && body.input)
      return Response.json(
        await client.improveAgentInstructions(workspace, agent, body.input),
        { headers },
      );
    if (body.operation === "state" && typeof body.active === "boolean") {
      await client.setAgentState(workspace, agent, { active: body.active });
      return Response.json(await client.getAgentStudio(workspace, agent), {
        headers,
      });
    }
    if (body.operation === "save" && body.config)
      return Response.json(
        await client.saveAgentDraft(workspace, agent, {
          revision: body.revision,
          config: body.config,
        }),
        { headers },
      );
    if (body.operation === "publish" && key)
      return Response.json(
        await client.publishAgent(
          workspace,
          agent,
          { revision: body.revision },
          key,
        ),
        { headers },
      );
    if (body.operation === "test" && key && typeof body.message === "string")
      return Response.json(
        await client.testAgent(
          workspace,
          agent,
          { revision: body.revision, message: body.message },
          key,
        ),
        { headers },
      );
    return Response.json(
      { error: "Invalid operation." },
      { status: 400, headers },
    );
  } catch (error) {
    return failure(error);
  }
}
