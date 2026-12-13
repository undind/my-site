# Blog implementation plan

**Build a bilingual technical blog inside the existing site.** A reader should be able to scan recent writing, open a fast, legible article and switch languages when a translation is available. The author should be able to revise a live article privately, preview it and publish each language independently.

Start with a single author, one stable slug per article and a text-first archive. These are proposed defaults. The first release needs no external CMS, new design system, image hosting contract or search service.

## What exists today

| Location                                                                            | Finding                                                                                                        | Action                                                                                                                          |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `app/[lang]/(home)/blog/page.tsx` and `blog/[slug]/page.tsx`                        | Both show “Blog” and a priority-loaded `hero-bg.svg`. Any nonempty slug renders the placeholder.               | Keep the routes. Replace the bodies and resolve missing articles with the localized not-found page.                             |
| `app/[lang]/dictionaries/{en,ru}.json`                                              | Navigation is translated. Both `meta.blog` entries describe Contacts.                                          | Correct the titles and descriptions. Add labels for dates, language, reading time, pagination, links, empty results and errors. |
| `app/admin/(home)/blog/page.tsx` and `app/admin/_components/dashboard/articles.tsx` | The sidebar links to an empty container. The dashboard hardcodes a draft count.                                | Build the editorial screens and derive counts from the database, including zero.                                                |
| `prisma/schema.prisma` and `app/sitemap.ts`                                         | The schema has projects and tags but no article model. Both blog indexes are already in the sitemap.           | Add blog tables and published article URLs. Preserve all existing sitemap entries.                                              |
| [Projects plan](./projects-plan.md) and [image plan](./project-images-plan.md)      | The workspace already has Tiptap, bilingual inputs, image keys, authenticated actions and publication queries. | Reuse editor controls and styling. Keep article publication rules separate so a draft cannot overwrite live copy.               |

## Reader experience and styling

Use the existing public layout, sticky navigation, footer, theme switcher and language switcher. Keep Radix Themes for structure, Tailwind for spacing and a CSS module for article typography. Use `app/[lang]/(home)/home.css` as the source for colors and fonts.

### Archive at `/[lang]/blog`

- Keep `Container size="4" px="4"`, the 1280px outer limit, `py-32 md:py-42` and a size-9 heading. Localize the heading as **Blog** or **Блог**. Keep the existing code graphic as quiet header decoration with empty alt text and ordinary loading. Respect reduced motion.
- Use a vertical list with thin `--color-dark` dividers. On desktop, give dates and reading times a narrow left column and let the headline, two- or three-line summary and topic labels occupy the wider column. Stack metadata above the headline below Radix `md` (1024px). Avoid fixed heights so Russian copy can wrap.
- Use Inter for prose and Geist Mono for dates, reading time and tags. Give each headline one descriptive link with a visible keyboard focus ring. Keep topic links outside it. Use the existing tag shape with a blog-specific text color token.
- **Check contrast before reusing gold text.** The current `#cda44f` on `#fafafa` measures about 2.23:1. Try `#785719` in light mode for small labels, giving 6.33:1 on the page and 5.70:1 on the tag background. Keep the original gold in dark mode. Verify normal text against the [WCAG AA contrast threshold](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) in both themes.
- Start with eight posts per page, ordered by publication date descending with an ID tie-breaker. Use ordinary Previous and Next links and `?page=2`. Omit page one from generated URLs. Show a short localized empty state before the first publication. Show a retry action on database errors.

### Article at `/[lang]/blog/[slug]`

Center a reading column of about 68 characters within the same container. Show a back link, one H1, summary, author, publication date, optional revision date, estimated reading time and topics. Use an optional cover only when it contributes to the story. Finish with a link back to the archive and, when available, the next published article in the same language.

Use 17–18px body text with roughly 1.7 line height, clear H2/H3 spacing, underlined links, indented lists and a gold rule for quotes. Give section headings stable IDs and scroll margins above the 76px navbar. Let code blocks scroll horizontally within the column. Wrap long prose URLs. Render a table of contents only for articles with enough headings to make it useful, initially four H2s. Keep it in normal document flow on small screens.

### RU and EN behavior

Show only published editions in the requested language, with a link to the other archive if the current one is empty. Format dates using `Intl.DateTimeFormat` with an explicit site timezone and semantic `<time>`. Calculate reading time from the displayed edition’s plain text and localize the unit.

Keep the same slug in both languages. If a reader requests a missing translation and the other edition is public, temporarily redirect to that edition. If neither is public, return 404. Modify the shared language switcher on blog details to indicate unavailable translations and avoid a switch that silently bounces back. Keep the rest of the site’s switcher behavior intact. On the archive, reset pagination when switching languages because the page counts can differ.

## Data and publishing

Use the existing PostgreSQL and Prisma setup. Make the first migration additive. The following model separates editable work from what readers can see.

| Proposed model    | Fields and constraints                                                                                                                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BlogPost`        | ID, unique slug, author ID, creation time, first publication time and nullable archive time. Lock the slug after first publication. Use the site’s public author name, never an account email.                       |
| `BlogDraft`       | Unique `(postId, locale)`, editable content, integer version and last save time. Allow incomplete drafts. Support only `en` and `ru`.                                                                                |
| `BlogPublication` | Unique `(postId, locale)`, complete snapshot of published content, source draft version, first publication date, last published change and nullable withdrawal time. Index locale, visibility and publication order. |

Both edition tables hold title, summary, rich body, cover key, alt text, SEO title, SEO description and topic labels. Snapshot all reader-visible fields, including topics and cover, on publish. For the first release, use a small controlled list of stable topic keys with translated labels in the dictionaries. Project tag deletion currently checks project usage only. Avoid coupling the two until shared tag ownership and deletion rules are defined.

1. **Save draft.** Authenticate every read and action with the existing Better Auth helpers. Validate input with Zod, check ownership and condition the update on the submitted version. Increment it on success. A stale tab must offer reload or copy recovery without discarding the editor’s text.
2. **Preview.** Render the saved draft through the same article component as the public route. Keep preview inside authenticated admin routes, private, uncached and excluded from indexing. Display the language and whether the preview differs from live content.
3. **Publish.** Require a meaningful title, summary and body. Validate links, headings, media references and alt text. In one transaction check the reviewed draft version, write the publication snapshot and lock the slug. Keep the first publication date on edits. Set the revision date only when published content changes. Republishing the same version should be safe.
4. **Withdraw or archive.** Withdraw a single edition independently. Archive the parent and mark both editions withdrawn in one transaction. Preserve drafts and dates. Require an explicit publication step to restore public visibility after archival. Confirm destructive actions and defer permanent deletion until retention requirements are clear.

## Implementation and tool choices

### Editorial interface

- Extend `app/admin/constants/routes.ts` with create, edit and preview routes under `/admin/blog`. Implement the table, status and language filters, title search, pagination and edit links using existing admin components. Show a separate “Unpublished changes” indicator when the draft version exceeds the published version. Define dashboard counts by distinct post, with drafts counted only when no edition is live.
- Use React Hook Form, Zod and Radix controls with independent RU/EN panels. Keep inactive edits and undo history when switching panels. Begin with explicit Save draft, Preview and Publish actions and an unsaved-changes warning. Add autosave only after conflict and recovery tests pass.
- Extract reusable controls from `app/admin/_components/projects/description-editor.tsx`. Parameterize IDs, labels and extensions. Keep the [Tiptap editor](https://tiptap.dev/docs/editor/getting-started/install/nextjs) in admin with `immediatelyRender: false`. Preserve the existing projects editor’s saved format and validation. Run its tests after extraction.

### Article content and media

Use [Tiptap JSON](https://tiptap.dev/docs/guides/output-json-html) for new article bodies in Prisma `Json` columns, with a format version. Structured nodes make headings, code languages, image references and reading-time extraction predictable. Keep the project HTML renderer intact. Avoid executing author-provided MDX or scripts.

Validate the document on the server against a fixed set of nodes and marks. Limit payload size, nesting and node count. Render known nodes as React elements in a server component. Preserve ordered-list starts, code whitespace and inline emphasis. Generate stable, unique heading anchors for Cyrillic and Latin titles. Allow only approved link schemes and internal paths. Reject unsupported nodes on publication with an actionable error. Keep preview and live rendering identical.

Start with plain `pre/code` blocks and a keyboard-accessible copy action. For code-heavy articles, pilot [Shiki](https://shiki.style/guide/best-performance) on the server with only the needed grammars, light/dark themes and a plain-text fallback. Keep highlighting libraries out of the reader bundle.

Reuse the image plan’s resolver pattern with a separate blog catalog. Use local static imports and `next/image` initially. Reserve dimensions, supply accurate `sizes`, keep diagrams uncropped and require localized descriptions for meaningful images. Store asset keys in article nodes. Bundled files are public even if the draft is private. Keep confidential sources out of the bundle. Add CDN delivery or uploads only when publishing volume warrants it.

### Public reads, discovery and operations

- Put server-only queries in `lib/queries/public-blog.ts` and admin queries in `lib/queries/blog.ts`. Use a single visibility predicate across the archive, detail, related articles, metadata, feeds and sitemap. Require an unarchived parent and a publication with no withdrawal date. Exclude draft bodies from all public reads. Select only summaries for lists.
- Follow the installed Next.js conventions for awaited `params` and `searchParams`, locale validation and [request-time database reads](https://nextjs.org/docs/app/api-reference/functions/connection). Keep database access out of Docker builds. Share the detail lookup between the page and metadata with React `cache`. Start without persistent page caching. On publication changes refresh affected admin, archive, article and discovery paths in both locales. Revisit caching after measuring query latency.
- Generate absolute canonical URLs with `lib/site-url.ts` and runtime `SITE_URL`. Give each valid archive page its own canonical URL. Emit reciprocal language alternates only for live editions. Set article-specific Open Graph and social metadata. Add [BlogPosting structured data](https://developers.google.com/search/docs/appearance/structured-data/article) from visible fields and follow [Next.js JSON-LD escaping guidance](https://nextjs.org/docs/app/guides/json-ld).
- Extend `app/sitemap.ts` with published editions and their public revision dates. Add a localized RSS feed at `/[lang]/blog/feed.xml` with escaped summaries, stable item identifiers and absolute URLs. Link it from the index. Validate locale explicitly since `proxy.ts` skips file extensions. A blog query failure must leave existing project sitemap entries intact.
- Log failed saves, publication errors and database outages without recording private draft text. Distinguish an unavailable database from a missing article. Preserve a safe rollback by retaining the additive tables and disabling new publishing actions if necessary.

## Delivery order and release checks

| Milestone                | Work                                                                          | Acceptance check                                                                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Publishing foundation | Schema, migrations, validation, public queries and test fixtures              | A draft is invisible everywhere. A change to a published draft leaves the live version unchanged. Publishing one locale never publishes the other.                                 |
| 2. Admin workflow        | Table, editor, preview, publication actions and dashboard                     | Create an English draft, add Russian copy, publish independently, edit in two tabs, recover a conflict and withdraw one edition. Anonymous preview requests fail.                  |
| 3. Public experience     | Archive, article template, navigation, dictionaries, cover and code rendering | Verify both themes and languages, long titles, missing translations, empty results, out-of-range pagination, unknown slugs and database outages.                                   |
| 4. Discovery and launch  | Metadata, sitemap, RSS, accessibility and performance review                  | Validate canonical and alternate links, parse RSS and JSON-LD, and verify withdrawn content disappears on fresh requests. Publish one reviewed article before announcing the blog. |

Run `pnpm db:generate`, `pnpm exec prisma validate`, `pnpm typecheck`, `pnpm lint`, `node --import tsx --test tests/*.test.ts` and `pnpm build` on Node 24. Rehearse migrations against a disposable PostgreSQL database and test the standalone runtime. Record pre-existing failures separately. The previous review found obsolete back-link props in the project preview. Verify that baseline before extracting shared controls.

Add Node tests for document validation, locale behavior, slug stability and visibility. Use database integration tests for concurrent publishing and rollback. Add Playwright checks at 375, 768, 1024 and 1440px with keyboard navigation, 200% zoom, reduced motion and both themes. Run axe and manually inspect heading order, focus, contrast and long code blocks. Compare production Lighthouse results before and after adding covers or highlighting. Verify the reader pages ship no editor code.

Defer full-text search, comments, newsletters, scheduled publishing and collaboration. Revisit search first when readers have enough articles to need it. Start with PostgreSQL and separate English and Russian search configurations before introducing another service.
