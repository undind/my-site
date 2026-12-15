/* eslint-disable @typescript-eslint/no-require-imports */
// Test-only module hooks for running the real server-side blog modules under
// `node --test`. Next.js resolves `server-only`, `next/server`, `next/cache` and
// `next/headers` specially at build time; plain Node cannot. This file redirects
// those specifiers (and the authenticated session helper) to small stubs so the
// production modules stay untouched.
//
// Usage: node --import tsx --require ./tests/helpers/next-stubs.cjs --test tests/blog/postgres/lifecycle.test.ts
const Module = require("node:module");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const stubsDir = path.join(__dirname, "stubs");
require.extensions[".png"] = (module) => {
  module.exports = { src: "/test-blog-image.png", width: 1600, height: 1000 };
};
const redirects = new Map([
  ["server-only", path.join(stubsDir, "empty.cjs")],
  ["next/server", path.join(stubsDir, "next-server.cjs")],
  ["next/cache", path.join(stubsDir, "next-cache.cjs")],
  ["next/headers", path.join(stubsDir, "next-headers.cjs")],
]);
const authStub = path.join(stubsDir, "auth-server.cjs");

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (redirects.has(request)) return redirects.get(request);
  if (request === "@/lib/auth-server") return authStub;
  return originalResolve.call(this, request, parent, ...rest);
};

// Expose the stub directory so tests can import the shared auth state by URL.
module.exports = { authStub, stubsDir };
void pathToFileURL;
