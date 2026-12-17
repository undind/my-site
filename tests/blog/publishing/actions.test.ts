import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { archiveBlogAction, createBlogAction, publishBlogAction, refreshBlogEditorAction, saveBlogAction, withdrawBlogAction } from "@/app/admin/(home)/blog/_actions";
import { Prisma } from "@/generated/prisma/client";
import { blogVersionSchema, blogVersionsSchema, saveBlogSchema } from "@/lib/validations/admin/blog";

import { completeEdition } from "../helpers/documents";
import { captureErrors } from "../helpers/environment";
import { lockablePost } from "../helpers/queries";
import { completeDraft, postRow, publicationRow } from "../helpers/rows";
import { prisma, queryLog, resetTestState, revalidatedPaths } from "../helpers/state";

describe("Draft recovery and revalidation", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const redirectDigest = (url: string) => `NEXT_REDIRECT;replace;${url};307;`;
  const digest = (expected: string) => (error: unknown) => error instanceof Error && "digest" in error && error.digest === expected;
  const unsupportedLocale = (value: unknown) => value as Parameters<typeof publishBlogAction>[1];

  const draftInput = (slug = "stable-slug") => ({ slug: ` ${slug} `, editions: { en: completeEdition(), ru: completeEdition("Русский заголовок") } });
  const parsedInput = (slug = "stable-slug") => saveBlogSchema.parse(draftInput(slug));
  test("actions authenticate, validate input and never touch the database for invalid requests", async () => {
    resetTestState(null);
    const anonymous = /redirect:\/admin/;
    await assert.rejects(createBlogAction(parsedInput()), anonymous);
    await assert.rejects(saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en"], false), anonymous);
    await assert.rejects(publishBlogAction("post-1", "en", 1, "stable-slug"), anonymous);
    await assert.rejects(withdrawBlogAction("post-1", "en"), anonymous);
    await assert.rejects(archiveBlogAction("post-1"), anonymous);
    await assert.rejects(refreshBlogEditorAction("post-1"), anonymous);
    assert.equal(prisma.$transaction.calls.length + prisma.blogPost.create.calls.length + prisma.blogPost.findFirst.calls.length, 0);

    resetTestState();
    assert.deepEqual(await createBlogAction({ slug: "bad slug!", editions: { en: completeEdition(), ru: completeEdition() } }), {
      success: false,
      message: "Check the article fields.",
      errors: { slug: ["Use lowercase Latin letters, numbers, and single hyphens."] },
    });
    assert.deepEqual(await saveBlogAction("", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en"], false), { success: false, message: "Invalid article identifier." });
    assert.deepEqual(await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en", unsupportedLocale("de")], false), { success: false, message: "Invalid draft changes." });
    assert.deepEqual(await publishBlogAction("post-1", "en", 0, "stable-slug"), { success: false, message: "Invalid publication request." });
    assert.deepEqual(await publishBlogAction("post-1", "en", 1, "bad slug!"), { success: false, message: "Invalid publication request." });
    assert.deepEqual(await withdrawBlogAction("post-1", unsupportedLocale("de")), { success: false, message: "Invalid withdrawal request." });
    assert.equal(prisma.$transaction.calls.length + prisma.blogPost.create.calls.length, 0);
  });
  test("creating and saving revalidate every affected admin, archive, article and discovery path in both locales", async () => {
    prisma.blogPost.create.mockResolvedValue(postRow({ slug: "new-post" }));
    await assert.rejects(createBlogAction(parsedInput("new-post")), digest(redirectDigest("/admin/blog/edit/post-1")));
    assert.equal((prisma.blogPost.create.calls[0][0] as { data: { slug: string } }).data.slug, "new-post", "the trimmed slug is what gets stored");
    const refreshed = (slug: string) =>
      ["/admin/blog", "/admin/blog/edit/post-1", "/admin/dashboard", "/en/blog", "/ru/blog", "/en/blog/feed.xml", "/ru/blog/feed.xml", "/sitemap.xml", `/en/blog/${slug}`, `/ru/blog/${slug}`].sort();
    assert.deepEqual([...revalidatedPaths].sort(), refreshed("new-post"));

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow());
    prisma.blogPost.findUniqueOrThrow.mockResolvedValue(postRow());
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });
    const result = await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en"], false);
    assert.equal(result.success, true);
    assert.deepEqual(result.versions, { en: 1 });
    assert.equal(prisma.blogDraft.updateMany.calls.length, 1, "only the edited locale is submitted");
    assert.deepEqual([...revalidatedPaths].sort(), refreshed("stable-slug"));

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow({ publishedAt: FIRST, drafts: [completeDraft({ version: 1 })] }));
    prisma.blogPost.findUniqueOrThrow.mockResolvedValue(postRow());
    prisma.blogPublication.upsert.mockResolvedValue({});
    prisma.blogPost.update.mockResolvedValue({});
    assert.deepEqual(await publishBlogAction("post-1", "en", 1, "stable-slug"), { success: true, message: "EN published." });
    assert.ok(revalidatedPaths.includes("/en/blog/stable-slug") && revalidatedPaths.includes("/ru/blog/stable-slug"), "the article path is refreshed in both locales");
    assert.ok(revalidatedPaths.includes("/en/blog/feed.xml") && revalidatedPaths.includes("/ru/blog/feed.xml"));
    assert.ok(revalidatedPaths.includes("/sitemap.xml") && revalidatedPaths.includes("/admin/dashboard"));
    assert.ok(revalidatedPaths.includes("/admin/blog/preview/post-1"));
  });
  test("a locale-specific save cannot authorize an unseen edition from another tab", async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });
    prisma.blogPost.findUnique.mockResolvedValue(postRow());
    prisma.blogPost.findUniqueOrThrow.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 2, title: "EN reviewed in tab A" }), completeDraft({ locale: "ru", version: 1 })] }));
    const tabA = await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en"], false);
    assert.deepEqual(tabA.versions, { en: 2 });

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });
    const savedByOtherTab = postRow({ drafts: [completeDraft({ version: 2, title: "EN reviewed in tab A" }), completeDraft({ locale: "ru", version: 1 })] });
    prisma.blogPost.findUnique.mockResolvedValue(savedByOtherTab);
    prisma.blogPost.findUniqueOrThrow.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 2, title: "EN reviewed in tab A" }), completeDraft({ locale: "ru", version: 2 })] }));
    const tabBRussian = await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["ru"], false);
    assert.equal(tabBRussian.success, true);
    assert.deepEqual(tabBRussian.versions, { ru: 2 }, "tab B keeps EN v1 alongside its unseen EN editor text");

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 2 }), completeDraft({ locale: "ru", version: 2 })] }));
    const staleSave = await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 2 }, ["en"], false);
    assert.equal(staleSave.success, false);
    assert.equal(staleSave.conflictLocale, "en");
    assert.equal(staleSave.recoveryRequired, true);
    const stalePublish = await publishBlogAction("post-1", "en", 1, "stable-slug");
    assert.equal(stalePublish.success, false);
    assert.equal(stalePublish.conflictLocale, "en");
    assert.equal(stalePublish.recoveryRequired, true);
    assert.equal(prisma.blogDraft.updateMany.calls.length + prisma.blogPublication.upsert.calls.length, 0, "both stale operations leave the reviewed EN text intact");
  });
  test("competing slug-only saves use the slug loaded by each tab", async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow());
    prisma.blogPost.findUniqueOrThrow.mockResolvedValue(postRow({ slug: "renamed-in-tab-a" }));
    prisma.blogPost.updateMany.mockResolvedValue({ count: 1 });
    const first = await saveBlogAction("post-1", parsedInput("renamed-in-tab-a"), "stable-slug", { en: 1, ru: 1 }, [], true);
    assert.equal(first.success, true);
    assert.deepEqual(first.versions, {}, "a slug-only save advances no edition version");

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow({ slug: "renamed-in-tab-a" }));
    prisma.blogPost.updateMany.mockResolvedValue({ count: 0 });
    const second = await saveBlogAction("post-1", parsedInput("renamed-in-tab-b"), "stable-slug", { en: 1, ru: 1 }, [], true);
    assert.equal(second.success, false);
    assert.equal(second.recoveryRequired, true);
    assert.match(second.message ?? "", /slug changed/);
    assert.deepEqual(prisma.blogPost.updateMany.calls[0][0], {
      where: { id: "post-1", authorId: "author-1", publishedAt: null, slug: "stable-slug" },
      data: { slug: "renamed-in-tab-b" },
    });
    assert.equal(prisma.blogDraft.updateMany.calls.length, 0);

    resetTestState();
    lockablePost(postRow({ slug: "renamed-in-tab-a", drafts: [completeDraft({ version: 1 })] }));
    const staleSlugPublish = await publishBlogAction("post-1", "en", 1, "stable-slug");
    assert.equal(staleSlugPublish.success, false);
    assert.equal(staleSlugPublish.recoveryRequired, true);
    assert.equal(staleSlugPublish.conflictLocale, undefined);
    assert.match(staleSlugPublish.message ?? "", /slug changed/);
    assert.equal(prisma.blogPublication.upsert.calls.length + prisma.blogPost.update.calls.length, 0);
  });
  test("conflicts return actionable field errors, stale edits offer recovery and failures never log private draft text", async () => {
    prisma.blogPost.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`slug`)", { code: "P2002", clientVersion: "7.10.0", meta: { target: ["slug"] } }),
    );
    assert.deepEqual(await createBlogAction(parsedInput()), { success: false, errors: { slug: ["An article with this slug already exists."] } });

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 2 })] }));
    const stale = await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en"], false);
    assert.equal(stale.success, false);
    assert.equal(stale.recoveryRequired, true);
    assert.equal(stale.conflictLocale, "en");
    assert.match(stale.message ?? "", /Copy your current text, then reload/);

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 1, title: "" })] }));
    const incomplete = await publishBlogAction("post-1", "en", 1, "stable-slug");
    assert.equal(incomplete.success, false);
    assert.deepEqual(incomplete.errors, { "editions.en.title": ["Add a meaningful title of at least three characters."] });

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockRejectedValue(new Error("ECONNREFUSED while saving the secret draft text"));
    const messages = await captureErrors(async () => {
      assert.deepEqual(await saveBlogAction("post-1", parsedInput(), "stable-slug", { en: 1, ru: 1 }, ["en"], false), { success: false, message: "Failed to save the draft. Please try again." });
      assert.deepEqual(await publishBlogAction("post-1", "en", 1, "stable-slug"), { success: false, message: "Failed to publish the article. Please try again." });
    });
    assert.equal(messages.length, 2);
    for (const [label, details] of messages as [string, Record<string, string>][]) {
      assert.equal(label, "Blog action failed");
      assert.ok(["save", "publish"].includes(details.operation), "logs name the operation");
      assert.equal(details.code, "UNKNOWN", "logs carry a safe error code");
      assert.match(details.requestId, /^[0-9a-f-]{36}$/);
    }
    assert.doesNotMatch(JSON.stringify(messages), /secret draft text/, "failed saves never log private draft text or raw database errors");

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(null);
    assert.deepEqual(await withdrawBlogAction("post-1", "en"), { success: false, message: "Article not found." });
    assert.deepEqual(await archiveBlogAction("post-1"), { success: false, message: "Article not found." });
    assert.equal(prisma.$transaction.calls.length, 0, "ownership is checked before any transaction");
  });
  test("withdraw and archive actions confirm ownership before changing visibility and report the outcome", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ publishedAt: FIRST, publications: [publicationRow({ sourceDraftVersion: 1 })] }));
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPublication.update.mockResolvedValue({});
    assert.deepEqual(await withdrawBlogAction("post-1", "en"), { success: true, message: "EN withdrawn." });
    assert.ok(revalidatedPaths.includes("/en/blog/stable-slug") && revalidatedPaths.includes("/ru/blog/stable-slug"));

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(null);
    assert.deepEqual(await archiveBlogAction("post-1"), { success: false, message: "Article not found." });
    assert.equal(prisma.$transaction.calls.length, 0);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow());
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.update.mockResolvedValue({});
    prisma.blogPublication.updateMany.mockResolvedValue({ count: 2 });
    assert.deepEqual(await archiveBlogAction("post-1"), { success: true, message: "Article archived. Publish an edition explicitly to restore it." });
    assert.ok(revalidatedPaths.includes("/en/blog/stable-slug") && revalidatedPaths.includes("/ru/blog/stable-slug"));
  });
});

describe("Validation and ownership failures", () => {
  function input(slug = "stable-slug", enTitle = "A maintainable frontend") {
    return saveBlogSchema.parse({ slug, editions: { en: completeEdition(enTitle), ru: completeEdition("Русский заголовок") } });
  }

  test("save, publish, withdraw and archive actions reject malformed parameters before touching the database", async () => {
    const parsed = input();
    assert.deepEqual(await saveBlogAction("post-1", parsed, "stable-slug", { en: 0, ru: 1 }, ["en"], false), { success: false, message: "Invalid draft version." });
    assert.deepEqual(await saveBlogAction("post-1", parsed, "stable-slug", { en: 1 } as Record<"en" | "ru", number>, ["en"], false), { success: false, message: "Invalid draft version." });
    assert.deepEqual(await saveBlogAction("post-1", parsed, "stable-slug", { en: 1, ru: 1 }, ["en", "en"], false), { success: false, message: "Invalid draft changes." });
    assert.deepEqual(await saveBlogAction("post-1", parsed, "stable-slug", { en: 1, ru: 1 }, ["en"], "yes" as unknown as boolean), { success: false, message: "Invalid draft changes." });
    assert.deepEqual(await saveBlogAction("post-1", parsed, "bad slug!", { en: 1, ru: 1 }, [], true), { success: false, message: "Invalid draft changes." });
    assert.deepEqual(await publishBlogAction("", "en", 1, "stable-slug"), { success: false, message: "Invalid publication request." });
    assert.deepEqual(await publishBlogAction("post-1", "de" as "en", 1, "stable-slug"), { success: false, message: "Invalid publication request." });
    for (const version of [0, -1, 1.5]) assert.deepEqual(await publishBlogAction("post-1", "en", version, "stable-slug"), { success: false, message: "Invalid publication request." });
    for (const slug of ["", "bad slug!"]) assert.deepEqual(await publishBlogAction("post-1", "en", 1, slug), { success: false, message: "Invalid publication request." });
    assert.deepEqual(await withdrawBlogAction("", "en"), { success: false, message: "Invalid withdrawal request." });
    assert.deepEqual(await withdrawBlogAction("post-1", "de" as "en"), { success: false, message: "Invalid withdrawal request." });
    assert.deepEqual(await archiveBlogAction(""), { success: false, message: "Invalid article identifier." });
    assert.deepEqual(await refreshBlogEditorAction(""), { success: false, message: "Invalid article identifier." });
    assert.equal(queryLog.length, 0);
  });
  test("create and publish actions surface invalid media as field errors and log unexpected failures safely", async () => {
    const badCover = input();
    badCover.editions.en.coverKey = "bundled/not-registered";
    badCover.editions.en.coverAlt = "Cover";
    const invalid = await createBlogAction(badCover);
    assert.equal(invalid.success, false);
    assert.equal(invalid.message, undefined);
    assert.deepEqual(invalid.errors, { "editions.en.coverKey": ["Select a registered blog cover."] });
    assert.equal(prisma.blogPost.create.calls.length, 0);

    resetTestState();
    prisma.blogPost.create.mockRejectedValue(new Error("ECONNREFUSED while storing secret draft text"));
    let result = await captureErrors(async () => {
      assert.deepEqual(await createBlogAction(input()), { success: false, message: "Failed to create the article." });
    });
    assert.equal(result.length, 1);
    const [label, details] = result[0] as [string, Record<string, string>];
    assert.equal(label, "Blog action failed");
    assert.equal(details.operation, "create");
    assert.equal(details.code, "UNKNOWN");
    assert.match(details.requestId, /^[0-9a-f-]{36}$/);
    assert.doesNotMatch(JSON.stringify(result), /secret draft text/);

    resetTestState();
    lockablePost(postRow({ drafts: [completeDraft({ version: 1, coverKey: "bundled/not-registered", coverAlt: "Cover" })] }));
    result = await captureErrors(async () => {
      const invalidPublish = await publishBlogAction("post-1", "en", 1, "stable-slug");
      assert.equal(invalidPublish.success, false);
      assert.equal(invalidPublish.message, undefined);
      assert.deepEqual(invalidPublish.errors, { "editions.en.coverKey": ["Select a registered blog cover."] });
    });
    assert.equal(result.length, 0, "expected validation failures do not log");
    assert.equal(prisma.blogPublication.upsert.calls.length, 0, "an edition with unregistered media is never published");
  });
  test("withdraw and archive actions report a lost ownership race as a missing article", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(postRow());
    prisma.$queryRaw.mockResolvedValue([]);
    assert.deepEqual(await withdrawBlogAction("post-1", "en"), { success: false, message: "Article not found." });
    assert.equal(prisma.blogPublication.update.calls.length, 0);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow());
    prisma.$queryRaw.mockResolvedValue([]);
    assert.deepEqual(await archiveBlogAction("post-1"), { success: false, message: "Article not found." });
    assert.equal(prisma.blogPost.update.calls.length, 0);
  });
  test("save action returns versions only for the edited editions", async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.findUnique.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 1 }), completeDraft({ locale: "ru", version: 3 })] }));
    prisma.blogPost.findUniqueOrThrow.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 2 }), completeDraft({ locale: "ru", version: 3 })] }));
    prisma.blogDraft.updateMany.mockResolvedValue({ count: 1 });
    const result = await saveBlogAction("post-1", input(), "stable-slug", { en: 1, ru: 3 }, ["en"], false);
    assert.equal(result.success, true);
    assert.deepEqual(result.versions, { en: 2 });
  });
  test("save action rejects malformed edited locale lists instead of throwing", async () => {
    const result = await saveBlogAction("post-1", input(), "stable-slug", { en: 1, ru: 1 }, null as unknown as ("en" | "ru")[], false);
    assert.deepEqual(result, { success: false, message: "Invalid draft changes." });
    assert.equal(prisma.$transaction.calls.length, 0);
  });
  test("refresh action returns fresh scoped editor state, reports missing articles and logs failures safely", async () => {
    const publishedAt = new Date("2026-03-05T10:00:00Z");
    prisma.blogPost.findFirst.mockResolvedValue(
      postRow({
        slug: "refreshed-slug",
        publishedAt,
        drafts: [completeDraft({ version: 2, title: "Fresh EN" }), completeDraft({ locale: "ru", version: 3, title: "Свежий RU" })],
        publications: [publicationRow({ sourceDraftVersion: 1, firstPublishedAt: publishedAt })],
      }),
    );
    const ok = await refreshBlogEditorAction("post-1");
    assert.equal(ok.success, true);
    assert.equal(ok.state?.values.slug, "refreshed-slug");
    assert.equal(ok.state?.values.editions.en.title, "Fresh EN");
    assert.equal(ok.state?.values.editions.ru.title, "Свежий RU");
    assert.deepEqual(ok.state?.versions, { en: 2, ru: 3 });
    assert.equal(ok.state?.slugLocked, true);
    assert.equal(ok.state?.archived, false);
    assert.deepEqual(ok.state?.publications, [{ locale: "en", sourceDraftVersion: 1, withdrawnAt: null }]);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(null);
    assert.deepEqual(await refreshBlogEditorAction("post-1"), { success: false, message: "Article not found." });

    resetTestState();
    prisma.blogPost.findFirst.mockRejectedValue(new Error("ECONNREFUSED while reading secret draft text"));
    const logged = await captureErrors(async () => {
      assert.deepEqual(await refreshBlogEditorAction("post-1"), { success: false, message: "Could not refresh the article. Your unsaved edits are still here." });
    });
    assert.equal(logged.length, 1);
    const [label, details] = logged[0] as [string, Record<string, string>];
    assert.equal(label, "Blog action failed");
    assert.equal(details.operation, "refresh");
    assert.equal(details.code, "UNKNOWN");
    assert.match(details.requestId, /^[0-9a-f-]{36}$/);
    assert.doesNotMatch(JSON.stringify(logged), /secret draft text/);
  });
});

describe("Version inputs", () => {
  test("action parameters validate identifiers, locales and versions", () => {
    assert.ok(blogVersionSchema.safeParse("3").success);
    assert.ok(blogVersionSchema.safeParse(1).success);
    for (const value of [0, -1, 1.5, "abc", "", null, undefined]) assert.ok(!blogVersionSchema.safeParse(value).success, String(value));
    assert.ok(blogVersionsSchema.safeParse({ en: 1, ru: 2 }).success);
    assert.ok(!blogVersionsSchema.safeParse({ en: 1 }).success);
    assert.ok(!blogVersionsSchema.safeParse({ en: 1, ru: 0 }).success);
  });
});
