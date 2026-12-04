import { api, ApiError } from "../../api-client";
import { planId } from "../../routes";
import type { SaveBusinessProfile } from "../../../../../packages/contracts/client";

const headers = { "Cache-Control": "private, no-store" };

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      workspace?: unknown;
      profile?: SaveBusinessProfile;
    };
    const workspace = planId(body.workspace);
    if (!workspace || !body.profile)
      return Response.json(
        { error: "Invalid business profile." },
        { status: 400, headers },
      );
    return Response.json(
      await (await api()).saveBusinessProfile(workspace, body.profile),
      { headers },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof ApiError
            ? error.message
            : "Business details could not be saved.",
      },
      { status: error instanceof ApiError ? error.status : 503, headers },
    );
  }
}
