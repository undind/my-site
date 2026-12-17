# Admin authorization review and implementation plan

**Decision to make first** — Who can manage projects and tags? Today any authenticated account passes the project and tag actions’ access check. Blog operations additionally enforce authorship. For the single-author site described in the [blog plan](./blog-plan.md), start with an explicit list of trusted administrator IDs. Keep blog ownership checks even for administrators.

**Scope** — Repository review of the Next.js App Router application, Better Auth 1.7.6, Prisma models, account provisioning and existing tests. The findings below distinguish observed behavior from risks that depend on deployment or the intended account model. No production accounts, cookies, database contents, network controls or live services were inspected. The [media plan](./s3-media-plan.md#security-review) describes future endpoints.

## What works today

- `lib/auth.ts` configures email and password sign-in, disables public sign-up and uses the Prisma adapter. The client and Next.js handler agree on `/api/admin/auth`. The login form gives a generic credentials error.
- `app/admin/(home)/layout.tsx` checks the session. All six blog actions and five project and tag actions also call `requireAuth()` independently. `proxy.ts` handles localization and excludes admin and API routes. Keep authorization close to the data, as recommended by the [Next.js data security guide](https://nextjs.org/docs/app/guides/data-security).
- `lib/queries/blog.ts` derives the author from the session, scopes reads and counts by author, and locks the owned parent before modifying an existing post. Preserve these checks, version checks and publication snapshots. Public queries in `lib/queries/public-blog.ts` and `lib/queries/public-projects.ts` apply visibility rules separately.
- The account form requests revocation of other sessions on password change. Draft recovery in `app/admin/_components/blog/editing-context.tsx` includes the author ID in its scope. Keep both behaviors.

## Findings in priority order

Priority reflects rollout order and potential impact. **P1** covers access and revocation decisions to settle before expanding privileged access or enabling uploads. **P2** covers hardening and operational reliability. The provisioning issue also blocks a fresh installation.

### P1 · Project and tag permissions are implicit

**Evidence.** `prisma/schema.prisma` includes `BlogPost.authorId`, while `Project` has no owner and `User` has no administrative role. In `app/admin/(home)/projects/_actions/action.ts` and `_actions/tags.ts`, the shared guard checks for a session. The same policy governs drafts, publication, deletion and global tags.

**Impact.** This matches an installation where every account is a trusted site administrator. If a separate author account is added, it receives the same project privileges. The repository does not establish how many production accounts exist. No anonymous project write was demonstrated.

**Change.** Define a server-only policy for admin entry and project management. For this site, require membership in a server-managed `ADMIN_USER_IDS` list using stable user IDs. Never accept access levels from profile fields, request bodies or client state. If the list is missing, deny privileged access and report the configuration problem. Defer a role table until delegated access is needed. A project owner column is optional for a shared portfolio.

### P1 · Revocation and session caching have different timing

**Evidence.** `lib/auth.ts` sets `session.cookieCache.maxAge` to 300 seconds. `lib/auth-server.ts` uses the ordinary session lookup. `app/api/admin/users/route.ts` does its own lookup and currently returns an empty list to signed-in callers. The installed library supports [bypassing the cookie cache](https://better-auth.com/docs/concepts/session-management).

**Impact.** After server-side revocation, a previously cached session can remain accepted until its cache expires. This matters for remote sign-out, account removal and password changes. A successful local logout that clears browser cookies is a different case. The timing has not been measured in this deployment.

**Change.** Prefer disabling the cookie cache for this low-volume admin site. If retained, require `query: { disableCookieCache: true }` for privileged operations, private reads and the admin entry check. Resolve administrator membership on the server for each request. Use the same session semantics on the login page and protected pages to prevent redirect loops. On a database outage return a controlled unavailable response and deny the operation. Never fall back to a previously cached authorization decision.

### P1 · Data access depends on the caller in several places

**Evidence.** The project actions authenticate, but `createProject`, `updateProject` and `deleteProject` in `lib/queries/projects.ts` rely on the caller. `lib/queries/tag.ts` reads tags and counts including unpublished projects without an internal access check. The project creation page calls `getTags()` under the protected layout. Tag actions write through Prisma directly, alongside separate helpers. These are inconsistent enforcement points. An internal helper without a check does not by itself prove public exposure.

**Change.** Put project and tag reads, counts, previews, mutations and status transitions behind the same server-only policy. Consolidate the duplicate tag write paths. Require the policy at each protected operation and keep entry-point checks for early rejection. Resolve identity from the request on the server. Keep public projections separate. Remove the empty users route if unused or give it an explicit administrator policy and minimal response before adding user data. Follow [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

### Provisioning · The first-admin seed conflicts with disabled registration

**Evidence.** `prisma/seed.ts` calls `auth.api.signUpEmail` when the configured email is absent. `lib/auth.ts` disables email sign-up. The installed handler in `node_modules/better-auth/dist/api/routes/sign-up.mjs` checks that setting before account creation. The existing-user branch returns early. This is a source-level configuration conflict. No seed was run against a database.

**Change.** Keep public registration disabled. Provide an operator-only bootstrap command outside the web runtime using a dedicated provisioning configuration and the library’s supported password handling. Separate account creation from approving its ID. Require explicit review of an existing account before granting access. Never silently promote an email match. Use short-lived provisioning secrets and redact output. Document first setup, recovery and removal of the last administrator.

### P2 · Session persistence, account changes and logout need explicit outcomes

- `app/admin/_components/LoginForm.tsx` always requests `rememberMe: true`. Default to a browser session and make persistence an explicit choice on a trusted device. Document idle and maximum session lifetimes and require recent authentication for sensitive account changes.
- `app/admin/_components/sidebar/logout-btn.tsx` awaits sign-out without checking a returned error. Handle returned errors and exceptions, distinguish an unconfirmed logout, allow retry and clear private UI state on success. Preserve the unsaved-work warning. Verify back navigation and another open tab after logout.
- `app/admin/_components/account/Form.tsx` requests `revokeOtherSessions: true`. Define this as a server-enforced policy if mandatory. Verify the library-managed account endpoints separately from application Server Actions. Keep account self-service limited to the session identity. Distinguish partial profile-save success from a failed password change.

### P2 · Authentication safeguards and operational visibility

- The application has password sign-in with an 8–128 character policy. Offer MFA for administrators with documented recovery, protect recovery codes and align server validation, provisioning and `lib/validations/admin/account.ts`. Preserve generic login failures and password-manager support.
- Better Auth’s installed `dist/context/create-context.mjs` enables rate limiting by default in production and defaults to memory here. Verify this in the deployed topology before choosing shared storage. Ensure the trusted proxy sets the client address consistently, strips untrusted forwarding headers and preserves the canonical HTTPS origin. Confirm Secure, HttpOnly and SameSite cookie settings, trusted origins and private response cache headers in staging.
- Project and tag actions log raw errors. Replace those logs with structured, redacted events. Record sign-in outcomes, access denials, revocation, password changes, grants and destructive changes with timestamp, request ID, operation, outcome and minimal internal IDs. Exclude credentials, cookies, tokens, draft text and raw request bodies. Restrict log access and define retention.

## Proposed access policy

This is a conservative default for the current single-author site. An authenticated account outside the administrator list receives no editorial access until explicitly granted. Review existing legitimate users before enforcing this change.

| Resource or operation                                     | Anonymous          | Signed in, no admin grant | Approved administrator                                                    |
| --------------------------------------------------------- | ------------------ | ------------------------- | ------------------------------------------------------------------------- |
| Published articles and projects                           | Public projections | Public projections        | Public projections                                                        |
| Sign out and manage own session                           | No active session  | Own session               | Own session                                                               |
| Dashboard, project drafts, tag counts and project changes | Deny               | Deny                      | Allow                                                                     |
| Blog drafts, previews, publish, withdraw and archive      | Deny               | Deny                      | Own posts only                                                            |
| Other users’ accounts and grants                          | Deny               | Deny                      | Separate operator process                                                 |
| Future private media                                      | Deny               | Deny                      | Current parent rights or own new upload, with separate publication checks |

Use one server-only session reader with wrappers appropriate to each caller. Redirect signed-out page requests to `/admin`. Give signed-in users without access a clear denial and sign-out option. APIs should return 401 for a missing session and 403 for insufficient permission. Return a consistent missing-resource result for foreign private records. Keep authentication redirects outside broad error handlers. Do not cache user-specific results across requests.

## Implementation roadmap

| Phase                                         | Deliverable                                                                                                                                                                            | Acceptance check                                                                                                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Preserve access and establish the baseline | Inventory intended operators privately. Fix provisioning and document how to approve a stable ID. Add isolated administrator, second author and unapproved fixtures.                   | An empty test database can be initialized twice without duplicates or privilege changes. Public registration remains closed. A verified operator can recover access.      |
| 2. Centralize policy and session freshness    | Update `lib/auth-server.ts`, `lib/auth.ts`, admin entry, layout, sidebar and API responses. Cover active, revoked and unavailable session outcomes.                                    | Revocation or grant removal takes effect on the next protected request. No redirect loop, stale authorization or private response on failure.                             |
| 3. Enforce data permissions                   | Apply the policy to blog, project and tag operations including previews, counts and dashboard widgets. Preserve author filters. Resolve the users placeholder and update test doubles. | Every denied operation leaves the database unchanged. An approved second administrator cannot access the first author’s drafts. Public pages and both locales still work. |
| 4. Harden the account lifecycle               | Implement persistence choice, logout error handling, password and MFA policy, recovery, rate-limit verification and redacted events.                                                   | Two independent sessions demonstrate password-change revocation. Failed logout is visible. Recovery works without public registration. Logs contain no secrets.           |
| 5. Stage and release                          | Verify the production-shaped standalone build behind the intended proxy. Configure grants before switching the application. Apply the same policy to future media endpoints.           | Complete the test matrix below, verify operator access and monitor unexpected denials, redirect loops, session errors and query latency.                                  |

**Rollback.** Keep the previous application image and reviewed grant configuration. If access fails, restrict admin traffic during recovery, restore the verified operator grant and retest. Preserve revocations and closed registration. Avoid rolling back to a session-only policy while less-trusted accounts exist.

## Verification record and pending tests

**Executed locally.** Codebase Memory identified 26 direct callers of `requireAuth()`. Source review also covered direct session reads and the Better Auth handler. On Node 24, the focused run passed 54 tests across seven files. The full blog unit suite then passed all 135 tests, including those 54, with zero failures or skips.

```bash
rtk node --import tsx --test tests/blog/editorial/{queries,preview,recovery}.test.ts tests/blog/publishing/{actions,lifecycle,publish,save}.test.ts
rtk node --import tsx --test 'tests/blog/{content,discovery,editorial,publishing,reader}/*.test.ts'
```

These tests cover blog ownership, anonymous rejection, previews, recovery and publication behavior using test doubles. They do not establish real cookie handling, production access policy or end-to-end session revocation.

**Pending implementation checks**

- [ ] Add policy unit tests for each matrix cell. Cover missing configuration, revoked grants, foreign ownership and session-store failure. Keep the public and private query contracts distinct.
- [ ] Run real Better Auth and PostgreSQL integration tests on a migrated disposable database. Cover initial provisioning, disabled registration, signed-out access, owner isolation, role removal and two-session revocation. Verify database state after every denied action.
- [ ] Extend Playwright coverage using `tests/helpers/browser-session.ts`. Test sign-in through the UI as well as fixture-based login, account changes, logout success and failure, multiple tabs, unsaved drafts, previews and account switching. Check the browser console, failed requests and private response headers.
- [ ] Follow the repository test setup with Node 24. Point application database settings and `TEST_DATABASE_URL` at the same disposable database. Run `pnpm db:generate`, `pnpm db:migrate:deploy`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:postgres`, then `pnpm build` before `pnpm test:browser`.
