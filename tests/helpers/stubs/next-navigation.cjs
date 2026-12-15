/* eslint-disable @typescript-eslint/no-require-imports */
// `next/navigation` stub. `notFound()` and `redirect()` throw the same digest
// markers Next.js uses so tests can assert the routing decision a page made.
const { state } = require("./navigation-state.cjs");

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";

function notFound() {
  throw Object.assign(new Error(NOT_FOUND), { digest: NOT_FOUND });
}

function redirect(url) {
  const digest = `NEXT_REDIRECT;replace;${url};307;`;
  throw Object.assign(new Error(digest), { digest, url });
}

module.exports = {
  __esModule: true,
  notFound,
  redirect,
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => {
    throw new Error("useRouter is not available outside of the Next.js app router.");
  },
};
