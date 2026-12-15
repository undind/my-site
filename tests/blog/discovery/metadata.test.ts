import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { generateMetadata as generateArticleMetadata } from "@/app/[lang]/(home)/blog/[slug]/page";
import { generateMetadata as generateArchiveMetadata } from "@/app/[lang]/(home)/blog/page";
import { getPublicBlogAuthor } from "@/lib/blog-author";

import { captureErrors, ORIGIN, withSiteUrl } from "../helpers/environment";
import { archiveProps, articleProps } from "../helpers/routes";
import { publicationRow } from "../helpers/rows";
import { prisma, resetTestState } from "../helpers/state";

describe("Canonical links and sharing", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
  const redirectDigest = (url: string) => `NEXT_REDIRECT;replace;${url};307;`;
  const digest = (expected: string) => (error: unknown) => error instanceof Error && "digest" in error && error.digest === expected;

  function cards(total: number) {
    return Array.from({ length: total }, (_, index) => ({
      postId: `post-${index}`,
      locale: "en",
      title: `Article ${index}`,
      summary: `Summary ${index}`,
      readingTime: 1,
      topics: [],
      firstPublishedAt: FIRST,
      revisedAt: null,
      post: { id: `post-${index}`, slug: `article-${index}`, publishedAt: FIRST },
    }));
  }
  function edition(overrides: Partial<ReturnType<typeof publicationRow>> = {}) {
    return publicationRow({ postId: "post-1", locale: "en", title: "Live title", summary: "Live summary", firstPublishedAt: FIRST, revisedAt: null, withdrawnAt: null, ...overrides });
  }
  const publishedPost = (publications: ReturnType<typeof publicationRow>[]) => ({ id: "post-1", slug: "stable-slug", publishedAt: FIRST, publications });
  test("archive metadata keeps canonical URLs page-specific and emits alternates only for equivalent valid pages", async () => {
    prisma.blogPublication.findMany.mockResolvedValue(cards(8));
    // 20 EN publications → pages 1–3; 5 RU publications → page 1 only.
    prisma.blogPublication.count.mockImplementation((args: { where: { locale?: string } }) => Promise.resolve(args.where.locale === "ru" ? 5 : 20));

    const metadata = await withSiteUrl(() => generateArchiveMetadata({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ page: "2", topic: "react" }) }));
    assert.equal(metadata.title, "Sergey Antonov — Technical Blog — 2");
    assert.equal(metadata.alternates?.canonical, `${ORIGIN}/en/blog?topic=react&page=2`);
    assert.deepEqual(metadata.alternates?.languages, { en: `${ORIGIN}/en/blog?topic=react&page=2` }, "RU has no second page, so no reciprocal alternate is emitted");
    assert.deepEqual(metadata.alternates?.types, { "application/rss+xml": `${ORIGIN}/en/blog/feed.xml` });

    const first = await withSiteUrl(() => generateArchiveMetadata({ params: Promise.resolve({ lang: "ru" }), searchParams: Promise.resolve({ page: "1" }) }));
    assert.equal(first.alternates?.canonical, `${ORIGIN}/ru/blog`);
    assert.deepEqual(first.alternates?.languages, { ru: `${ORIGIN}/ru/blog`, en: `${ORIGIN}/en/blog` });
    assert.equal(first.title, "Сергей Антонов — Технический блог");

    resetTestState();
    prisma.blogPublication.findMany.mockRejectedValue(new Error("ECONNREFUSED"));
    prisma.blogPublication.count.mockRejectedValue(new Error("ECONNREFUSED"));
    let degraded: Awaited<ReturnType<typeof generateArchiveMetadata>> | undefined;
    const messages = await captureErrors(async () => {
      degraded = await withSiteUrl(() => generateArchiveMetadata({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ page: "3" }) }));
    });
    assert.equal(degraded?.alternates?.canonical, `${ORIGIN}/en/blog?page=3`, "an outage still yields the page-specific canonical URL instead of a 404");
    assert.equal(messages.length, 1);
  });
  test("article metadata advertises only live editions, uses the public author and falls back to visible fields", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([edition({ seoTitle: "", seoDescription: "", coverKey: "bundled/pampadu", coverAlt: "Pampadu overview" }), edition({ locale: "ru" })]));
    const metadata = await withSiteUrl(() => generateArticleMetadata({ params: Promise.resolve({ lang: "en", slug: "stable-slug" }), searchParams: Promise.resolve({}) }));
    assert.equal(metadata.title, "Live title", "an empty SEO title falls back to the visible title");
    assert.equal(metadata.description, "Live summary");
    assert.equal(metadata.alternates?.canonical, `${ORIGIN}/en/blog/stable-slug`);
    assert.deepEqual(metadata.alternates?.languages, { en: `${ORIGIN}/en/blog/stable-slug`, ru: `${ORIGIN}/ru/blog/stable-slug` });
    const openGraph = metadata.openGraph;
    assert.ok(openGraph && "type" in openGraph && openGraph.type === "article");
    assert.equal(openGraph.url, `${ORIGIN}/en/blog/stable-slug`);
    assert.equal(openGraph.locale, "en");
    assert.equal(openGraph.publishedTime, FIRST.toISOString());
    assert.equal(openGraph.modifiedTime, FIRST.toISOString());
    assert.deepEqual(openGraph.authors, [getPublicBlogAuthor("en")]);
    assert.ok(Array.isArray(openGraph.images));
    const image = openGraph.images[0];
    assert.ok(image && typeof image === "object" && "url" in image && "alt" in image);
    assert.equal(image.alt, "Pampadu overview");
    assert.equal(String(image.url), `${ORIGIN}/test-blog-image.png`, "cover URLs are absolute");
    const twitter = metadata.twitter;
    assert.ok(twitter && "card" in twitter);
    assert.equal(twitter.card, "summary_large_image");

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([edition({ seoTitle: "SEO title", seoDescription: "SEO description" })]));
    const onlyEnglish = await withSiteUrl(() => generateArticleMetadata({ params: Promise.resolve({ lang: "en", slug: "stable-slug" }), searchParams: Promise.resolve({}) }));
    assert.equal(onlyEnglish.title, "SEO title");
    assert.equal(onlyEnglish.description, "SEO description");
    assert.deepEqual(onlyEnglish.alternates?.languages, { en: `${ORIGIN}/en/blog/stable-slug` }, "a withdrawn edition gets no alternate");
    assert.equal(onlyEnglish.openGraph?.images, undefined);
    const onlyEnglishTwitter = onlyEnglish.twitter;
    assert.ok(onlyEnglishTwitter && "card" in onlyEnglishTwitter);
    assert.equal(onlyEnglishTwitter.card, "summary");

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(null);
    await assert.rejects(
      withSiteUrl(() => generateArticleMetadata({ params: Promise.resolve({ lang: "en", slug: "missing" }), searchParams: Promise.resolve({}) })),
      digest(NOT_FOUND),
    );
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([edition({ locale: "ru" })]));
    await assert.rejects(
      withSiteUrl(() => generateArticleMetadata({ params: Promise.resolve({ lang: "en", slug: "stable-slug" }), searchParams: Promise.resolve({}) })),
      digest(redirectDigest("/ru/blog/stable-slug")),
      "a missing translation temporarily redirects to the public edition",
    );
  });
});

describe("Revisions and outages", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const REVISED = new Date("2026-04-01T10:00:00Z");
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
  const isNotFound = (error: unknown) => error instanceof Error && (error as Error & { digest?: string }).digest === NOT_FOUND;
  function cards(total: number) {
    return Array.from({ length: total }, (_, index) => ({
      postId: `post-${index}`,
      locale: "en",
      title: `Article ${index}`,
      summary: `Summary ${index}`,
      readingTime: 1,
      topics: [],
      firstPublishedAt: FIRST,
      revisedAt: null,
      post: { id: `post-${index}`, slug: `article-${index}`, publishedAt: FIRST },
    }));
  }

  const publishedPost = (publications: ReturnType<typeof publicationRow>[]) => ({ id: "post-1", slug: "stable-slug", publishedAt: FIRST, publications });
  test("archive metadata tolerates an alternate locale outage and keeps page-specific canonicals for invalid topics", async () => {
    prisma.blogPublication.findMany.mockImplementation((args: { where?: { locale?: string } }) =>
      args.where?.locale === "ru" ? Promise.reject(new Error("ECONNREFUSED ru")) : Promise.resolve(cards(8)),
    );
    prisma.blogPublication.count.mockResolvedValue(20);
    const metadata = await withSiteUrl(() => generateArchiveMetadata(archiveProps("en")));
    assert.deepEqual(metadata.alternates?.languages, { en: `${ORIGIN}/en/blog` }, "a failed alternate query simply omits that language");

    resetTestState();
    prisma.blogPublication.findMany.mockResolvedValue(cards(8));
    prisma.blogPublication.count.mockResolvedValue(20);
    const invalidTopic = await withSiteUrl(() => generateArchiveMetadata(archiveProps("en", { page: "2", topic: "unknown" })));
    assert.equal(invalidTopic.title, "Sergey Antonov — Technical Blog — 2");
    assert.equal(invalidTopic.alternates?.canonical, `${ORIGIN}/en/blog?page=2`, "unknown topics are dropped from the canonical URL");
  });
  test("article metadata uses the revision date, cover dimensions and degrades safely on an outage", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(
      publishedPost([publicationRow({ revisedAt: REVISED, coverKey: "bundled/pampadu", coverAlt: "Pampadu overview", seoTitle: "SEO title", seoDescription: "SEO description" })]),
    );
    const metadata = await withSiteUrl(() => generateArticleMetadata(articleProps("en")));
    const openGraph = metadata.openGraph as unknown as { modifiedTime?: string; images?: Array<{ width?: number; height?: number; alt?: string }> };
    const twitter = metadata.twitter as unknown as { images?: string[] };
    assert.equal(openGraph.modifiedTime, REVISED.toISOString());
    assert.equal(openGraph.images?.[0]?.width, 1600);
    assert.equal(openGraph.images?.[0]?.height, 1000);
    assert.equal(openGraph.images?.[0]?.alt, "Pampadu overview");
    assert.equal(twitter.images?.[0], `${ORIGIN}/test-blog-image.png`);

    resetTestState();
    prisma.blogPost.findFirst.mockRejectedValue(new Error("ECONNREFUSED blog metadata"));
    let degraded: Awaited<ReturnType<typeof generateArticleMetadata>> | undefined;
    const messages = await captureErrors(async () => {
      degraded = await withSiteUrl(() => generateArticleMetadata(articleProps("en")));
    });
    assert.equal(degraded?.title, "Sergey Antonov — Technical Blog");
    assert.equal(typeof degraded?.description, "string");
    assert.equal(degraded?.alternates, undefined, "an outage does not advertise canonical or alternate URLs");
    assert.equal(messages.length, 1);
    assert.match(String(messages[0][0]), /Blog metadata query failed for en\/stable-slug/);

    resetTestState();
    await assert.rejects(generateArticleMetadata(articleProps("de")), isNotFound);
    assert.equal(prisma.blogPost.findFirst.calls.length, 0);
  });
});
