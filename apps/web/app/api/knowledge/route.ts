import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";

const headers = { "Cache-Control": "private, no-store" };
const failure = (error: unknown) =>
  Response.json(
    {
      error:
        error instanceof ApiError
          ? error.message
          : "Knowledge Base is unavailable. Please try again.",
    },
    { status: error instanceof ApiError ? error.status : 503, headers },
  );

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const workspace = planId(params.get("workspace"));
  const source = planId(params.get("source"));
  if (!workspace)
    return Response.json(
      { error: "Choose a workspace." },
      { status: 400, headers },
    );
  try {
    const client = await api();
    return Response.json(
      params.get("operation") === "crawls"
        ? await client.listKnowledgeCrawls(workspace)
        : source
          ? await client.getKnowledge(workspace, source)
          : await client.listKnowledge(workspace),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const workspace = planId(body?.workspace);
    const key = planId(body?.key);
    if (!workspace)
      return Response.json(
        { error: "Choose a workspace." },
        { status: 400, headers },
      );
    const client = await api();
    if (body.operation === "crawl" && typeof body.url === "string" && key)
      return Response.json(
        await client.crawlKnowledgeWebsite(
          workspace,
          {
            url: body.url,
            page_limit: body.page_limit,
            batch: body.batch,
            share_sources: body.share_sources,
          },
          key,
        ),
        { headers },
      );
    if (body.operation === "test" && typeof body.question === "string")
      return Response.json(
        await client.testKnowledge(workspace, { question: body.question }),
        { headers },
      );
    if (!key)
      return Response.json(
        { error: "Invalid request." },
        { status: 400, headers },
      );
    if (
      body.operation === "upload" &&
      typeof body.filename === "string" &&
      typeof body.content_base64 === "string"
    )
      return Response.json(
        await client.uploadKnowledge(
          workspace,
          {
            title: body.title,
            filename: body.filename,
            content_base64: body.content_base64,
            agent_visible: false,
          },
          key,
        ),
        { headers },
      );
    if (body.operation === "import" && typeof body.url === "string")
      return Response.json(
        await client.importKnowledgeWebsite(
          workspace,
          {
            url: body.url,
            title: body.title || undefined,
            agent_visible: Boolean(body.agent_visible),
          },
          key,
        ),
        { headers },
      );
    if (body.operation === "create" && body.source)
      return Response.json(
        await client.createKnowledge(workspace, body.source, key),
        { headers },
      );
    return Response.json(
      { error: "Invalid request." },
      { status: 400, headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const workspace = planId(body?.workspace),
      source = planId(body?.sourceId);
    if (
      !workspace ||
      !source ||
      (!body.source && body.operation !== "visibility")
    )
      return Response.json(
        { error: "Invalid request." },
        { status: 400, headers },
      );
    const client = await api();
    if (
      body.operation === "visibility" &&
      typeof body.agent_visible === "boolean"
    )
      return Response.json(
        await client.setKnowledgeVisibility(workspace, source, {
          agent_visible: body.agent_visible,
        }),
        { headers },
      );
    return Response.json(
      await client.updateKnowledge(workspace, source, body.source),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  const params = new URL(request.url).searchParams;
  const workspace = planId(params.get("workspace")),
    source = planId(params.get("source"));
  if (!workspace || !source)
    return Response.json(
      { error: "Invalid request." },
      { status: 400, headers },
    );
  try {
    await (await api()).deleteKnowledge(workspace, source);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return failure(error);
  }
}
