# Admin dashboard development plan

**Recommendation** — Make `/admin/dashboard` the place to resume editing and see what readers are missing. Ship useful work lists and trustworthy counts first. Add traffic and reliability trends after their data sources are connected and verified.

The first release needs no schema migration, tracking script, external account or new UI dependency. This plan assumes a bilingual EN/RU portfolio with one primary editor. The thresholds and reporting periods below are proposed defaults.

## What exists

The page in `app/admin/(home)/dashboard/page.tsx` renders six components from `app/admin/_components/dashboard/`. The current two-column layout has a single route-level spinner in `loading.tsx`.

| Component                     | Current behavior                                                                                                               | First change                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `projects.tsx`                | `getProjectCounts()` already groups by status. The card hides draft and archived counts and displays a dash for zero projects. | Show all statuses, including zero, with links to the filtered list.   |
| `articles.tsx`                | `getBlogCounts()` scopes counts to the author. Empty and fully withdrawn posts can explain gaps in the displayed total.        | Make the breakdown reconcile and link each count to matching records. |
| `need-attention.tsx`          | Heading only                                                                                                                   | Put a prioritized list of fixable items directly below the summary.   |
| `last-changes.tsx`            | Heading only                                                                                                                   | Show recently edited content with a direct route back to the editor.  |
| `last-seen.tsx`, `errors.tsx` | Dashes for visits and website errors. No corresponding data source was found in the repository.                                | Hide until configured or show a single setup prompt to operators.     |
| `monitoring.tsx`              | Unused sample content                                                                                                          | Remove the sample when implementing the health panel.                 |

`app/api/health/route.ts` currently checks database connectivity and reports a duration. It gives one observation. Historical uptime and error totals require ongoing measurement.

## First release

Use the existing Radix components and admin navigation. Put the most frequent tasks first. On mobile, preserve this reading order in a single column. On desktop, pair the two summaries and give the work queue more width than the recent list.

| Order | Section                                             | What the editor can do                                                                                           |
| ----- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1     | Dashboard, data timestamp, New article, New project | Open `/admin/blog/create` or `/admin/projects/create`. Opening a link must never create a record.                |
| 2     | My articles and Projects                            | Check inventory and open the matching filtered list in one click. Label projects as site-wide.                   |
| 3     | Needs attention                                     | See up to five reasons to act, each with a title, language, age and a specific link such as “Review RU changes”. |
| 4     | Recently edited                                     | Resume one of the last five distinct articles or projects. Show the latest saved time and current status.        |
| 5     | Language coverage and homepage selection            | Identify missing public editions and see which three projects the homepage actually displays.                    |
| 6     | Audience and site health, when connected            | Evaluate readership, portfolio engagement and production reliability separately from the editorial backlog.      |

### Count definitions and links

Count articles once per `BlogPost.id` for the signed-in author. Assign the following categories in order. Their sum must equal the total. Show counts as links using `getAdminBlogHref` and `getProjectsHref` from the existing admin filter modules.

| Article category | Rule                                                                 | Filter                       |
| ---------------- | -------------------------------------------------------------------- | ---------------------------- |
| Archived         | `archivedAt` is set                                                  | `status=archived`            |
| Live             | Unarchived with at least one publication whose `withdrawnAt` is null | `status=published`           |
| Fully withdrawn  | Unarchived with publication history and no live edition              | Add `status=fully-withdrawn` |
| Draft            | Never published, unarchived, at least one started edition            | `status=draft`               |
| Empty            | Never published, unarchived and all editions blank                   | `status=empty`               |

Preserve the existing blank-content rules in `lib/blog-edition.ts` and `blankPostIds`. The current `withdrawn` filter matches any withdrawn edition, including one alongside a live translation. Keep that filter for its existing purpose. Extend `lib/validations/admin/blog-filters.ts`, the filter UI and `lib/queries/blog.ts` together for the narrower category. Avoid displaying a link until its count matches the destination.

For projects, reuse the existing `DRAFT`, `PUBLISHED` and `ARCHIVED` statuses. Use `getFeaturedProjects()` from `lib/queries/public-projects.ts` to distinguish explicitly assigned positions from automatic selections. A vacant position can still produce a visible project. Offer “Choose featured projects” as an optional improvement.

### Work queue

| Priority | Signal                            | Exact rule and action                                                                                                                                                                                                                                                                    |
| -------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Live content with a media problem | Flag an assigned cover the catalog cannot resolve, or a meaningful cover without localized alt text. Open the relevant editor. Treat an absent optional cover as a suggestion.                                                                                                           |
| 2        | Saved edits awaiting publication  | For each live edition on an unarchived post, compare `BlogDraft.version` with `BlogPublication.sourceDraftVersion` for the same post and locale. If newer, link to `/admin/blog/edit/[id]?lang=ru` or its EN equivalent.                                                                 |
| 3        | Incomplete language coverage      | For a live article, label the other language as blank, started or intentionally withdrawn. Offer translation work for blank or started editions. Keep withdrawn editions out of the default queue. For published projects use `projectLanguages()` to account for legacy source content. |
| 4        | Inactive drafts                   | Suggest resuming a started, never-published article or draft project after 14 days without a save. Use the latest meaningful draft save or project update. Exclude empty records.                                                                                                        |

Sort by priority, oldest outstanding timestamp where available, then stable ID and locale. Combine reasons for the same item and language. Fetch enough candidates to fill five distinct rows after combining. Provide a paginated “View all” list using the same rules. Defer dismissal state until repeated suggestions prove distracting.

**Example.** An article has a live EN edition with newer saved edits and a withdrawn RU edition. It contributes one live article, one review task and zero fully withdrawn articles. It counts as one of two languages live. The review link opens the EN editor. This case is a useful regression test because the existing `changes` filter also includes edits to previously withdrawn editions.

### Recent edits and coverage

- For recent edits, take the latest meaningful `BlogDraft.savedAt` per owned post and `Project.updatedAt` per permitted project. Exclude archived and empty records. Merge by descending timestamp with a deterministic tie-breaker. Link to the edited blog locale or `/admin/projects/edit/[id]`. The project form currently selects its language internally.
- Show “Both languages live” as the number of articles with two live editions divided by all live articles. Show projects with both languages available divided by all published projects. Keep the denominators separate. Display the fraction alongside a small bar and use “No published content” for an empty denominator.
- Current timestamps support a list of recent records. They cannot reconstruct every save, deleted project or prior publication state. If editors later need a history, write a small event record in the same transaction as each successful change. Start history at deployment and respect current access rights.

## Which statistics to add next

Start with two questions. Which pages lead readers to explore the portfolio or make contact? Is the public site working reliably? Add a metric only when someone can act on its result.

| Metric                       | Measurement                                                                                                                                                                                                         | Decision it supports                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Public visits and page views | Use one provider’s session definition for visits. Show page views separately. Compare the last seven complete days with the preceding seven.                                                                        | Identify changes in readership and the pages behind them.                                  |
| Top articles and projects    | Rank five public paths per content type by views. Show language and link to the public page. Group EN/RU by content ID for the combined view.                                                                       | Decide which content to update, translate or feature.                                      |
| Portfolio engagement         | Record `project_demo_click` and `project_repository_click` on detail pages. Show clicks per 100 project detail views alongside the raw counts. Repeated clicks can push this above 100.                             | See which projects prompt further exploration.                                             |
| Contact interest             | Count `contact_email_click` and `contact_social_click` separately. Report them as link activations. A click cannot establish that a message was sent.                                                               | Evaluate the placement of the contact section and footer.                                  |
| Production errors            | Count captured production error events over 24 hours, split by browser and server. Separately show affected issue groups where available. Exclude handled navigation, expected validation errors and ordinary 404s. | Open the most frequent issue in the monitoring tool and investigate the release.           |
| Availability                 | Have an independent monitor check `/api/health` and a public page every five minutes. Show time of last check, successful checks divided by completed checks, and missed checks separately.                         | Distinguish a database problem from a public rendering failure or missing monitoring data. |
| Page experience              | Later, report the 75th percentile of LCP, INP and CLS by page type over 28 days, with observation counts for each metric. Suppress sparse segments.                                                                 | Prioritize image, interaction or layout improvements on specific templates.                |
| Media operations             | After the [storage rollout](./s3-media-plan.md), show stored bytes by variant, failed uploads and cleanup candidates. Count each stored object once even when reused.                                               | Investigate failures and review storage growth before cleanup.                             |

Use one configurable reporting time zone, initially UTC, and half-open date ranges. Label the time zone, reporting window and last successful refresh. Offer 7 and 28 complete days for audience metrics. Show the absolute change when the prior period is zero. Suppress comparisons with partial collection or missing days. Current editorial counts always describe the present.

## Tool choices

| Need                    | Recommended starting point                                                                                                                           | When to expand                                                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editorial queries       | Server Components, the existing Prisma client and PostgreSQL. Reuse `count`, `groupBy`, relation filters and limited projections.                    | Use parameterized SQL for same-locale version comparisons and grouped latest saves. Add indexes only after measuring representative plans.                                                |
| Interface               | Existing Radix Themes, Radix Icons, Next.js links, CSS and `Intl` formatters. Use labeled counts, small bars and tables.                             | Consider a chart package only when interactive comparisons become necessary. Keep a text summary and tabular values.                                                                      |
| Audience                | Pilot Umami for public page views and named events. Compare with Plausible if managed hosting is preferred.                                          | Select one after checking available aggregate API access, session definitions, retention, cost, data location and ongoing maintenance. Keep the provider behind a small server interface. |
| Errors and availability | Pilot Sentry for error triage and a separately hosted uptime monitor. Start with a link to the incident view if dashboard API access is unavailable. | If an OpenTelemetry collector already exists, evaluate exporting Next.js instrumentation to it before adding a second monitoring stack.                                                   |
| Performance             | Next.js `useReportWebVitals` in a small public client component with a stable callback. Use Lighthouse for repeatable lab comparisons.               | Add field charts only after enough real samples accumulate. Keep laboratory scores separate.                                                                                              |
| Verification            | Existing Node tests with `tsx`, disposable PostgreSQL, Playwright and axe.                                                                           | Add provider contract fixtures for timeouts, missing days and schema changes. Keep live credentials out of CI fixtures.                                                                   |

The external services are pilot candidates. Their current API terms and pricing could not be verified during this review. Before choosing one, use a test site to compare seven daily totals, a top-five page breakdown, an EN/RU split and one custom event with the provider’s own report. Record hosting cost, maintenance time and deletion controls. Choose the simplest option that passes these checks. The initial editorial dashboard works independently of these decisions.

## Implementation design

1. **Access.** Follow the [authorization review](./authorization-review.md). Resolve identity server-side before querying. Scope articles by the session author, and check project management and site-wide reporting rights separately. Keep the same checks on linked lists, editor pages and any refresh handler. Exclude unauthorized sections and their data from the rendered response.
2. **Data.** Add `lib/queries/dashboard.ts` with typed functions for the summary, queue and recent edits. Share predicates with list queries and keep the authorization checks in the data layer. Select IDs, status, titles, locales, timestamps and link fields only. Evaluate body presence in PostgreSQL. Avoid fetching full documents or all IDs to compute a count. Bound result sizes and use a stable timestamp and ID cursor for longer lists.
3. **Rendering.** Keep `page.tsx` server-rendered. Use independent Suspense boundaries and matching skeletons for slow sections. Keep authorization redirects outside error handling. Isolate other failures per panel. Display zero for a measured zero, “No items need attention” for an empty queue, “Not connected” for missing configuration and a timestamped retry state for outages. Keep essential links usable during failures.
4. **Freshness.** Keep private editorial queries request-scoped. The blog and project actions already revalidate `/admin/dashboard`. Exercise create, save, publish, withdraw, archive and delete paths. Add tag invalidation if a tag metric is introduced. Cache only sanitized site-wide provider summaries after checking permissions, keyed by site, period, time zone and metric. Start with a 15-minute refresh for traffic and five minutes for errors. Mark stale values visibly.
5. **Collection.** Mount audience tracking in `app/[lang]/(home)/layout.tsx`. Verify one view for each completed public navigation, including client navigation. Exclude previews, admin, API calls, prefetches, development and test runs. Add explicit clicks in `ProjectDetails.tsx`, `_blocks/home/intouch` and `_blocks/home/footer`. Allow only event name, locale, coarse page type and public content ID where needed. Strip query strings, private URLs, contact addresses and free text. Review retention and user notice before activation.
6. **Integrations.** Add server-only modules under `lib/dashboard/` for aggregate traffic, errors and probe results. Use runtime secrets, minimal read permissions, fixed endpoints, Zod response validation and short timeouts. Avoid sending raw error reports or credentials to the browser. Review Next.js `instrumentation.ts` and `onRequestError` for server errors. Scrub request bodies, cookies, headers and private editor data before export. Avoid duplicate reporting across SDKs and custom handlers.

## Delivery roadmap

| Phase                       | Deliverable                                                                                                                      | Completion criteria                                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Accurate overview        | Responsive layout, quick links, complete status counts, fully withdrawn filter and loading states.                               | All totals reconcile with fixtures. Each link opens exactly the counted set. A fresh database shows zeros.                                                                               |
| 2. Daily editing tools      | Work queue, recent edits, language coverage and featured-project preview.                                                        | A saved change appears with the correct language link and disappears from the queue after publication. Another author’s draft never appears. Homepage selection matches the public page. |
| 3. Audience pilot           | Choose one analytics provider. Introduce public events and a separate audience section behind a configuration switch.            | Controlled public navigation and clicks are recorded once. Admin traffic is excluded. Counts agree with the provider over identical completed windows.                                   |
| 4. Reliability              | Error integration, independent probes, freshness indicators and links to diagnostic tools.                                       | A simulated provider timeout leaves editing usable. Missing checks never display as full uptime. Operators can distinguish error events from issue groups.                               |
| 5. Evidence-based expansion | Review usage after four weeks. Prioritize a significant gap such as slow templates, media failures or a need for change history. | Each additional panel has a named decision, reliable data source and retention rule. Remove unused panels.                                                                               |

**First pull request.** Limit it to phase 1. Start with mixed-language fixtures and the shared filter contract, then update the cards, page and loading state. Keep audience and reliability integrations independently switchable. A provider outage or rollback must leave all editorial features available.

## Verification checklist

The planning review ran 19 existing tests in `tests/blog/editorial/queries.test.ts`, `tests/blog/editorial/edition.test.ts`, `tests/admin/projects-filters.test.ts` and `tests/project-content.test.ts` on Node 24. All passed. The checks below apply to the future implementation.

- [ ] Cover empty data, a blank translation, bilingual live posts, live plus withdrawn, fully withdrawn, archived, changed versions, missing covers, legacy project languages and automatic homepage selection.
- [ ] Extend `tests/blog/editorial/queries.test.ts` and `tests/blog/postgres/lifecycle.test.ts`. Check totals, bounded results, ordering ties, permissions and count-to-list parity against a disposable migrated database.
- [ ] Add dashboard-specific Playwright checks alongside `tests/blog/browser/workflow.spec.ts`. Verify keyboard navigation, focus, contrast, long EN/RU titles, no horizontal overflow and no hydration errors at 375, 767, 768 and 1280 pixels. Check loading, empty, stale and retry states with axe and manual inspection.
- [ ] Compare query counts and latency on small and larger fixtures. Require no per-row queries. Check that external delays never block editorial links. Verify time boundaries, prior-period zero, duplicate events, disabled providers and credential redaction.
- [ ] On Node 24, configure the app and `TEST_DATABASE_URL` for the same disposable database. Run `pnpm db:generate`, `pnpm db:migrate:deploy`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:postgres`, then `pnpm build` before `pnpm test:browser`.
