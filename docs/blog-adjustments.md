# Blog follow-up plan

17 December 2026 · Working tree based on `ed249b5` · [Blog plan](blog-plan.md) · [Previous handoff](blog-handoff.md)

**Resolved on 17 December 2026.** Items 1–3 below were implemented in order, each with a failing browser case added first, the follow-up P2 for identical edits across tabs is fixed with its regression tests, and the filter dropdown no longer flashes resynced choices while closing. The latest Chrome run passed all 25 scenarios and the Node suite passed 157 tests without skips; see the verification table and the implementation checkpoints below. The completed checklist further down records earlier work.

## Revisions for the programmer

Items 1–3 are implemented and their checkboxes are marked, and the follow-up item 5 for identical edits across tabs is fixed. Recovery stays in memory, scoped to the signed-in author and article. The existing version checks and publication lock are preserved.

### 1. P1 · Recover every modified field

**Reproduce in one tab.** Open a saved Russian draft from the article list. Change the title, then the summary, then the body without switching languages. Use Back, Forward and **Restore unsaved edits**. Only the title returned. The summary and body reverted to their saved values. When the slug was edited first in a separate run, only the slug returned.

**Implementation.** Inspect [snapshot capture](../app/admin/_components/blog/form.tsx#L143) and [field extraction](../lib/blog-recovery.ts#L22). The form reads current values during cleanup but takes its list of modified fields from an earlier effect. React Hook Form can change nested dirty flags without changing the object reference. Capture the values and their modified fields together. One option is to compare the latest values against the last successful save at the time of capture. Treat the rich-text document and topics as complete field values. Preserve intentional deletions and exclude fields reverted to their saved value.

**Acceptance checks**

- [x] Run the sequence above with title first and slug first. Verify every restored input, the visible Tiptap body, active language and unsaved indicator. Covered by the new browser cases `recovering returns every modified field, including summary, body, topics and cleared values` and `a slug edited first is restored together with later changes in both languages`.
- [x] Repeat with changes in both languages, a cleared optional field, a removed topic and a field reverted to its original value. Save, reopen and compare the stored fields. Only edited editions should advance a version.
- [x] Verify the same behavior on Create. Keep the passing [duplicate-slug regression](../tests/blog/browser/workflow.spec.ts#L664) and ensure a rejected creation leaves the recovery copy available. Covered by `a rejected creation keeps every recovered field available`.

### 2. P2 · Refresh untouched translations before merging

**Reproduce with two tabs.** In A, edit only the Russian title and go Back to the list. In B, save a new English title. In A, go Forward and restore. The English title was already stale before Restore and stayed stale afterwards. The [existing browser assertion](../tests/blog/browser/workflow.spec.ts#L646) failed. A separate database check confirmed that saving Russian preserved the newer English row.

**Implementation.** In [restoreRecovery](../app/admin/_components/blog/form.tsx#L313), obtain current, authenticated article data before calling [mergeBlogRecovery](../lib/blog-recovery.ts#L66). History can supply stale form defaults. Wait for fresh values, edition versions, slug and publication state before merging. Reset the form baseline to that server state, then apply only the recovered changes. Keep the original version for each locally edited edition so a competing edit to that same edition still triggers recovery. If refreshing fails, retain the copy and offer Retry.

- [x] The existing two-tab test passes without weakening the assertion or adding a forced reload. English shows the new title and stays clean. Russian shows the recovered title and remains dirty.
- [x] After Save, both editions are at version 2 in the existing fixture. A competing Russian save still produces a conflict and leaves the recovered text available to copy.
- [x] `a failed refresh keeps the recovery copy and offers Retry` aborts the refresh request, verifies the Retry button and the retained copy, then restores successfully.

### 3. P2 · Resolve a slug locked during recovery

**Reproduce.** In A, change an unpublished article’s slug and text, then go Back. In B, publish the saved article under its original slug. Reopen it in A and restore. The local slug replaces the published slug in a read-only input. Every save attempts a forbidden rename and fails.

**Implementation.** Pass the fresh lock state from item 2 to [the recovery merge](../lib/blog-recovery.ts#L93). When locked, use the published slug for both the form value and `expectedSlug`, clear the slug’s dirty flag and explain why the local rename was skipped. Recover the other edits normally. Keep [the server-side lock](../lib/queries/blog.ts#L185) intact.

- [x] Add unit and browser coverage. The published URL remains unchanged, the read-only slug is correct and Save persists the recovered text privately. The live article remains unchanged until explicit republication. Covered by `reopening a stale rename after another tab published keeps the published slug` and the locked-merge unit cases.
- [x] If the slug is still editable and another tab renamed it, retain the existing stale-edit check. Covered by `a slug renamed in another tab still triggers the stale-edit check after recovery`.

### 4. P3 · Monitor response interruptions

The latest run again logged “The destination stream closed early” with digest `829254711`. Earlier instrumentation below found cancelled prefetches. Keep logging enabled. If a requested page or mutation is interrupted, capture the route, method, timing and completion status without recording private content. Investigate that separately from speculative requests.

**Follow-up review, 17 December 2026.** The stream interruption still appears during browser tests. No failed publication or database inconsistency was observed, and no code change was made; monitoring continues.

### 5. P2 · Keep the server version for identical recovered content

**Follow-up review, 17 December 2026.** When two tabs independently enter the same title, restoring the recovered edition retained its earlier version number, so the next edit reported a false conflict.

**Implementation.** In `mergeBlogRecovery` (`lib/blog-recovery.ts`), when every recovered field of an edition already matches the fresh server edition (for example two tabs typed the same text), the baseline edition and its current server version are kept instead of the older snapshot version. Editions whose recovered content really differs still keep their original version so competing edits still trigger the conflict check.

- [x] Add a regression test for identical edits across tabs: unit `a recovered edition identical to the fresh server content keeps the server version` and browser `restoring identical edits from another tab keeps the server version for later edits`. Both failed first; after the fix the restored editor is clean, and a later summary edit saves at version 3 without a conflict.

## Latest verification and sign-off

| Check                                                                   | Latest result                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js with disposable PostgreSQL 16                                   | 157 passed, no skips (148 before, plus 9 added Node cases)                                                                                                                                                                                           |
| Chrome via Playwright                                                   | 25 passed (23 blog and 2 projects scenario; 16 before, plus 9 added). The previously failing English title assertion, all new recovery cases, the identical-edits regression and both filter-close flash regressions pass                            |
| Production build, TypeScript, ESLint, Prettier and Git whitespace check | Passed                                                                                                                                                                                                                                               |
| Additional Chrome checks                                                | Multi-field, slug-first, both-language, create and rejected-creation recovery, refresh Retry, locked-slug recovery, the unlocked slug stale-edit check, identical edits across tabs and closing filter dropdowns without flashing choices all passed |

Use Node 24 and a disposable PostgreSQL instance. Point both the application database settings and `TEST_DATABASE_URL` to it. Run `pnpm db:migrate:deploy`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:browser`. Record the new totals, including the added regressions. Confirm that no database tests were skipped.

### Implementation checkpoint after the review revisions on 17 December 2026

The six browser regressions for items 1–3 were added first and all seven affected scenarios (the existing two-tab case plus the six new cases) were observed failing against the previous build. After the fixes, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, the production build, all 154 Node tests against a migrated disposable PostgreSQL database and all 22 Playwright Chrome scenarios passed. The follow-up P2 below then added one unit and one browser regression, raising the totals to 155 Node tests and 23 Chrome scenarios. The identical-recovery notification regression and the additional PostgreSQL filter/body regression raised the Node total to 157 without adding another browser scenario.

- Multi-field recovery: the recovery copy now diffs the current form values against the last saved baseline when the author leaves, so the values and their modified fields are captured from one read instead of an earlier effect's dirty list that React Hook Form can mutate in place. The rich-text document and topic list compare as whole values, cleared fields and removed topics stay modified, and fields reverted to their saved content are excluded; two blank bodies compare equal. Only modified fields are merged back, and only editions that actually differ from the fresh baseline advance a version on save.
- Fresh baseline before merging: restoring in edit mode first fetches the authenticated article state (values, edition versions, slug, publication state and lock) through `refreshBlogEditorAction`, which shares `blogEditorState` with the edit page. The fresh values become the form baseline before the recovered fields are applied, untouched translations stay clean against the newer server row and locally edited editions keep their original versions so competing edits still conflict. If refreshing fails, the copy stays and the offer becomes a Retry button.
- Locked slug during recovery: the fresh lock state is passed to `mergeBlogRecovery`. When the article was published while the author was away, the published slug is kept for both the form value and `expectedSlug`, the slug's dirty flag is cleared, the read-only state and an explanation notice are shown, and the recovered text is saved privately without renaming the published URL until explicit republication. When the slug is still editable, the originally expected slug is retained so a rename in another tab still triggers the stale-edit check. The server-side publication lock is unchanged.
- Timing note: the fresh publication state is displayed from the restore response instead of calling `router.refresh()` after restoring, because a pending refresh transition delayed the unmount cleanup and a quick Back/Forward could skip writing the recovery copy. Fresh publication state is dropped when a publish, withdraw or archive action succeeds and the route props refresh.

### Follow-up checkpoint for identical edits across tabs on 17 December 2026

The unit case `a recovered edition identical to the fresh server content keeps the server version` and the browser case `restoring identical edits from another tab keeps the server version for later edits` were added first and both failed against the previous build (the browser case hit the false conflict on the follow-up save). `mergeBlogRecovery` now keeps the fresh server edition and its version when every recovered field of that edition matches the server content, while editions that genuinely differ still keep their original version. After the fix, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, the production build, all 155 Node tests with no skips and all 23 Playwright Chrome scenarios passed. The follow-up notification regression and the additional PostgreSQL filter/body regression brought the Node suite to 157 tests.

### Filter dropdown flash follow-up on 17 December 2026

The frame-sampling browser regressions were added first and both failed against the previous build: applying or clearing resynced the pending choices while Radix kept the list mounted for its exit animation, so a closing frame showed the reverted filter. Disabling only the exit animation on the filter popover content removes the flash while keeping the opening animation and all existing filter behaviour. After the change, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, the production build, all 157 Node tests with no skips and all 25 Playwright Chrome scenarios passed.

## Earlier completed work

### Preserve unsaved edits across browser history

**Reproduced in Chrome at 375 × 812.** Open a saved article from the admin list, edit its RU title, wait for “Unsaved changes”, then use browser Back and Forward. Back opened the list with zero confirmation dialogs. Forward showed the previously saved title. The new text was lost.

The form listens for `beforeunload`. Selected links also invoke `guardNavigation`. Neither protected this client-side history transition.

- [x] Add a Playwright regression for Back and Forward before changing the editor. Verify the actual field values after returning.
- [x] Keep an in-memory recovery copy above the route in the authenticated admin layout. Scope it to the author and post, with a separate key for creation. Retain both editions, the active language, slug and original version information. Offer recovery when navigation cannot be cancelled.
- [x] Keep the existing confirmation for document exits and guarded links. Clear recovery state after successful save, explicit discard or sign-out. Never publish recovered text automatically or replace its original version with a newer server version.
- [x] Test cancelling navigation, intentional discard, switching articles, a competing save in another tab and returning to a new unsaved article. Confirm no private text appears in URLs, logs or another account.

Start with `app/admin/_components/blog/form.tsx`, `editing-context.tsx` in the same folder and `tests/blog/browser/workflow.spec.ts`.

### Fix hydration on direct mobile loads

Direct loads of `/admin/blog` triggered React error 418 (HTML hydration mismatch) at 375 and 767 px. The same direct-load check at 768 and 1280 px did not trigger it. The mobile hook returns false on the server and checks the viewport during the first browser render. The sidebar renders different trees for these states.

- [x] In `app/admin/hooks/use-mobile.ts`, use a consistent server and initial browser snapshot. Read the media query on mount and subscribe to breakpoint changes, or use an external store with a server snapshot. Check `app/admin/_components/ui/sidebar/sidebar.tsx` and its provider.
- [x] Capture Playwright `pageerror` events before navigation on every tab. Hard-load list, create, edit and preview at all four widths. Verify zero hydration errors and working sidebar controls after resizing in both directions.
- [x] Check the shared dashboard and project screens. An additional 418 occurred during the desktop two-tab workflow. Capture the route at error time and investigate separately if it persists.

### Keep language selection and status consistent

For a Russian-only article, the list showed **EN Empty / RU Draft** and Preview opened the correct Russian title. Edit opened **EN Draft** with the empty English panel selected and marked both languages as drafts.

- [x] Pass the selected language through the Edit link using the same fallback as Preview. Honor an explicit language choice, including an empty translation. Initialize the editor per article and preserve a manual tab selection through saves and refreshes.
- [x] Share status rules between the table and editor. Test empty, short body-only, live, withdrawn and revised editions. Distinguish unsaved local edits from saved changes awaiting publication.
- [x] Verify list → Edit → Preview → return for EN-only, RU-only and bilingual posts. Check that opening another article does not inherit the previous article's language by accident.

Start with `lib/blog-edition.ts`, `app/admin/_components/blog/{table,form,editing-context}.tsx` and `app/admin/(home)/blog/edit/[id]/page.tsx`.

### Keep the filter count aligned with the results

Selecting Published and pressing Escape left “Filters (1)” on the unfiltered list. The URL was still `/admin/blog` and the unpublished article remained visible.

- [x] In `app/admin/_components/blog/filters.tsx`, derive the badge from applied URL filters. Keep pending choices inside the popover and discard them on Escape or outside click. Apply commits the selection and resets pagination.
- [x] Verify Escape, outside click, Apply, Reset, search and browser history. The badge, URL and rows must agree after each action.
- [x] Follow-up: the filter dropdown no longer flashes resynced choices when applied or cleared. The pending choices resync in the same commit as the close, so the popover's exit animation is disabled on the filter content (`data-[state=closed]:animate-none!`) in both the blog and projects filters; the opening animation is unchanged. New browser regressions `the filter dropdown closes without flashing resynced choices when applied or cleared` and `the project filter dropdown closes without flashing resynced choices when applied or cleared` record each animation frame and failed before the change.

### Investigate interrupted responses

The stock Chrome run logged “The destination stream closed early” (digest `829254711`). In a separate instrumented run, Chrome aborted several React Server Component requests and the server observed an unfinished preview prefetch. That run did not reproduce the same server error, so the connection remains unconfirmed.

- [x] Correlate timestamps, route, request method, prefetch header, response completion and browser cancellation during rapid save, publish and navigation. Exclude credentials and draft text.
- [x] Compare with a run that waits for each navigation to settle. If only speculative requests are affected, measure before changing prefetch behavior. Treat any interrupted mutation, incomplete requested page or inconsistent saved state as a release blocker. Keep error reporting enabled.

Findings on 17 December 2026, from an instrumented standalone-server run that recorded browser request events with timestamps next to the server output:

- Rapid flow (create, save, concurrent stale publish, publish, 56 rapid public/admin loads while changing viewport and colour scheme, rapid sidebar link switching, Back/Forward). The server logged the stream error 30 times (`The destination stream closed early`, digest `829254711`). The browser cancelled 101 requests; every one was a `GET` fetch with `RSC: 1` and `Next-Router-Prefetch: 1` (a speculative prefetch). No request without the prefetch header failed, nothing was left pending, and all 5 `POST` server actions completed with a 2xx response. The stored state matched the flow exactly: EN draft version 2 published at `sourceDraftVersion` 2, RU draft version 2 still unpublished, the stale tab's publish rejected without writing.
- Settled flow (the same actions with the page allowed to load and settle between steps): zero server stream errors. The only cancellations were two `feed.xml` prefetch fetches. The same final state and the same five successful mutations.
- Conclusion: only speculative prefetches are interrupted when navigation outruns the router; no requested page, mutation or saved state is affected. Prefetch behaviour was not changed, and error reporting stays enabled. No draft text, e-mail or password was recorded by the instrumentation.

### Historical verification baseline

The production build, ESLint, all 136 Node tests with a migrated disposable PostgreSQL 16 database and all four Playwright Chrome scenarios passed. Coverage included private draft denial, concurrent editing, publication and withdrawal, archive and restore, RSS, sitemap, responsive controls and scoped WCAG checks. The extra browser checks above exposed gaps in those assertions.

After the fixes, repeat `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:browser` with the application and `TEST_DATABASE_URL` pointing to the same disposable database. Confirm no skipped database cases. Full keyboard review, 200% zoom, Lighthouse and other browser engines remain unverified in this review.

### Earlier implementation checkpoint on 17 December 2026

The P1, P2 and P3 items above are implemented and their checkboxes are marked. `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, the production build, all 142 Node tests against a migrated disposable PostgreSQL database and all 14 Playwright Chrome scenarios passed.

- Unsaved edits: the authenticated admin layout keeps an author-scoped, article-scoped (or `create`) recovery copy in memory. Browser history stores the copy on leaving and the editor offers Restore or Discard on return; saves, explicit discards, creation and sign-out clear it, and restored edits stay unsaved so they are saved and published only through the normal reviewed actions and original draft versions. While the offer is undecided the editor, Save, Publish and the article actions are disabled and a forced submit is rejected, so the copy cannot be dropped without an explicit choice.
- Navigation guards: the sidebar, account and preview links use Next.js `onNavigate`, which runs only for same-tab client-side navigation, so Cmd/Ctrl-click new-tab previews never ask or record a discard. The discard confirmation is consumed on every leave, cleared when the editor becomes dirty again and cleared when a guard runs with nothing dirty.
- Projects filters use the same popover, badge, pending-choice and URL rules as the blog list (`countProjectFilters`, `projectStatusOptions`, `getProjectsHref` in `lib/validations/admin/project/filters.ts`).
- Hydration: `useIsMobile` uses `useSyncExternalStore` with a desktop server snapshot. Reverting the hook reproduced the React hydration error at 375 px through `pageerror`; with the fix the hard-load test at 375, 767, 768 and 1280 px reports none.
- Language and status: the list passes the same language to Preview and Edit, the editor holds its tab per article, and the table, editor and tests share `getBlogEditionState`/`adminBlogLocale` from `lib/blog-edition.ts`. The editor shows `Empty`, `Draft`, `Live` or `Withdrawn` plus `Unpublished changes` (saved) and `Unsaved edits` (local).
- Filters: the badge counts the applied URL filters only; pending choices live in the popover and are discarded on Escape or outside click; Apply commits and resets pagination.
