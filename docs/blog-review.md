# Blog implementation review

15 December 2026 · [Implementation plan](blog-plan.md#delivery-order-and-release-checks)

The two previous blockers are resolved. TypeScript passes, and saving Russian in a stale tab no longer authorizes publication of unseen English edits. The browser test checks that the original English text remains available to copy after the conflict.

## What the tests protect

Keep normal, invalid, conflicting and recovery cases together under the behavior they exercise. Add a named suite in the relevant section for a new behavior. Use [shared fixtures](../tests/blog/helpers/) for valid baseline data and [setup modules](../tests/blog/setup/) for environment and dependency stubs.

| Section | Regression to catch |
| --- | --- |
| [Content](../tests/blog/content/) | Malformed documents throw during validation, formatting changes word boundaries, or heading IDs collide with the contents navigation. |
| [Publishing](../tests/blog/publishing/) | Saving advances an untouched edition, a stale slug overwrites a rename, or a mutation changes the wrong snapshot. |
| [Editorial](../tests/blog/editorial/) | Preview access, dashboard counts, changes badges, filters or form validation disagree with stored state. |
| [Reader](../tests/blog/reader/) | An unpublished edition leaks, fallback links point to missing translations, or outages appear as empty archives. |
| [Discovery](../tests/blog/discovery/) | Canonicals, language alternates, structured data, sitemap or parsed RSS disagree with public content. |
| [PostgreSQL](../tests/blog/postgres/lifecycle.test.ts) | Concurrent writes break version checks or leave partial changes. Nine scenarios include a second-edition failure that must roll back both the slug and first edition. Lock tests wait for database evidence of contention. |
| [Browser](../tests/blog/browser/workflow.spec.ts) | Anonymous preview access, stale publication, draft leakage or stale public listings escape the lower-level checks. |

## How to verify

Use Node 24. Run `pnpm db:generate` and `pnpm exec prisma validate`. Configure the project's database settings for a disposable PostgreSQL instance before running `pnpm db:migrate:deploy`. Set `TEST_DATABASE_URL` to a direct PostgreSQL URL for that same migrated database, with a username and database name and no query parameters.

- `pnpm test:blog` runs the 109 fast blog tests without a database.
- `pnpm test:postgres` requires the test URL. `pnpm test` discovers all Node tests recursively and skips the database suite if the URL is missing.
- Run `pnpm typecheck`, `pnpm lint` and `pnpm build`. After the build, run `pnpm test:browser` with Playwright Chromium installed or set `PLAYWRIGHT_CHANNEL=chrome` for local Chrome. [Playwright](../playwright.config.ts) starts the standalone server on port 3197. The workflow creates and removes its own author and post.

## Verification results

Prisma generation and validation, migrations on disposable PostgreSQL 16, type checking, lint and the production build passed. The full Node run passed 126 tests across the repository with zero skips or TODOs.

Both Chrome tests passed. The workflow checked English fallback while Russian remained private. It then published Russian, withdrew English, archived the post and restored English alone. Fresh requests checked both archives, feeds and the sitemap after each transition. The test waits for withdrawal confirmation before checking public URLs.

The English article fit 375, 768, 1024 and 1440 px in both themes with reduced motion enabled. Axe found no WCAG 2 A or AA violations in the article region at 1440 px in either theme.

## Before launch

- Check keyboard navigation, focus, contrast, heading order, 200% zoom, long titles and code blocks across both languages. Extend accessibility checks to full pages and the editor.
- Exercise unknown slugs, database outages and post-withdrawal detail, metadata and related links in the standalone server.
- Compare Lighthouse results and inspect the reader bundle for editor dependencies.
- Publish a reviewed article before announcing the blog. Verification used disposable test content only.
