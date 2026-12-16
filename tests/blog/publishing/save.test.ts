import "../setup/queries";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { type AppError } from "@/lib/db/errors";
import { createBlogPost, saveBlogPost } from "@/lib/queries/blog";
import { saveBlogSchema } from "@/lib/validations/admin/blog";

import { completeEdition, doc } from "../helpers/documents";
import { callNames, firstArg, isAppError, lockablePost } from "../helpers/queries";
import { completeDraft, postRow } from "../helpers/rows";
import { prisma, queryLog, resetTestState } from "../helpers/state";

describe("Ownership and optimistic locking", () => {
  function input(slug = "stable-slug", enTitle = "A maintainable frontend") {
    return saveBlogSchema.parse({ slug, editions: { en: completeEdition(enTitle), ru: completeEdition("Русский заголовок") } });
  }
  test("creating a post validates both editions against the media catalog and writes one draft per locale", async () => {
    prisma.blogPost.create.mockResolvedValue({});
    const values = input("new-post");
    await createBlogPost(values);

    const create = firstArg(prisma.blogPost.create) as { data: { slug: string; authorId: string; publishedAt?: unknown; drafts: { create: Array<Record<string, unknown>> } } };
    assert.equal(create.data.slug, "new-post");
    assert.equal(create.data.authorId, "author-1");
    assert.equal(create.data.publishedAt, undefined, "a new post is a draft: no first publication date");
    assert.deepEqual(
      create.data.drafts.create.map((draft) => draft.locale),
      ["en", "ru"],
    );
    assert.equal(create.data.drafts.create[0].coverKey, null, "empty cover keys are stored as null");
    assert.deepEqual(create.data.drafts.create[0].topics, ["react"]);
    assert.equal(create.data.drafts.create[0].version, undefined, "the schema default starts versions at one");

    // Zod already rejects malformed documents and unsafe links at the action
    // boundary; these pass the schema and must still be caught by the catalog.
    const invalid: Array<[Record<string, unknown>, string, RegExp]> = [
      [{ ...completeEdition(), coverKey: "bundled/not-registered", coverAlt: "Cover" }, "editions.en.coverKey", /registered blog cover/],
      [{ ...completeEdition(), body: doc({ type: "image", attrs: { assetKey: "bundled/unknown", alt: "Diagram" } }) }, "editions.en.body", /Unregistered article image/],
    ];
    for (const [edition, field, message] of invalid) {
      resetTestState();
      await assert.rejects(
        createBlogPost(saveBlogSchema.parse({ slug: "x", editions: { en: edition, ru: completeEdition() } })),
        (error) => isAppError("INVALID_REFERENCE", field)(error) && message.test((error as AppError).message),
      );
      assert.equal(queryLog.length, 0, "invalid media must be rejected before touching the database");
    }
  });
  test("saving locks the parent row first, checks only edited locales and conditions every write on the submitted version", async () => {
    lockablePost({
      id: "post-1",
      slug: "stable-slug",
      publishedAt: null,
      drafts: [
        { locale: "en", version: 3 },
        { locale: "ru", version: 7 },
      ],
    });
    prisma.blogPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });

    await saveBlogPost("post-1", input("stable-slug", "Edited in the first tab"), "stable-slug", { en: 3, ru: 99 }, ["en"], false);

    assert.deepEqual(callNames().slice(0, 2), ["$transaction", "$queryRaw"], "the parent row lock precedes every read and write");
    const [lockSql, lockId, lockAuthor] = prisma.$queryRaw.calls[0] as [TemplateStringsArray, string, string];
    assert.match(lockSql.join("?"), /FOR UPDATE/);
    assert.deepEqual([lockId, lockAuthor], ["post-1", "author-1"], "ownership is verified inside the lock");
    assert.equal(prisma.blogPost.updateMany.calls.length, 0, "an untouched slug is not written");
    assert.equal(prisma.blogDraft.updateMany.calls.length, 1, "an RU-only version difference is irrelevant when only EN was edited");
    const draft = firstArg(prisma.blogDraft.updateMany) as { where: unknown; data: Record<string, unknown> };
    assert.deepEqual(draft.where, { postId: "post-1", locale: "en", version: 3 });
    assert.equal(draft.data.title, "Edited in the first tab");
    assert.deepEqual(draft.data.version, { increment: 1 });
    assert.ok(draft.data.savedAt instanceof Date);
    assert.ok(callNames().indexOf("$queryRaw") < callNames().indexOf("blogPost.findUnique"));
  });
  test("a slug change requires an unpublished parent and the previously read slug", async () => {
    lockablePost({
      id: "post-1",
      slug: "stable-slug",
      publishedAt: null,
      drafts: [
        { locale: "en", version: 1 },
        { locale: "ru", version: 1 },
      ],
    });
    prisma.blogPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });

    await saveBlogPost("post-1", input("new-slug"), "stable-slug", { en: 1, ru: 1 }, ["en"], true);
    assert.deepEqual(firstArg(prisma.blogPost.updateMany), { where: { id: "post-1", authorId: "author-1", publishedAt: null, slug: "stable-slug" }, data: { slug: "new-slug" } });
    assert.ok(callNames().indexOf("blogPost.updateMany") < callNames().indexOf("blogDraft.updateMany"));

    resetTestState();
    lockablePost({ id: "post-1", slug: "stable-slug", publishedAt: null, drafts: [{ locale: "en", version: 1 }] });
    prisma.blogPost.updateMany.mockResolvedValue({ count: 0 });
    await assert.rejects(saveBlogPost("post-1", input("new-slug"), "stable-slug", { en: 1, ru: 1 }, ["en"], true), isAppError("STALE_EDIT", "slug"));
    assert.equal(prisma.blogDraft.updateMany.calls.length, 0, "a lost slug race must not write the drafts either");
  });
  test("stale versions and foreign posts reject before any write", async () => {
    lockablePost({
      id: "post-1",
      slug: "stable-slug",
      publishedAt: null,
      drafts: [
        { locale: "en", version: 4 },
        { locale: "ru", version: 1 },
      ],
    });
    await assert.rejects(saveBlogPost("post-1", input(), "stable-slug", { en: 3, ru: 1 }, ["en"], true), isAppError("STALE_EDIT", "editions.en"));
    assert.equal(prisma.blogPost.updateMany.calls.length + prisma.blogDraft.updateMany.calls.length, 0);

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([]);
    await assert.rejects(saveBlogPost("post-1", input(), "stable-slug", { en: 1, ru: 1 }), isAppError("NOT_FOUND"));
    assert.equal(prisma.blogPost.findUnique.calls.length, 0, "a post outside the author's scope is never read");

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockRejectedValue(new Error("ECONNREFUSED database is unavailable"));
    await assert.rejects(saveBlogPost("post-1", input(), "stable-slug", { en: 1, ru: 1 }), /ECONNREFUSED/, "an unavailable database is not reported as a missing article");
  });
});

describe("Media and partial updates", () => {
  function input(slug = "stable-slug", enTitle = "A maintainable frontend") {
    return saveBlogSchema.parse({ slug, editions: { en: completeEdition(enTitle), ru: completeEdition("Русский заголовок") } });
  }
  test("saving validates media only for edited locales and rejects unregistered media before any query", async () => {
    const badCover = input();
    badCover.editions.en.coverKey = "bundled/not-registered";
    badCover.editions.en.coverAlt = "Cover";
    await assert.rejects(saveBlogPost("post-1", badCover, "stable-slug", { en: 1, ru: 1 }, ["en"], false), isAppError("INVALID_REFERENCE", "editions.en.coverKey"));
    assert.equal(queryLog.length, 0, "invalid media never reaches the transaction");

    resetTestState();
    const badImage = input();
    badImage.editions.en.body = doc({ type: "image", attrs: { assetKey: "bundled/unknown", alt: "Diagram" } });
    await assert.rejects(saveBlogPost("post-1", badImage, "stable-slug", { en: 1, ru: 1 }, ["en"], false), isAppError("INVALID_REFERENCE", "editions.en.body"));
    assert.equal(queryLog.length, 0);

    resetTestState();
    const uneditedInvalid = input();
    uneditedInvalid.editions.ru.coverKey = "bundled/not-registered";
    uneditedInvalid.editions.ru.coverAlt = "Cover";
    lockablePost(postRow());
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });
    await saveBlogPost("post-1", uneditedInvalid, "stable-slug", { en: 1, ru: 1 }, ["en"], false);
    assert.equal(prisma.blogDraft.updateMany.calls.length, 1, "an invalid untouched edition is not validated or written");
    assert.equal((firstArg(prisma.blogDraft.updateMany) as { where: { locale: string } }).where.locale, "en");
  });
  test("saving with default edited locales updates both editions and the slug before writing drafts", async () => {
    lockablePost(postRow({ drafts: [completeDraft({ version: 2 }), completeDraft({ locale: "ru", version: 5 })] }));
    prisma.blogPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });

    await saveBlogPost("post-1", input(), "stable-slug", { en: 2, ru: 5 });

    assert.equal(prisma.blogPost.updateMany.calls.length, 1, "the default save also writes a dirty slug");
    assert.equal(prisma.blogDraft.updateMany.calls.length, 2);
    assert.deepEqual(
      prisma.blogDraft.updateMany.calls.map((call) => (call[0] as { where: unknown }).where),
      [
        { postId: "post-1", locale: "en", version: 2 },
        { postId: "post-1", locale: "ru", version: 5 },
      ],
    );
    const names = queryLog.map((entry) => entry.name);
    assert.deepEqual(names.slice(0, 2), ["$transaction", "$queryRaw"]);
    assert.ok(names.indexOf("blogPost.updateMany") < names.indexOf("blogDraft.updateMany"), "slug updates happen before draft writes");
  });
  test("saving reports missing rows, missing edited drafts and lost draft races without partial writes", async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(null);
    await assert.rejects(saveBlogPost("post-1", input(), "stable-slug", { en: 1, ru: 1 }), isAppError("NOT_FOUND"));
    assert.equal(prisma.blogPost.updateMany.calls.length + prisma.blogDraft.updateMany.calls.length, 0);

    resetTestState();
    lockablePost(postRow({ drafts: [completeDraft({ version: 1 })] }));
    await assert.rejects(saveBlogPost("post-1", input(), "stable-slug", { en: 1, ru: 1 }, ["ru"], false), isAppError("STALE_EDIT", "editions.ru"));
    assert.equal(prisma.blogDraft.updateMany.calls.length, 0);

    resetTestState();
    lockablePost(postRow());
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 0 });
    await assert.rejects(saveBlogPost("post-1", input(), "stable-slug", { en: 1, ru: 1 }, ["en"], false), isAppError("STALE_EDIT", "editions.en"));
    const emptyBodyInput = input();
    emptyBodyInput.editions.en.body = doc({ type: "paragraph" });
    resetTestState();
    lockablePost(postRow());
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });
    await saveBlogPost("post-1", emptyBodyInput, "stable-slug", { en: 1, ru: 1 }, ["en"], false);
    assert.deepEqual((firstArg(prisma.blogDraft.updateMany) as { data: { body: unknown } }).data.body, { formatVersion: 1, document: { type: "doc", content: [] } });
  });
  test("creating with a valid input reaches a single scoped create call", async () => {
    prisma.blogPost.create.mockResolvedValue(postRow());
    await createBlogPost(input());
    assert.equal(prisma.blogPost.create.calls.length, 1);
    assert.equal((firstArg(prisma.blogPost.create) as { data: { slug: string } }).data.slug, "stable-slug");
  });
});
