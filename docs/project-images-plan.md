# Project images and CDN delivery

This is the media workstream for the [projects section plan](./projects-plan.md). The homepage, index, details and admin preview should all resolve the **same cover key**. A change of CDN host should require one configuration change, with no edits to project records.

## Recommendation

Start with bundled covers and a shared resolver. Pilot **Cloudflare R2 with a custom CDN hostname** for one approved project. Pre-generate a small set of display sizes with Sharp and serve them directly from the CDN. This suits infrequent portfolio updates and keeps image processing off the request path. Add editor uploads separately if the publishing workflow needs them.

| Option                                          | Suitable when                                                          | Trade-off                                                                                                                                                                                             |
| ----------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local static imports + `next/image`             | Three approved covers can ship with the application                    | Lowest setup cost. New files require deployment and the app serves optimized images. Keep this for local development and the first release.                                                           |
| S3-compatible storage + CDN + prebuilt variants | Stable layouts, repeat views and independent asset releases            | Recommended pilot. Adds storage, DNS and a small preparation step. The browser requests the final file from the edge.                                                                                 |
| Managed image transformations                   | Many crops, formats or user uploads make variant generation burdensome | Reassess a managed image CDN with a per-image [Next.js loader](https://nextjs.org/docs/app/api-reference/components/image#loader). Check transformation limits, regional availability and cost first. |

Confirm domain control, reachability from the audience’s networks, expected transfer and monthly cost before committing to a provider. [R2 custom domains](https://developers.cloudflare.com/r2/buckets/public-buckets/) require the domain’s zone in the same Cloudflare account. If that is unsuitable, keep local delivery or use an existing S3-compatible store and CDN with the same file layout. The repository provides no evidence of an existing CDN account.

## Release A — define the image contract

Use the existing nullable `Project.coverImage` as a logical reference. Examples are `bundled/perfect-panel` and `media/<uuid>`. Keep these keys independent of mutable project slugs. Store neither hostnames nor signed URLs. Audit existing values first. Map recognized legacy paths explicitly, report unknown strings, and preserve them on unrelated edits. Unknown keys resolve to a themed placeholder without a network request.

| Proposed location                                         | Responsibility                                                                                                                                        |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/[lang]/(home)/_assets/projects/`                     | Reviewed, public-safe PNG masters for the bundled covers only                                                                                         |
| `lib/project-media/catalog.ts`                            | Server-side static imports and approved CDN asset manifests. Start with a typed file for the pilot.                                                   |
| `lib/project-media/resolve.ts`                            | Resolve a key to a bundled import, a set of trusted public URLs with dimensions, or a missing state. Expose a stable social-preview URL too.          |
| `lib/project-media/validation.ts`                         | Validate key syntax and form input. Confirm membership and permission on the server. Keep server secrets and the full catalog out of the client form. |
| `app/[lang]/(home)/_components/projects/ProjectCover.tsx` | Shared frame, alt text, responsive source selection and error fallback. Accept resolved data and placement, independent of provider.                  |
| `scripts/project-images.ts`                               | Prepare, verify and optionally upload variants. Default to a dry run. Print the manifest and previous key for rollback.                               |

In the admin form, offer a labeled picker, preview and clear action. Pass serializable options from the server. On update, omit an unchanged field from the form payload, allow omission in the edit schema and leave it out of the Prisma update. Remove the action’s missing-to-empty default. Explicit removal and empty creation both persist `null`. Reject arbitrary URLs, paths and unapproved keys in both authenticated actions.

### Prepare three distinct covers

| Legacy link | Project       | Suggested screen                                    |
| ----------- | ------------- | --------------------------------------------------- |
| `1`         | Perfect Panel | Site builder with an editing panel and live preview |
| `2`         | Pampadu       | Insurance dashboard with a tariff chart and filters |
| `3`         | Mission-CRM   | Customer list with a filter and detail panel        |

Capture approved demo data using [Playwright element screenshots](https://playwright.dev/docs/screenshots#element-screenshot) where possible. Remove private names, account details, tokens and internal URLs before committing or uploading. For restricted work, use a labeled mockup or the fallback. Frame one workflow at **1600 × 1000** for the current 8:5 ratio. Check readability at phone width. Avoid upscaling small originals. Keep unreviewed sources outside the repository and public bucket.

## Release B — render across the site

1. Replace card and article uses of `/hero-bg.svg` with the resolved cover. Keep the heading decoration separate with `alt=""` and remove its preload and high priority. Use [static imports](https://nextjs.org/docs/app/getting-started/images#local-images) and `next/image` with `fill` for the bundled branch. Keep the default WebP negotiation.
2. Reserve a relative 8:5 frame with the current rounded border and `object-fit: contain`. Cap stacked and detail images at 800 CSS pixels. Give desktop image and text equal shares after the gap. Radix `md` starts at 1024px. With 16px side padding, a 48px gap and the 1280px inner limit from `home.css`, a desktop cover tops out at 616px. Verify these proposed [`sizes`](https://nextjs.org/docs/app/api-reference/components/image#sizes) against measured widths.

   | Placement            | `sizes`                                                                                                          |
   | -------------------- | ---------------------------------------------------------------------------------------------------------------- |
   | Listing and homepage | `(min-width: 1312px) 616px, (min-width: 1024px) calc(50vw - 40px), (min-width: 832px) 800px, calc(100vw - 32px)` |
   | Detail               | `(min-width: 832px) 800px, calc(100vw - 32px)`                                                                   |

3. Keep below-the-fold images lazy, including homepage rows. Test eager loading for a visible first cover. Reserve [preload](https://nextjs.org/docs/app/api-reference/components/image#preload) for a confirmed Largest Contentful Paint (LCP) image if early discovery helps. Follow the installed 16.3.3 guide and use it alone, without `loading` or `fetchPriority`. Avoid deprecated `priority`.
4. Apply the [W3C alt decision tree](https://www.w3.org/WAI/tutorials/images/decision-tree/). Use `alt=""` for redundant thumbnails. Describe meaningful screenshots in the project’s localized `coverAlt` field and review it when replacing a cover. Preserve the visible title and link when an image fails. Isolate `onError` in a small client component. Reset failures when the key changes and stop after one fallback.

## Release C — pilot direct CDN delivery

**Data flow**

```text
Reviewed source → Sharp → sized files → public delivery bucket → CDN → browser
Project.coverImage → server resolver → trusted responsive URLs → ProjectCover
```

1. Create a delivery bucket for approved public variants only. Attach an HTTPS hostname such as `media.example.com` and disable `r2.dev`. Keep private sources and draft previews in a separate private bucket if needed. A path prefix alone does not provide privacy in a public bucket.
2. Use [Sharp](https://sharp.pixelplumbing.com/api-output/#keepmetadata) to normalize orientation, strip metadata and export WebP widths of 400, 640, 800, 1280 and 1600px. Generate a JPEG fallback and social preview. Record actual dimensions and bytes. Use `projects/<uuid>/<revision>/<width>.webp` and `preview.jpg` under the same prefix. Derive the revision from source content and the transformation settings. Each replacement gets a new immutable asset key. Never overwrite a published file.
3. Upload with the [S3-compatible SDK](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/). Add `sharp` and `@aws-sdk/client-s3` directly when the script is implemented. Use limited credentials in the release job only. Set correct content types and long-lived caching for immutable public files. Start with `Cache-Control: public, max-age=86400, s-maxage=31536000` and check [CDN cache behavior](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/) against the actual rules. Keep errors short-lived.
4. Verify all objects before registering the new manifest and selecting the key. Resolve URLs from a validated HTTPS `PROJECT_MEDIA_ORIGIN` supplied to the server at runtime through Compose. Reject credentials, unexpected hosts, query strings and path traversal. The public origin is safe to render. Store bucket names, S3 endpoint and access credentials separately in the job’s secret store. Do not bake credentials into Docker layers or `NEXT_PUBLIC_*`.
5. In the CDN branch, use [`<picture>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/picture) with a WebP `srcSet` listing actual widths, the same `sizes` and a dimensioned JPEG fallback. The browser should hit the media host directly. This avoids a second resize through `/_next/image`. Keep the default Next.js loader for other images. No global loader or `remotePatterns` change is needed for direct delivery. If using the Next optimizer for remote originals instead, restrict [`remotePatterns`](https://nextjs.org/docs/app/api-reference/components/image#remotepatterns) to the exact HTTPS host, empty port and search, and `/projects/**`.
6. Compare one migrated cover with its bundled version. Run five cold and five warm tests per version with the same viewport and throttling. Record median LCP, transferred bytes, cache status and origin requests. Check reachability from target regions and estimate monthly cost from stored bytes, reads, writes and delivery. Keep local delivery if the pilot has regional failures, consistently worsens LCP or offers no measurable benefit in delivery or publishing. Retain the prior key and files for rollback. For a provider move, copy and verify the same paths before switching the origin.

**Example resolution.** A database key of `media/550e8400-e29b-41d4-a716-446655440000` selects a manifest with revision `a31f09`. The 640px candidate becomes `https://media.example.com/projects/550e8400-e29b-41d4-a716-446655440000/a31f09/640.webp`. Only the resolver combines these values. If the origin is missing or invalid, disable CDN selection in admin and use the registered bundled fallback or the placeholder.

## Release D — optional uploads from admin

Add this only when editors need to introduce new assets without a deployment. Move CDN manifests into a `ProjectAsset` table with ID, owner, state, revision, variants, dimensions and timestamps. Keep the same `media/<uuid>` references and resolver. Retain the bundled registry.

1. Add an authenticated Node Route Handler under `app/api/admin/project-images/`. Keep file bytes separate from project Server Actions, which have a [default 1 MB limit](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions#bodysizelimit). Check session, origin and ownership. Rate-limit writes. Start with one JPEG, PNG or WebP of up to 5 MiB and 20 megapixels. Enforce byte limits at ingress and while reading. Verify type by decoding, reject SVG, animated or malformed data, and re-encode with [pixel limits](https://sharp.pixelplumbing.com/api-constructor/). Follow the [OWASP upload checklist](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
2. Generate IDs on the server and stage uploads privately. Serve draft previews through an authenticated, non-cacheable endpoint. Show progress, validation errors, retry, replace and remove actions. Send only the selected ID with project form data. Use scoped runtime credentials for this stage. Never write persistent media into the standalone container.
3. Require explicit public release of reviewed assets. Copy only approved derivatives to the delivery bucket and verify them before marking the asset ready. Require a ready asset for a published project with a cover. Keep the previous assignment until the database update succeeds. Retry failed copies safely and reconcile orphan files after failed saves.
4. Expire abandoned staging objects with a [lifecycle rule](https://developers.cloudflare.com/r2/buckets/object-lifecycles/). Remove old published files only after checking references and the rollback window. Unpublishing a project hides its page but previously public files can remain accessible. For urgent removal, delete all affected variants at origin and [purge their CDN URLs](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/). Previously downloaded copies cannot be recalled.

## Acceptance checks

- [ ] In both languages and themes, inspect 375, 1023, 1024 and 1440px widths at 1× and 2×. Verify distinct covers, matching details, readable crops, keyboard access and no cover-induced layout shift.
- [ ] Test absent and unknown keys, a blocked request and a CDN outage. Fallbacks keep the frame stable and do not loop. Verify create, replace, clear and an unrelated edit of a legacy record.
- [ ] Compare production builds with DevTools and Lighthouse under identical throttling. Inspect `currentSrc`, byte sizes, LCP and layout shifts. Smoke-test the standalone build with cold and warm local optimizer requests.
- [ ] Confirm direct CDN requests, a repeat cache hit for a cacheable file, a new URL after replacement and a working rollback. Verify no private originals, staging URLs or storage credentials appear in HTML, client bundles or logs.
- [ ] Before enabling uploads, test unauthenticated, oversized, malformed and interrupted submissions. Verify draft isolation, failed-save recovery, cleanup and protection of shared assets.
