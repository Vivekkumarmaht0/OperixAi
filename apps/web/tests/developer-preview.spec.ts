import { expect, test } from "@playwright/test";
import { developerPreviewEnabled } from "../app/developer-preview";

test("developer preview is limited to explicitly enabled local loopback environments", () => {
  const previous = {
    APP_ENV: process.env.APP_ENV,
    WEB_ORIGIN: process.env.WEB_ORIGIN,
    DEVELOPER_PREVIEW: process.env.DEVELOPER_PREVIEW,
  };
  try {
    for (const [environment, origin, enabled, expected] of [
      ["local", "http://localhost:3000", "true", true],
      ["local", "http://127.0.0.1:3000", "true", true],
      ["local", "http://localhost:3000", "false", false],
      ["production", "http://localhost:3000", "true", false],
      ["staging", "http://localhost:3000", "true", false],
      ["local", "https://operix.example.com", "true", false],
      ["local", "invalid", "true", false],
    ] as const) {
      process.env.APP_ENV = environment;
      process.env.WEB_ORIGIN = origin;
      process.env.DEVELOPER_PREVIEW = enabled;
      expect(developerPreviewEnabled()).toBe(expected);
    }
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
