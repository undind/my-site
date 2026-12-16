import "../setup/postgres";

import { PrismaPg } from "@prisma/adapter-pg";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { Client } from "pg";

import { PrismaClient } from "@/generated/prisma/client";
import type { BlogDocument } from "@/lib/blog-content";
import type { AppError } from "@/lib/db/errors";
import { emptyBlogEdition, type SaveBlogInput } from "@/lib/validations/admin/blog";
import { parseBlogFilters } from "@/lib/validations/admin/blog-filters";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.npm_lifecycle_event === "test:postgres") throw new Error("Set TEST_DATABASE_URL to a disposable migrated PostgreSQL database.");
const require = createRequire(import.meta.url);
const { state } = require("../../helpers/stubs/auth-state.cjs") as { state: { user: { id: string } | null } };
const document = (text: string): BlogDocument => ({ formatVersion: 1, document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } });
const edition = (title: string, text: string) => ({
  title,
  summary: `A complete integration summary for ${title}.`,
  body: document(text),
  coverKey: "",
  coverAlt: "",
  seoTitle: "",
  seoDescription: "",
  topics: ["testing" as const],
});
const input = (slug: string, enTitle = "English draft", ruTitle = "Русский черновик"): SaveBlogInput => ({
  slug,
  editions: {
    en: edition(enTitle, `Useful English article text for ${enTitle}.`),
    ru: edition(ruTitle, `Полезный текст русской статьи для ${ruTitle}.`),
  },
});

async function waitForLockWaiters(client: Client, minimum: number) {
  const deadline = Date.now() + 4_000;
  while (Date.now() < deadline) {
    const result = await client.query<{ count: string }>(
      `WITH RECURSIVE blocked AS (
         SELECT pid
         FROM pg_stat_activity
         WHERE datname = current_database()
           AND wait_event_type = 'Lock'
           AND wait_event IN ('transactionid', 'tuple')
           AND pid <> pg_backend_pid()
           AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
         UNION
         SELECT activity.pid
         FROM pg_stat_activity AS activity
         JOIN blocked ON blocked.pid = ANY(pg_blocking_pids(activity.pid))
         WHERE activity.datname = current_database()
           AND activity.wait_event_type = 'Lock'
           AND activity.wait_event IN ('transactionid', 'tuple')
           AND activity.pid <> pg_backend_pid()
       )
       SELECT COUNT(*)::text AS count
       FROM blocked`,
    );
    if (Number(result.rows[0].count) >= minimum) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${minimum} PostgreSQL lock waiter(s).`);
}

async function raceInOrder<T, U>(id: string, first: () => Promise<T>, second: () => Promise<U>) {
  const client = new Client({ connectionString: url });
  await client.connect();
  const operations: Promise<unknown>[] = [];
  try {
    await client.query("BEGIN");
    await client.query('SELECT "id" FROM "BlogPost" WHERE "id" = $1 FOR UPDATE', [id]);
    operations.push(first());
    await waitForLockWaiters(client, 1);
    operations.push(second());
    await waitForLockWaiters(client, 2);
    await client.query("COMMIT");
    return await Promise.allSettled(operations);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    await Promise.allSettled(operations);
    throw error;
  } finally {
    await client.end();
  }
}

async function expectStale(operation: Promise<unknown>) {
  await assert.rejects(operation, (error: unknown) => (error as AppError).code === "STALE_EDIT");
}

test("real blog publishing queries preserve snapshots under concurrency and lifecycle changes", { skip: !url, timeout: 90_000 }, async (t) => {
  const database = new URL(url!);
  process.env.DB_USER = decodeURIComponent(database.username);
  process.env.DB_PASSWORD = decodeURIComponent(database.password);
  process.env.DB_HOST = database.hostname;
  process.env.DB_PORT = database.port;
  process.env.DB_NAME = database.pathname.slice(1);

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const suffix = randomUUID();
  const userId = `test-${suffix}`;
  state.user = { id: userId };
  const { archiveBlogPost, createBlogPost, getBlogCounts, getBlogPosts, publishBlogPost, saveBlogPost, withdrawBlogEdition } = await import("@/lib/queries/blog");
  const { prisma: appPrisma } = await import("@/lib/prisma");
  const { getNextPublishedBlogPost, getPublishedBlogPost, listPublishedBlogFeedEntries, listPublishedBlogPosts, listPublishedBlogSitemapEntries } = await import("@/lib/queries/public-blog");

  const makePost = async (name: string) => {
    const values = input(`${name}-${suffix}`);
    return createBlogPost(values);
  };

  try {
    await prisma.user.create({ data: { id: userId, name: "Integration Author", email: `blog-${suffix}@example.test`, updatedAt: new Date() } });
    await Promise.all([appPrisma.$queryRaw`SELECT 1 AS ready FROM (SELECT pg_sleep(0.05)) AS wait`, appPrisma.$queryRaw`SELECT 1 AS ready FROM (SELECT pg_sleep(0.05)) AS wait`]);

    await t.test("dashboard and filters distinguish short translations from new and legacy empty bodies", async () => {
      const create = (name: string, ru = emptyBlogEdition()) => createBlogPost({ slug: `${name}-${suffix}`, editions: { en: emptyBlogEdition(), ru } });
      const ids = async (filters: Record<string, string>) => (await getBlogPosts(parseBlogFilters(filters))).items.map((item) => item.id).sort();
      const empty = await create("empty");
      const legacy = await create("legacy");
      // Older editors persisted empty paragraphs without normalizing them on save.
      await prisma.blogDraft.update({
        where: { postId_locale: { postId: legacy.id, locale: "ru" } },
        data: { body: { formatVersion: 1, document: { type: "doc", content: [{ type: "paragraph" }, { type: "paragraph", content: [{ type: "text", text: "  " }] }] } } },
      });
      const short = await create("short", { ...emptyBlogEdition(), body: document("Привет") });
      assert.deepEqual(await ids({ status: "empty" }), [empty.id, legacy.id].sort());
      assert.deepEqual(await ids({ status: "draft" }), [short.id]);
      assert.deepEqual(await ids({ language: "ru" }), [short.id]);
      assert.deepEqual(await ids({ language: "en" }), []);
      assert.deepEqual(await ids({ status: "draft", language: "ru" }), [short.id]);
      assert.deepEqual(await getBlogCounts(), { total: 3, published: 0, draft: 1, archived: 0 });

      const withdrawn = await makePost("previously-live");
      await publishBlogPost(withdrawn.id, "en", 1, withdrawn.slug);
      await withdrawBlogEdition(withdrawn.id, "en");
      assert.deepEqual(await ids({ status: "withdrawn" }), [withdrawn.id]);
      assert.deepEqual(await ids({ status: "draft" }), [short.id]);
      assert.equal((await getBlogCounts()).draft, 1);
    });

    await t.test("a newer save makes a waiting publish stale", async () => {
      const post = await makePost("save-before-publish");
      const values = input(post.slug, "Newer private draft");
      const results = await raceInOrder(
        post.id,
        () => saveBlogPost(post.id, values, post.slug, { en: 1, ru: 1 }, ["en"], false),
        () => publishBlogPost(post.id, "en", 1, post.slug),
      );
      assert.equal(results[0].status, "fulfilled");
      assert.equal(results[1].status, "rejected");
      if (results[1].status === "rejected") assert.equal((results[1].reason as AppError).code, "STALE_EDIT");
      assert.equal(await prisma.blogPublication.count({ where: { postId: post.id } }), 0);
      assert.equal((await prisma.blogDraft.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } })).version, 2);
    });

    await t.test("publication committed first stays live while the later edit remains private", async () => {
      const post = await makePost("publish-before-save");
      const values = input(post.slug, "Later private edit");
      const results = await raceInOrder(
        post.id,
        () => publishBlogPost(post.id, "en", 1, post.slug),
        () => saveBlogPost(post.id, values, post.slug, { en: 1, ru: 1 }, ["en"], false),
      );
      assert.equal(results[0].status, "fulfilled");
      assert.equal(results[1].status, "fulfilled");
      const live = await getPublishedBlogPost(post.slug, "en");
      assert.equal(live?.edition?.title, "English draft");
      const saved = await prisma.blogDraft.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } });
      assert.equal(saved.title, "Later private edit");
    });

    await t.test("first publication wins a slug race and the losing edit rolls back", async () => {
      const post = await makePost("slug-publish-race");
      const values = input(`changed-${post.slug}`, "Rolled back title");
      const results = await raceInOrder(
        post.id,
        () => publishBlogPost(post.id, "en", 1, post.slug),
        () => saveBlogPost(post.id, values, post.slug, { en: 1, ru: 1 }, ["en"], true),
      );
      assert.equal(results[0].status, "fulfilled");
      assert.equal(results[1].status, "rejected");
      if (results[1].status === "rejected") assert.equal((results[1].reason as AppError).code, "STALE_EDIT");
      const current = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id }, include: { drafts: true, publications: true } });
      assert.equal(current.slug, post.slug);
      assert.equal(current.drafts.find((draft) => draft.locale === "en")?.title, "English draft");
      assert.equal(current.publications[0].title, "English draft");
    });

    await t.test("a slug-only save makes a waiting publish stale", async () => {
      const post = await makePost("slug-before-publish");
      const renamedSlug = `renamed-${post.slug}`;
      const results = await raceInOrder(
        post.id,
        () => saveBlogPost(post.id, input(renamedSlug), post.slug, { en: 1, ru: 1 }, [], true),
        () => publishBlogPost(post.id, "en", 1, post.slug),
      );
      assert.equal(results[0].status, "fulfilled");
      assert.equal(results[1].status, "rejected");
      if (results[1].status === "rejected") {
        assert.equal((results[1].reason as AppError).code, "STALE_EDIT");
        assert.equal((results[1].reason as AppError).field, "slug");
      }
      const current = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id }, include: { publications: true } });
      assert.equal(current.slug, renamedSlug);
      assert.equal(current.publishedAt, null);
      assert.equal(current.publications.length, 0);
    });

    await t.test("two slug-only saves from the same original slug reject the second edit", async () => {
      const post = await makePost("sequential-slug-race");
      const firstSlug = `first-${post.slug}`;
      const secondSlug = `second-${post.slug}`;
      await saveBlogPost(post.id, input(firstSlug), post.slug, { en: 1, ru: 1 }, [], true);
      assert.equal((await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } })).slug, firstSlug);
      await expectStale(saveBlogPost(post.id, input(secondSlug), post.slug, { en: 1, ru: 1 }, [], true));
      const current = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id }, include: { drafts: true } });
      assert.equal(current.slug, firstSlug);
      assert.ok(
        current.drafts.every((draft) => draft.version === 1),
        "a stale slug-only save changes no edition",
      );
    });

    await t.test("duplicate publishes are idempotent and retain first publication dates", async () => {
      const post = await makePost("duplicate-publish");
      const results = await Promise.all([publishBlogPost(post.id, "en", 1, post.slug), publishBlogPost(post.id, "en", 1, post.slug)]);
      assert.equal(results.length, 2);
      const publication = await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } });
      assert.equal(publication.sourceDraftVersion, 1);
      assert.equal(publication.revisedAt, null);
      assert.equal(publication.firstPublishedAt.toISOString(), (await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } })).publishedAt?.toISOString());
      await publishBlogPost(post.id, "en", 1, post.slug);
      assert.equal((await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } })).revisedAt, null);
    });

    await t.test("independent locale saves preserve the untouched edition and stale edits reject", async () => {
      const post = await makePost("independent-locales");
      const before = await prisma.blogDraft.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "ru" } } });
      const enValues = input(post.slug, "EN from first tab");
      const ruValues = input(post.slug, "English draft", "RU из второй вкладки");
      await Promise.all([saveBlogPost(post.id, enValues, post.slug, { en: 1, ru: 1 }, ["en"], false), saveBlogPost(post.id, ruValues, post.slug, { en: 1, ru: 1 }, ["ru"], false)]);
      const drafts = await prisma.blogDraft.findMany({ where: { postId: post.id } });
      assert.equal(drafts.find((draft) => draft.locale === "en")?.title, "EN from first tab");
      assert.equal(drafts.find((draft) => draft.locale === "ru")?.title, "RU из второй вкладки");
      assert.ok(drafts.every((draft) => draft.version === 2));
      await expectStale(saveBlogPost(post.id, enValues, post.slug, { en: 1, ru: 2 }, ["en"], false));

      const solo = await makePost("untouched-locale");
      const untouched = await prisma.blogDraft.findUniqueOrThrow({ where: { postId_locale: { postId: solo.id, locale: "ru" } } });
      await publishBlogPost(solo.id, "ru", 1, solo.slug);
      const publicationBefore = await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: solo.id, locale: "ru" } } });
      await saveBlogPost(solo.id, input(solo.slug, "Only EN changed"), solo.slug, { en: 1, ru: 1 }, ["en"], false);
      const untouchedAfter = await prisma.blogDraft.findUniqueOrThrow({ where: { postId_locale: { postId: solo.id, locale: "ru" } } });
      const publicationAfter = await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: solo.id, locale: "ru" } } });
      assert.deepEqual(untouchedAfter, untouched);
      assert.deepEqual(publicationAfter, publicationBefore);
      assert.equal(before.version, 1);
    });

    await t.test("a rejected second edition rolls back the slug and first edition", async () => {
      const post = await makePost("rollback-save");
      const values = input("renamed-" + post.slug, "Changed English");
      // Force the second write to violate the database column length inside the transaction.
      values.editions.ru.title = "я".repeat(151);
      await assert.rejects(saveBlogPost(post.id, values, post.slug, { en: 1, ru: 1 }), (error: unknown) => (error as AppError).code === "DATABASE_ERROR");
      const stored = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id }, include: { drafts: true } });
      assert.equal(stored.slug, post.slug);
      for (const draft of post.drafts)
        assert.deepEqual(
          stored.drafts.find((row) => row.locale === draft.locale),
          draft,
        );
    });

    await t.test("a parent-write failure rolls back its publication snapshot and unchanged revisions stay unchanged", async () => {
      const post = await makePost("rollback-publish");
      await publishBlogPost(post.id, "en", 1, post.slug);
      const before = await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } });
      await saveBlogPost(post.id, input(post.slug, "Changed before rollback"), post.slug, { en: 1, ru: 1 }, ["en"], false);
      const functionName = `fail_blog_${suffix.replaceAll("-", "_")}`;
      await prisma.$executeRawUnsafe(`
        CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW."slug" LIKE 'rollback-publish-%' THEN RAISE EXCEPTION 'forced parent failure'; END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await prisma.$executeRawUnsafe(`CREATE TRIGGER "${functionName}" BEFORE UPDATE ON "BlogPost" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
      try {
        await assert.rejects(publishBlogPost(post.id, "en", 2, post.slug));
      } finally {
        await prisma.$executeRawUnsafe(`DROP TRIGGER "${functionName}" ON "BlogPost"`);
        await prisma.$executeRawUnsafe(`DROP FUNCTION "${functionName}"()`);
      }
      assert.deepEqual(await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } }), before);
      await publishBlogPost(post.id, "en", 2, post.slug);
      const revised = await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } });
      assert.ok(revised.revisedAt);
      await publishBlogPost(post.id, "en", 2, post.slug);
      assert.deepEqual((await prisma.blogPublication.findUniqueOrThrow({ where: { postId_locale: { postId: post.id, locale: "en" } } })).revisedAt, revised.revisedAt);
    });

    await t.test("withdrawal, archive and single-locale restore immediately update public responses", async () => {
      const post = await makePost("public-lifecycle");
      await publishBlogPost(post.id, "en", 1, post.slug);
      await publishBlogPost(post.id, "ru", 1, post.slug);
      assert.equal(
        (await listPublishedBlogPosts("en", 1)).items.some((item) => item.postId === post.id),
        true,
      );
      assert.equal((await getNextPublishedBlogPost({ postId: post.id, firstPublishedAt: new Date(Date.now() + 1000) }, "en"))?.postId, post.id);

      await withdrawBlogEdition(post.id, "en");
      assert.equal(
        (await listPublishedBlogPosts("en", 1)).items.some((item) => item.postId === post.id),
        false,
      );
      assert.equal(
        (await listPublishedBlogPosts("ru", 1)).items.some((item) => item.postId === post.id),
        true,
      );
      assert.equal((await getPublishedBlogPost(post.slug, "en"))?.edition, null);
      assert.equal(
        (await listPublishedBlogFeedEntries("en")).some((item) => item.postId === post.id),
        false,
      );
      assert.equal(
        (await listPublishedBlogSitemapEntries()).some((item) => item.post.slug === post.slug && item.locale === "en"),
        false,
      );

      await archiveBlogPost(post.id);
      assert.equal(
        (await listPublishedBlogPosts("ru", 1)).items.some((item) => item.postId === post.id),
        false,
      );
      assert.equal(await getPublishedBlogPost(post.slug, "ru"), null);
      assert.equal(
        (await listPublishedBlogFeedEntries("ru")).some((item) => item.postId === post.id),
        false,
      );
      assert.equal(
        (await listPublishedBlogSitemapEntries()).some((item) => item.post.slug === post.slug),
        false,
      );

      await publishBlogPost(post.id, "en", 1, post.slug);
      assert.equal(
        (await listPublishedBlogPosts("en", 1)).items.some((item) => item.postId === post.id),
        true,
      );
      assert.equal(
        (await listPublishedBlogPosts("ru", 1)).items.some((item) => item.postId === post.id),
        false,
      );
      assert.equal((await getPublishedBlogPost(post.slug, "en"))?.availableLocales.includes("ru"), false);
    });
  } finally {
    state.user = null;
    await prisma.blogPost.deleteMany({ where: { authorId: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});
