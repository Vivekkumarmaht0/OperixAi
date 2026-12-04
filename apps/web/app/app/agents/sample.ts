import type {
  AgentConfig,
  AgentStudio,
  StudioOptions,
} from "../../../../../packages/contracts/client";
export const studioOptions: StudioOptions = {
  models: ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"],
  languages: [
    "auto",
    "English",
    "Hindi",
    "Telugu",
    "Tamil",
    "Kannada",
    "Malayalam",
    "Marathi",
    "Bengali",
    "Gujarati",
  ],
  tools: ["business_profile", "human_handoff"],
};
export const defaultConfig = (name: string): Required<AgentConfig> => ({
  name,
  personality: "Friendly, clear and professional.",
  instructions: "",
  business_context: "",
  model: "gemini-3.1-flash-lite",
  language: "auto",
  response_style: "balanced",
  greeting: "Hello! How can I help you today?",
  fallback_message:
    "I don’t have that information yet. Would you like human support?",
  tools: [],
});
export function sampleStudio(name: string, id: string): AgentStudio {
  return {
    id,
    active: true,
    draft_revision: 1,
    config: defaultConfig(name),
    published_version: null,
    versions: [],
    runs: [],
    performance: {
      completed: 0,
      failed: 0,
      pending: 0,
      average_latency_ms: null,
      input_tokens: 0,
      output_tokens: 0,
      handoffs: 0,
    },
  };
}
