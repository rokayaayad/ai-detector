import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const local = process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 3,
  use: { baseURL: "http://localhost:4319", launchOptions: { ...(existsSync(local) ? { executablePath: local } : {}), env: { ...process.env, LC_ALL: "C.UTF-8" } } },
  webServer: { command: "node server/index.mjs", port: 4319, env: { PORT: "4319", ALLOW_PRIVATE_HOSTS: "1" } },
});
