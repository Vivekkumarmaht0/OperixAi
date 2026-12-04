import "server-only";
import { api, ApiError } from "./api-client";

export async function getPublicPlans() {
  try {
    return await (await api({ authenticated: false })).listPlans();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return undefined;
  }
}
