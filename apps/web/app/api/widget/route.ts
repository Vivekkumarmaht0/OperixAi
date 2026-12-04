import { api, ApiError } from "../../api-client";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const client = await api({ authenticated: false });
    if (body.operation === "message") {
      return Response.json(
        await client.sendWidgetMessage({
          token: body.token,
          key: body.key,
          message: body.message,
        }),
        { headers },
      );
    }
    if (body.operation === "lead") {
      return Response.json(
        await client.captureWidgetLead({
          token: body.token,
          name: body.name,
          email: body.email,
          requirement: body.requirement,
          consent: body.consent,
        }),
        { headers },
      );
    }
    return Response.json(
      { error: "Invalid widget action." },
      { status: 400, headers },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof ApiError
            ? error.message
            : "The widget is unavailable. Please retry.",
      },
      { status: error instanceof ApiError ? error.status : 503, headers },
    );
  }
}
