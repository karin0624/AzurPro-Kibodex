import { defineConfig } from "@playwright/test";

const origin = "http://127.0.0.1:4322";
const route = "/AzurPro-Kibodex/";

export default defineConfig({
  testDir: "tests/browser",
  use: {
    baseURL: new URL(route, origin).href,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    },
  },
  webServer: {
    command: "npm run preview -- --ignore-lock --host 127.0.0.1 --port 4322",
    url: new URL(route, origin).href,
  },
});
