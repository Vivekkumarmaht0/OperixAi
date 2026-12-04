import { expect, test } from "@playwright/test";
import { tourSteps } from "../app/app/dashboard/guided-tour";

test("first-run guide follows the working agent setup path", () => {
  const workspace = "00000000-0000-4000-8000-000000000001";
  const steps = tourSteps(
    {
      profile: false,
      website: false,
      sources: 0,
      approvedSources: 0,
      agents: 0,
      testedAgents: 0,
      publishedAgents: 0,
      widgetAgent: null,
      leads: 0,
    },
    workspace,
  );
  expect(steps.map((item) => item.done)).toEqual([
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(steps.map((item) => item.href)).toEqual([
    `/app/business?workspace=${workspace}`,
    `/app/agents?workspace=${workspace}&step=knowledge`,
    `/app/agents?workspace=${workspace}&step=setup`,
    `/app/agents?workspace=${workspace}&step=playground`,
    `/app/agents?workspace=${workspace}&step=playground`,
    `/app/agents?workspace=${workspace}`,
  ]);
  const installed = tourSteps(
    {
      profile: true,
      website: true,
      sources: 2,
      approvedSources: 2,
      agents: 1,
      testedAgents: 1,
      publishedAgents: 1,
      widgetAgent: "00000000-0000-4000-8000-000000000002",
      leads: 0,
    },
    workspace,
  );
  expect(installed.every((item) => item.done)).toBe(true);
  expect(installed.at(-1)?.href).toContain("/widget?workspace=");
});
