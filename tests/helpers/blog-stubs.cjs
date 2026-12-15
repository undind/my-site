/* eslint-disable @typescript-eslint/no-require-imports */
// Additional test-only module hooks for the blog discovery, rendering and
// action tests. Import this file AFTER ./next-stubs.cjs: it chains onto the
// resolver installed there and redirects the remaining Next.js specifiers that
// plain Node cannot load (navigation, link, image) to small stubs, and turns
// CSS modules into proxies that simply return the class name asked for.
//
// Usage: import "./helpers/next-stubs.cjs"; import "./helpers/blog-stubs.cjs";
const Module = require("node:module");
const path = require("node:path");

const stubsDir = path.join(__dirname, "stubs");
const redirects = new Map([
  ["next/navigation", path.join(stubsDir, "next-navigation.cjs")],
  ["next/link", path.join(stubsDir, "next-link.cjs")],
  ["next/image", path.join(stubsDir, "next-image.cjs")],
]);

require.extensions[".css"] = (module) => {
  module.exports = {
    __esModule: true,
    default: new Proxy({}, { get: (_target, key) => (typeof key === "string" && key !== "__esModule" ? key : undefined) }),
  };
};

const previousResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (redirects.has(request)) return redirects.get(request);
  return previousResolve.call(this, request, parent, ...rest);
};

module.exports = { redirects, stubsDir };
