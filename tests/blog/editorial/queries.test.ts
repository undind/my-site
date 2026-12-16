import "../setup/queries";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { archiveBlogPost, createBlogPost, getBlogCounts, getBlogPost, getBlogPosts, publishBlogPost, saveBlogPost, withdrawBlogEdition } from "@/lib/queries/blog";
import { saveBlogSchema } from "@/lib/validations/admin/blog";

import { completeEdition } from "../helpers/documents";
import { firstArg } from "../helpers/queries";
import { prisma, queryLog, resetTestState } from "../helpers/state";

describe("Ownership and filters", () => {
  function input(slug = "stable-slug", enTitle = "A maintainable frontend") {
    return saveBlogSchema.parse({ slug, editions: { en: completeEdition(enTitle), ru: completeEdition("Русский заголовок") } });
  }
  test("anonymous readers cannot use any admin blog read or action", async () => {
    resetTestState(null);
    const operations = [
      () => getBlogPosts({ page: 1, limit: 10, search: "", status: [], language: [] }),
      () => getBlogPost("post-1"),
      () => getBlogCounts(),
      () => createBlogPost(input()),
      () => saveBlogPost("post-1", input(), "stable-slug", { en: 1, ru: 1 }),
      () => publishBlogPost("post-1", "en", 1, "stable-slug"),
      () => withdrawBlogEdition("post-1", "en"),
      () => archiveBlogPost("post-1"),
    ];
    for (const operation of operations) await assert.rejects(operation, /redirect:\/admin/);
    assert.equal(queryLog.length, 0, "authentication must run before any query");
  });
  test("admin reads are scoped to the authenticated author", async () => {
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.blogPost.count.mockResolvedValue(0);

    const result = await getBlogPosts({ page: 2, limit: 5, search: "", status: [], language: [] });
    const list = firstArg(prisma.blogPost.findMany) as { where: unknown; orderBy: unknown; skip: number; take: number };
    assert.deepEqual(list.where, { authorId: "author-1" });
    assert.deepEqual(list.orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
    assert.equal(list.skip, 5);
    assert.equal(list.take, 5);
    assert.deepEqual((firstArg(prisma.blogPost.count) as { where: unknown }).where, { authorId: "author-1" });
    assert.deepEqual(result.pagination, { page: 2, limit: 5, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: true });

    prisma.blogPost.findFirst.mockResolvedValue(null);
    await getBlogPost("post-1");
    assert.deepEqual(firstArg(prisma.blogPost.findFirst), { where: { id: "post-1", authorId: "author-1" }, include: { drafts: true, publications: { orderBy: { locale: "asc" } } } });
  });
  test("status, language and search filters follow the plan's definitions", async () => {
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.blogPost.count.mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValue([{ id: "post-9" }]);

    await getBlogPosts({ page: 1, limit: 10, search: "react", status: ["draft", "published", "archived", "withdrawn", "changes"], language: ["ru"] });
    const where = (firstArg(prisma.blogPost.findMany) as { where: { authorId: string; AND: Array<Record<string, unknown>> } }).where;
    assert.equal(where.authorId, "author-1");
    assert.deepEqual(where.AND[0], {
      OR: [
        { archivedAt: null, publications: { none: {} }, id: { notIn: ["post-9"] } },
        { archivedAt: null, publications: { some: { withdrawnAt: null } } },
        { archivedAt: { not: null } },
        { publications: { some: { withdrawnAt: { not: null } } } },
        { id: { in: ["post-9"] } },
      ],
    });
    assert.deepEqual(where.AND[1], {
      OR: [{ id: { notIn: ["post-9"] } }, { publications: { some: { locale: { in: ["ru"] } } } }],
    });
    assert.deepEqual(where.AND[2], {
      OR: [{ drafts: { some: { title: { contains: "react", mode: "insensitive" } } } }, { publications: { some: { title: { contains: "react", mode: "insensitive" } } } }],
    });

    // "Unpublished changes" compares each draft with the publication of the same locale, for the signed-in author only.
    const [sql, authorId] = prisma.$queryRaw.calls[0] as [TemplateStringsArray, string];
    assert.equal(authorId, "author-1");
    const text = sql.join("?");
    assert.match(text, /"authorId" = \?/, "the author identifier is bound as a parameter");
    assert.match(text, /JOIN "BlogPublication"[\s\S]*"BlogPublication"\."postId" = "BlogDraft"\."postId"[\s\S]*"BlogPublication"\."locale" = "BlogDraft"\."locale"/);
    assert.match(text, /"BlogDraft"\."version" > "BlogPublication"\."sourceDraftVersion"/);

    prisma.$queryRaw.calls.length = 0;
    await getBlogPosts({ page: 1, limit: 10, search: "", status: ["published"], language: [] });
    assert.equal(prisma.$queryRaw.calls.length, 0, "the changes filter is only computed when requested");
  });
  test("empty and draft filters split translations nobody started from started drafts", async () => {
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.blogPost.count.mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValue([{ id: "blank-1" }]);

    await getBlogPosts({ page: 1, limit: 10, search: "", status: ["empty"], language: [] });
    const emptyWhere = (firstArg(prisma.blogPost.findMany) as { where: { AND: Array<Record<string, unknown>> } }).where;
    assert.deepEqual(emptyWhere.AND[0], { OR: [{ archivedAt: null, publications: { none: {} }, id: { in: ["blank-1"] } }] });

    const [emptySql, emptyAuthor] = prisma.$queryRaw.calls[0] as [TemplateStringsArray, string];
    assert.equal(emptyAuthor, "author-1", "the empty filter is scoped to the signed-in author");
    const emptyText = emptySql.join("?");
    assert.match(emptyText, /NOT EXISTS/);
    assert.match(emptyText, /"body" @\?/);

    resetTestState();
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.blogPost.count.mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValue([]);
    await getBlogPosts({ page: 1, limit: 10, search: "", status: ["draft"], language: [] });
    const draftWhere = (firstArg(prisma.blogPost.findMany) as { where: { AND: Array<Record<string, unknown>> } }).where;
    assert.deepEqual(draftWhere.AND[0], { OR: [{ archivedAt: null, publications: { none: {} }, id: { notIn: [] } }] }, "a started draft is never published and has content");
  });
  test("dashboard drafts use the same started, never published posts as the draft filter", async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: "blank-1" }]);
    prisma.blogPost.count.mockResolvedValue(0);
    assert.deepEqual(await getBlogCounts(), { total: 0, published: 0, draft: 0, archived: 0 });
    const wheres = prisma.blogPost.count.calls.map((call) => (call[0] as { where: unknown }).where);
    assert.deepEqual(wheres, [
      { authorId: "author-1" },
      { authorId: "author-1", archivedAt: null, publications: { some: { withdrawnAt: null } } },
      { authorId: "author-1", archivedAt: { not: null } },
      { authorId: "author-1", archivedAt: null, publications: { none: {} }, id: { notIn: ["blank-1"] } },
    ]);
  });
});

describe("Counts and pagination", () => {
  test("dashboard counts map each scoped query result to its own bucket", async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.blogPost.count.mockImplementation((args: { where: Record<string, unknown> }) => {
      const where = args.where;
      if (where.archivedAt && typeof where.archivedAt === "object") return Promise.resolve(1);
      if (where.publications && "some" in (where.publications as object)) return Promise.resolve(4);
      if (where.publications && "none" in (where.publications as object)) return Promise.resolve(2);
      return Promise.resolve(7);
    });
    assert.deepEqual(await getBlogCounts(), { total: 7, published: 4, draft: 2, archived: 1 });
  });
  test("admin listing pagination handles an exact last page and an empty first page", async () => {
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.blogPost.count.mockResolvedValue(20);
    const last = await getBlogPosts({ page: 2, limit: 10, search: "", status: [], language: [] });
    assert.deepEqual(last.pagination, { page: 2, limit: 10, total: 20, totalPages: 2, hasNextPage: false, hasPreviousPage: true });
    const find = firstArg(prisma.blogPost.findMany) as { skip: number; take: number };
    assert.deepEqual({ skip: find.skip, take: find.take }, { skip: 10, take: 10 });

    resetTestState();
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.blogPost.count.mockResolvedValue(0);
    const empty = await getBlogPosts({ page: 1, limit: 10, search: "", status: [], language: [] });
    assert.deepEqual(empty.pagination, { page: 1, limit: 10, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false });
  });
});
