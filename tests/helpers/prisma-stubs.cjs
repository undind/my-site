/* eslint-disable @typescript-eslint/no-require-imports */
// Test-only module hook that redirects `@/lib/prisma` to a recording fake so
// the real query modules can run without a database. Import this file AFTER
// ./next-stubs.cjs and ./blog-stubs.cjs. Do NOT add this redirect to
// next-stubs.cjs: tests/blog/postgres/lifecycle.test.ts needs the real client.
//
// Usage: import "./helpers/next-stubs.cjs"; import "./helpers/prisma-stubs.cjs";
const Module = require("node:module");
const path = require("node:path");

const fakePath = path.join(__dirname, "stubs", "prisma-fake.cjs");
const previousResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "@/lib/prisma") return fakePath;
  return previousResolve.call(this, request, parent, ...rest);
};

module.exports = { fakePath };
