import "../setup/queries";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { getBlogReadingTime } from "@/lib/blog-content";
import { type AppError } from "@/lib/db/errors";
import { publishBlogPost } from "@/lib/queries/blog";

import { doc, paragraph } from "../helpers/documents";
import { callNames, firstArg, isAppError, lockablePost } from "../helpers/queries";
import { completeDraft, postRow, publicationRow } from "../helpers/rows";
import { prisma, resetTestState } from "../helpers/state";

describe("Snapshots and revisions", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const REVISED = new Date("2026-04-01T10:00:00Z");
  const WITHDRAWN = new Date("2026-04-02T10:00:00Z");
  const ARCHIVED = new Date("2026-04-03T10:00:00Z");

  test("publishing snapshots the reviewed draft version with its reading time and sets the first publication date", async () => {
    const body = doc(paragraph(Array.from({ length: 401 }, (_, index) => `word${index}`).join(" ")));
    lockablePost(postRow({ drafts: [completeDraft({ version: 2, title: "Live title", body })] }));
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});

    await publishBlogPost("post-1", "en", 2, "stable-slug");

    assert.deepEqual(callNames().slice(0, 2), ["$transaction", "$queryRaw"], "publishing takes the parent lock before reading state");
    const upsert = firstArg(prisma.blogPublication.upsert) as { where: unknown; create: Record<string, unknown>; update: Record<string, unknown> };
    assert.deepEqual(upsert.where, { postId_locale: { postId: "post-1", locale: "en" } });
    assert.equal(upsert.create.sourceDraftVersion, 2);
    assert.equal(upsert.create.readingTime, 3);
    assert.equal(getBlogReadingTime(body), 3);
    assert.equal(upsert.create.title, "Live title");
    assert.deepEqual(upsert.create.topics, ["react"]);
    assert.deepEqual(upsert.create.body, body);
    assert.ok(upsert.create.firstPublishedAt instanceof Date);
    assert.equal(upsert.create.revisedAt, null);
    assert.deepEqual(firstArg(prisma.blogPost.update), { where: { id: "post-1" }, data: { publishedAt: upsert.create.firstPublishedAt, archivedAt: null } });
  });
  test("republishing keeps the first publication date and only moves the revision date when content changes", async () => {
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});

    // Changed content on a newer version: the revision date moves, the first publication date does not.
    lockablePost(
      postRow({ publishedAt: FIRST, drafts: [completeDraft({ version: 2, title: "Changed after publication" })], publications: [publicationRow({ sourceDraftVersion: 1, firstPublishedAt: FIRST })] }),
    );
    await publishBlogPost("post-1", "en", 2, "stable-slug");
    let upsert = firstArg(prisma.blogPublication.upsert) as { create: Record<string, unknown>; update: Record<string, unknown> };
    assert.equal(upsert.create.firstPublishedAt, FIRST);
    assert.ok(upsert.update.revisedAt instanceof Date);
    assert.equal(upsert.update.withdrawnAt, null);
    assert.equal("firstPublishedAt" in upsert.update, false);
    assert.equal((firstArg(prisma.blogPost.update) as { data: Record<string, unknown> }).data.publishedAt, FIRST);

    // Identical content saved under a newer version: nothing visible changed, so the revision date stays.
    resetTestState();
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});
    lockablePost(postRow({ publishedAt: FIRST, drafts: [completeDraft({ version: 2 })], publications: [publicationRow({ sourceDraftVersion: 1, firstPublishedAt: FIRST, revisedAt: REVISED })] }));
    await publishBlogPost("post-1", "en", 2, "stable-slug");
    upsert = firstArg(prisma.blogPublication.upsert) as { create: Record<string, unknown>; update: Record<string, unknown> };
    assert.equal(upsert.update.revisedAt, REVISED);
    assert.equal(upsert.create.firstPublishedAt, FIRST);
  });
  test("republishing the live version is a no-op, while restoring a withdrawn or archived edition needs an explicit publish", async () => {
    const live = postRow({ publishedAt: FIRST, drafts: [completeDraft({ version: 2 })], publications: [publicationRow({ sourceDraftVersion: 2, firstPublishedAt: FIRST })] });
    lockablePost(live);
    assert.equal(await publishBlogPost("post-1", "en", 2, "stable-slug"), live);
    assert.equal(prisma.blogPublication.upsert.calls.length, 0, "republishing the same live version writes nothing");
    assert.equal(prisma.blogPost.update.calls.length, 0);

    resetTestState();
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});
    lockablePost(postRow({ publishedAt: FIRST, drafts: [completeDraft({ version: 2 })], publications: [publicationRow({ sourceDraftVersion: 2, firstPublishedAt: FIRST, withdrawnAt: WITHDRAWN })] }));
    await publishBlogPost("post-1", "en", 2, "stable-slug");
    const restore = firstArg(prisma.blogPublication.upsert) as { update: Record<string, unknown> };
    assert.equal(restore.update.withdrawnAt, null, "a withdrawn edition becomes public again only through publish");
    assert.equal(restore.update.revisedAt, null, "restoring unchanged content does not count as a revision");
    assert.equal(prisma.blogPublication.updateMany.calls.length, 0, "publishing one locale never touches the other edition");

    resetTestState();
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});
    lockablePost(
      postRow({
        publishedAt: FIRST,
        archivedAt: ARCHIVED,
        drafts: [completeDraft({ version: 1 })],
        publications: [publicationRow({ sourceDraftVersion: 1, firstPublishedAt: FIRST, withdrawnAt: ARCHIVED })],
      }),
    );
    await publishBlogPost("post-1", "en", 1, "stable-slug");
    assert.equal(prisma.blogPublication.upsert.calls.length, 1, "an archived parent is restored by an explicit publication step");
    assert.deepEqual(firstArg(prisma.blogPost.update), { where: { id: "post-1" }, data: { publishedAt: FIRST, archivedAt: null } });
  });
  test("publishing rejects stale slugs, stale versions and incomplete or unsafe drafts with actionable field errors", async () => {
    lockablePost(postRow({ slug: "renamed-in-other-tab", drafts: [completeDraft({ version: 2 })] }));
    await assert.rejects(publishBlogPost("post-1", "en", 2, "stable-slug"), isAppError("STALE_EDIT", "slug"));
    assert.equal(prisma.blogPublication.upsert.calls.length + prisma.blogPost.update.calls.length, 0);

    resetTestState();
    lockablePost(postRow({ drafts: [completeDraft({ version: 3 })] }));
    await assert.rejects(publishBlogPost("post-1", "en", 2, "stable-slug"), isAppError("STALE_EDIT", "editions.en"));

    const cases: Array<[Partial<ReturnType<typeof completeDraft>>, string, RegExp]> = [
      [{ title: "ab" }, "editions.en.title", /meaningful title/],
      [{ summary: "too short" }, "editions.en.summary", /at least 20/],
      [{ body: doc() }, "editions.en.body", /at least 20 characters/],
      [{ body: doc(paragraph("too short")) }, "editions.en.body", /at least 20 characters/],
      [
        { body: doc({ type: "paragraph", content: [{ type: "text", text: "Enough characters for a valid body here.", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }) },
        "editions.en.body",
        /Unsafe or invalid article link/,
      ],
      [{ body: doc({ type: "heading", attrs: { level: 1 }, content: [] }, paragraph("Enough characters for a valid body here.")) }, "editions.en.body", /Only H2 and H3/],
      [{ title: "Bad\u000B title" }, "editions.en.title", /control characters/],
      [{ summary: "A summary with an internal\u000B vertical tab character" }, "editions.en.summary", /control characters/],
      [{ coverKey: "bundled/not-registered", coverAlt: "Cover" }, "editions.en.coverKey", /registered blog cover/],
    ];
    for (const [overrides, field, message] of cases) {
      resetTestState();
      lockablePost(postRow({ drafts: [completeDraft({ version: 1, ...overrides })] }));
      await assert.rejects(publishBlogPost("post-1", "en", 1, "stable-slug"), (error) => isAppError("INVALID_REFERENCE", field)(error) && message.test((error as AppError).message));
      assert.equal(prisma.blogPublication.upsert.calls.length, 0);
    }

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([]);
    await assert.rejects(publishBlogPost("post-1", "en", 1, "stable-slug"), isAppError("NOT_FOUND"));
  });
});

describe("Restoration and missing records", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const WITHDRAWN = new Date("2026-04-02T10:00:00Z");
  const ARCHIVED = new Date("2026-04-03T10:00:00Z");

  test("publishing rejects missing drafts and posts, and restores archived or withdrawn editions explicitly", async () => {
    lockablePost(postRow({ drafts: [completeDraft({ version: 1 })] }));
    await assert.rejects(publishBlogPost("post-1", "ru", 1, "stable-slug"), isAppError("NOT_FOUND"));
    assert.equal(prisma.blogPublication.upsert.calls.length, 0);

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(null);
    await assert.rejects(publishBlogPost("post-1", "en", 1, "stable-slug"), isAppError("NOT_FOUND"));

    resetTestState();
    lockablePost(
      postRow({
        publishedAt: FIRST,
        drafts: [completeDraft({ version: 2, title: "Revised after withdrawal" })],
        publications: [publicationRow({ sourceDraftVersion: 1, firstPublishedAt: FIRST, revisedAt: null, withdrawnAt: WITHDRAWN })],
      }),
    );
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});
    await publishBlogPost("post-1", "en", 2, "stable-slug");
    const restored = firstArg(prisma.blogPublication.upsert) as { create: Record<string, unknown>; update: Record<string, unknown> };
    assert.equal(restored.create.firstPublishedAt, FIRST, "republishing keeps the original publication date");
    assert.equal(restored.update.withdrawnAt, null);
    assert.ok(restored.update.revisedAt instanceof Date, "changed content restored after a withdrawal counts as a revision");

    resetTestState();
    lockablePost(
      postRow({
        publishedAt: FIRST,
        archivedAt: ARCHIVED,
        drafts: [completeDraft({ version: 1 })],
        publications: [publicationRow({ sourceDraftVersion: 1, firstPublishedAt: FIRST, revisedAt: null, withdrawnAt: null })],
      }),
    );
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});
    await publishBlogPost("post-1", "en", 1, "stable-slug");
    assert.equal(prisma.blogPublication.upsert.calls.length, 1, "an archived parent is restored even when the draft version matches");
    assert.deepEqual(firstArg(prisma.blogPost.update), { where: { id: "post-1" }, data: { publishedAt: FIRST, archivedAt: null } });
  });
});
