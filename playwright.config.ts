import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end: the built app, twice.
 * - shared (port 3100): LOBBY_STORE=memory stands in for Upstash Redis, so the TV and a phone talk through the server.
 * - local (port 3101): no store at all, so rooms live in the browser and the remote works between tabs.
 * Build first (npm run build), then npm run e2e.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [["list"]],
  use: { trace: "off", screenshot: "off", video: "off" },
  projects: [
    { name: "shared", testIgnore: /local\.spec/, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3100" } },
    { name: "local", testMatch: /local\.spec/, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3101" } },
  ],
  webServer: [
    { command: "npx next start -p 3100", url: "http://localhost:3100/api/status", env: { LOBBY_STORE: "memory" }, reuseExistingServer: false, timeout: 60_000 },
    { command: "npx next start -p 3101", url: "http://localhost:3101/api/status", env: { LOBBY_STORE: "" }, reuseExistingServer: false, timeout: 60_000 },
  ],
});
