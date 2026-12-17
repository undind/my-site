// Shared state read by the `usePathname` / `useSearchParams` stubs so tests can
// place the language switcher on a given URL; `pushes` records router navigation
// so client components can be rendered without the Next.js app router.
module.exports = { state: { pathname: "/", search: "", pushes: [] } };
