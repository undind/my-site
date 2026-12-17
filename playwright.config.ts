import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";

const baseURL = "http://127.0.0.1:3197";
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Provide a disposable migrated TEST_DATABASE_URL for browser tests.");
const database = new URL(url);
if (!database.username || !database.pathname.slice(1) || database.search) throw new Error("Use a direct PostgreSQL test URL with a user and database.");

export default defineConfig({
  testDir: "./tests",
  // Node tests use the *.test.ts suffix, so Playwright only picks up the browser specs.
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: "cp -R .next/static .next/standalone/.next/ && cp -R public .next/standalone/ && node .next/standalone/server.js",
    url: baseURL + "/api/health",
    env: {
      PORT: "3197",
      HOSTNAME: "127.0.0.1",
      SITE_URL: baseURL,
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
      DB_USER: decodeURIComponent(database.username),
      DB_PASSWORD: decodeURIComponent(database.password),
      DB_HOST: database.hostname,
      DB_PORT: database.port || "5432",
      DB_NAME: database.pathname.slice(1),
    },
  },
});
