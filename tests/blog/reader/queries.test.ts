import "../setup/queries";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { publicBlogVisibility } from "@/lib/blog-visibility";
import { getNextPublishedBlogPost, getPublishedBlogPost, listPublishedBlogFeedEntries, listPublishedBlogPosts, listPublishedBlogSitemapEntries } from "@/lib/queries/public-blog";

import { firstArg } from "../helpers/queries";
import { publicationRow } from "../helpers/rows";
import { prisma, resetTestState } from "../helpers/state";

describe("Visibility and ordering", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");

  test("public lists share the visibility predicate, page by eight with the ID tie-breaker and never select bodies", async () => {
    const card = {
      postId: "post-1",
      locale: "en",
      title: "Title",
      summary: "Summary",
      readingTime: 1,
      topics: ["react"],
      firstPublishedAt: FIRST,
      revisedAt: null,
      post: { id: "post-1", slug: "a", publishedAt: FIRST },
    };
    prisma.blogPublication.findMany.mockResolvedValue([card]);
    prisma.blogPublication.count.mockResolvedValue(20);

    const result = await listPublishedBlogPosts("en", 2, "react");

    const find = firstArg(prisma.blogPublication.findMany) as {
      where: unknown;
      select: { post: { select: Record<string, unknown> } } & Record<string, unknown>;
      orderBy: unknown;
      skip: number;
      take: number;
    };
    assert.deepEqual(find.where, publicBlogVisibility("en", "react"));
    assert.deepEqual(find.orderBy, [{ firstPublishedAt: "desc" }, { postId: "desc" }]);
    assert.equal(find.skip, 8);
    assert.equal(find.take, 8);
    assert.equal("body" in find.select, false, "lists must not load draft or publication bodies");
    assert.equal("drafts" in find.select, false);
    assert.deepEqual(find.select.post.select, { id: true, slug: true, publishedAt: true }, "public reads never load the author account");
    assert.deepEqual((firstArg(prisma.blogPublication.count) as { where: unknown }).where, publicBlogVisibility("en", "react"));
    assert.deepEqual(result.pagination, { page: 2, limit: 8, total: 20, totalPages: 3, hasNextPage: true, hasPreviousPage: true });

    await listPublishedBlogPosts("ru", 1);
    const first = firstArg(prisma.blogPublication.findMany, 1) as { skip: number; where: unknown };
    assert.equal(first.skip, 0);
    assert.deepEqual(first.where, publicBlogVisibility("ru"));
  });
  test("the detail lookup only returns live editions of an unarchived post and reports which locales exist", async () => {
    prisma.blogPost.findFirst.mockResolvedValue({ id: "post-1", slug: "a", publishedAt: null, publications: [publicationRow({ locale: "ru", postId: "post-1" })] });

    const missingEdition = await getPublishedBlogPost("a", "en");
    const find = firstArg(prisma.blogPost.findFirst) as { where: unknown; select: { publications: { where: unknown; select: Record<string, unknown> } } };
    assert.deepEqual(find.where, { slug: "a", archivedAt: null, publications: { some: publicBlogVisibility() } });
    assert.deepEqual(find.select.publications.where, { withdrawnAt: null });
    assert.equal(find.select.publications.select.body, true, "the detail read needs the live body");
    assert.equal("drafts" in find.select, false);
    assert.equal(missingEdition?.edition, null);
    assert.deepEqual(missingEdition?.availableLocales, ["ru"]);

    prisma.blogPost.findFirst.mockResolvedValue({
      id: "post-1",
      slug: "a",
      publishedAt: FIRST,
      publications: [publicationRow({ locale: "ru", postId: "post-1" }), publicationRow({ locale: "en", postId: "post-1" })],
    });
    const both = await getPublishedBlogPost("a", "en");
    assert.equal(both?.edition?.locale, "en");
    assert.deepEqual(both?.availableLocales, ["ru", "en"]);

    prisma.blogPost.findFirst.mockResolvedValue(null);
    assert.equal(await getPublishedBlogPost("missing", "en"), null);
  });
  test("related articles, feeds and the sitemap reuse the same predicate and ordering", async () => {
    prisma.blogPublication.findFirst.mockResolvedValue(null);
    prisma.blogPublication.findMany.mockResolvedValue([]);

    await getNextPublishedBlogPost({ postId: "post-1", firstPublishedAt: FIRST }, "en");
    const next = firstArg(prisma.blogPublication.findFirst) as { where: Record<string, unknown>; orderBy: unknown };
    assert.deepEqual(next.where, {
      ...publicBlogVisibility("en"),
      OR: [{ firstPublishedAt: { lt: FIRST } }, { firstPublishedAt: FIRST, postId: { lt: "post-1" } }],
    });
    assert.deepEqual(next.orderBy, [{ firstPublishedAt: "desc" }, { postId: "desc" }]);

    await listPublishedBlogFeedEntries("ru");
    const feed = firstArg(prisma.blogPublication.findMany) as { where: unknown; take: number; select: Record<string, unknown> };
    assert.deepEqual(feed.where, publicBlogVisibility("ru"));
    assert.equal(feed.take, 50);
    assert.equal("body" in feed.select, false);

    await listPublishedBlogSitemapEntries();
    const sitemap = firstArg(prisma.blogPublication.findMany, 1) as { where: unknown; select: Record<string, unknown> };
    assert.deepEqual(sitemap.where, publicBlogVisibility());
    assert.deepEqual(Object.keys(sitemap.select).sort(), ["firstPublishedAt", "locale", "post", "revisedAt"]);
  });
});

describe("Selected fields", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");

  test("public reads keep ordering and selection stable on the last page, feeds and the sitemap", async () => {
    const card = {
      postId: "post-1",
      locale: "en",
      title: "Title",
      summary: "Summary",
      readingTime: 1,
      topics: ["react"],
      firstPublishedAt: FIRST,
      revisedAt: null,
      post: { id: "post-1", slug: "a", publishedAt: FIRST },
    };
    prisma.blogPublication.findMany.mockResolvedValue([card]);
    prisma.blogPublication.count.mockResolvedValue(16);

    const last = await listPublishedBlogPosts("en", 2);
    assert.deepEqual(last.pagination, { page: 2, limit: 8, total: 16, totalPages: 2, hasNextPage: false, hasPreviousPage: true });
    const list = firstArg(prisma.blogPublication.findMany) as { skip: number; take: number };
    assert.deepEqual({ skip: list.skip, take: list.take }, { skip: 8, take: 8 });

    resetTestState();
    prisma.blogPublication.findMany.mockResolvedValue([]);
    await listPublishedBlogFeedEntries("en");
    const feed = firstArg(prisma.blogPublication.findMany) as { orderBy: unknown; select: Record<string, unknown> };
    assert.deepEqual(feed.orderBy, [{ firstPublishedAt: "desc" }, { postId: "desc" }]);
    assert.equal("coverKey" in feed.select, false, "feeds do not load cover or SEO fields");
    assert.equal("seoTitle" in feed.select, false);

    await listPublishedBlogSitemapEntries();
    const sitemap = firstArg(prisma.blogPublication.findMany, 1) as { orderBy: unknown };
    assert.deepEqual(sitemap.orderBy, [{ firstPublishedAt: "desc" }, { postId: "desc" }]);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue({ id: "post-1", slug: "a", publishedAt: FIRST, publications: [publicationRow({ postId: "post-1", coverKey: "bundled/pampadu", coverAlt: "Cover" })] });
    const detail = await getPublishedBlogPost("a", "en");
    const detailSelect = (firstArg(prisma.blogPost.findFirst) as { select: { publications: { select: Record<string, unknown> } } }).select.publications.select;
    for (const key of ["body", "coverKey", "coverAlt", "seoTitle", "seoDescription", "sourceDraftVersion"]) assert.equal(detailSelect[key], true, key);
    assert.equal(detail?.edition?.coverKey, "bundled/pampadu");
    assert.equal(detail?.edition?.post.slug, "a", "the edition carries its parent post identity");

    prisma.blogPublication.findFirst.mockResolvedValue(card);
    assert.equal(await getNextPublishedBlogPost({ postId: "post-1", firstPublishedAt: FIRST }, "en"), card, "the next-article query returns the selected card unchanged");
  });
});

describe("Visibility predicate", () => {
  test("one visibility predicate excludes withdrawn editions and archived parents", () => {
    assert.deepEqual(publicBlogVisibility("en"), { locale: "en", withdrawnAt: null, post: { archivedAt: null } });
    assert.deepEqual(publicBlogVisibility("ru", "react"), { locale: "ru", withdrawnAt: null, post: { archivedAt: null }, topics: { has: "react" } });
    assert.deepEqual(publicBlogVisibility(), { withdrawnAt: null, post: { archivedAt: null } });
  });
});
