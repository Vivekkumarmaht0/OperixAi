import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  return Response.json(
    {
      error:
        error instanceof ApiError
          ? error.message
          : "Workflows are unavailable.",
    },
    { status: error instanceof ApiError ? error.status : 503, headers },
  );
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const workspace = planId(params.get("workspace"));
  if (!workspace)
    return Response.json(
      { error: "Invalid workspace." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    const view = params.get("view");
    const result =
      view === "runs"
        ? await client.listWorkflowRuns(workspace)
        : view === "notifications"
          ? await client.listWorkflowNotifications(workspace)
          : await client.listWorkflows(workspace);
    return Response.json(result, { headers });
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
    const workflow = planId(body.workflow);
    const run = planId(body.run);
    if (body.operation === "create" && typeof body.key === "string")
      return Response.json(
        await client.createWorkflow(workspace, body.input, body.key),
        { headers },
      );
    if (body.operation === "run" && workflow && typeof body.key === "string")
      return Response.json(
        await client.runWorkflow(
          workspace,
          workflow,
          { sample_text: body.sample_text ?? "" },
          body.key,
        ),
        { headers },
      );
    if (body.operation === "decide" && run && typeof body.approve === "boolean")
      return Response.json(
        await client.decideWorkflowRun(workspace, run, {
          approve: body.approve,
        }),
        { headers },
      );
    if (body.operation === "retry" && run)
      return Response.json(await client.retryWorkflowRun(workspace, run), {
        headers,
      });
    return Response.json(
      { error: "Invalid workflow action." },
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
    const workflow = planId(body.workflow);
    if (!workspace || !workflow)
      return Response.json(
        { error: "Invalid workflow." },
        { status: 400, headers },
      );
    return Response.json(
      await (await api()).updateWorkflow(workspace, workflow, body.input),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
