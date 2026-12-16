import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import LanguageSwitcher from "@/app/[lang]/(home)/_components/ui/switchers/language/index";
import BlogDetailPage from "@/app/[lang]/(home)/blog/[slug]/page";
import BlogPage, { generateMetadata as generateArchiveMetadata } from "@/app/[lang]/(home)/blog/page";

import { captureErrors, ORIGIN, withSiteUrl } from "../helpers/environment";
import { element, render } from "../helpers/rendering";
import { archiveProps, articleProps } from "../helpers/routes";
import { publicationRow } from "../helpers/rows";
import { navigationState, prisma, resetTestState } from "../helpers/state";

describe("Switching languages", () => {
  test("the language switcher resets pagination on the archive but keeps the topic and the query on articles", () => {
    navigationState.pathname = "/en/blog";
    navigationState.search = "topic=react&page=3";
    const archive = render(element(LanguageSwitcher, { lang: "en", unavailableLabel: "Translation unavailable" }));
    assert.match(archive, /<a href="\/en\/blog\?topic=react" aria-current="true"/);
    assert.match(archive, /<a href="\/ru\/blog\?topic=react"[^>]*>RU<\/a>/, "page counts differ per language, so the page parameter is dropped");
    assert.doesNotMatch(archive, /page=3/);

    navigationState.pathname = "/en/blog/stable-slug";
    navigationState.search = "q=1";
    const detail = render(element(LanguageSwitcher, { lang: "en", unavailableLabel: "Translation unavailable" }));
    assert.match(detail, /<a href="\/ru\/blog\/stable-slug\?q=1"[^>]*>RU<\/a>/);

    navigationState.pathname = "/en/projects";
    navigationState.search = "";
    const elsewhere = render(element(LanguageSwitcher, { lang: "en", unavailableLabel: "Translation unavailable" }));
    assert.match(elsewhere, /<a href="\/ru\/projects"[^>]*>RU<\/a>/, "the rest of the site keeps its switcher behavior");
  });
});

describe("Redirects and errors", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
  const redirectDigest = (url: string) => `NEXT_REDIRECT;replace;${url};307;`;
  const digest = (expected: string) => (error: unknown) => error instanceof Error && "digest" in error && error.digest === expected;

  function edition(overrides: Partial<ReturnType<typeof publicationRow>> = {}) {
    return publicationRow({ postId: "post-1", locale: "en", title: "Live title", summary: "Live summary", firstPublishedAt: FIRST, revisedAt: null, withdrawnAt: null, ...overrides });
  }
  const publishedPost = (publications: ReturnType<typeof publicationRow>[]) => ({ id: "post-1", slug: "stable-slug", publishedAt: FIRST, publications });
  test("out-of-range archive pages resolve to not-found in metadata and rendering, while outages keep a retryable page", async () => {
    prisma.blogPublication.findMany.mockResolvedValue([]);
    prisma.blogPublication.count.mockResolvedValue(0);
    await assert.rejects(
      withSiteUrl(() => generateArchiveMetadata({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ page: "2", topic: "react" }) })),
      digest(NOT_FOUND),
      "an empty topic on page two is not a valid page",
    );
    const page = await BlogPage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ page: "2", topic: "react" }) }).catch((error: unknown) => error);
    assert.ok(digest(NOT_FOUND)(page));

    resetTestState();
    prisma.blogPublication.findMany.mockResolvedValue([]);
    prisma.blogPublication.count.mockResolvedValue(0);
    const empty = render(await BlogPage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({}) }));
    assert.match(empty, /No published articles yet/);
    assert.match(empty, /href="\/ru\/blog"/);

    resetTestState();
    prisma.blogPublication.findMany.mockRejectedValue(new Error("ECONNREFUSED"));
    prisma.blogPublication.count.mockRejectedValue(new Error("ECONNREFUSED"));
    let html = "";
    const messages = await captureErrors(async () => {
      html = render(await BlogPage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ page: "2", topic: "react" }) }));
    });
    assert.match(html, /The blog is temporarily unavailable/);
    assert.match(html, /href="\/en\/blog\?topic=react&amp;page=2"/, "the retry action returns to the requested page");
    assert.doesNotMatch(html, /No published articles yet/, "an unavailable database is not presented as an empty archive");
    assert.equal(messages.length, 1);

    await assert.rejects(BlogPage({ params: Promise.resolve({ lang: "de" }), searchParams: Promise.resolve({}) }), digest(NOT_FOUND));
  });
  test("an empty topic archive names the active topic and offers all topics", async () => {
    prisma.blogPublication.findMany.mockResolvedValue([]);
    prisma.blogPublication.count.mockResolvedValue(0);
    const html = render(await BlogPage({ params: Promise.resolve({ lang: "ru" }), searchParams: Promise.resolve({ topic: "vue" }) }));
    assert.match(html, /Опубликованных статей по этой теме пока нет/);
    assert.match(html, />Vue</, "the filtered topic stays visible");
    assert.match(html, /<a href="\/ru\/blog"[^>]*>Все темы<\/a>/, "the filter can be dropped in one click");
    assert.match(html, /href="\/en\/blog"/, "the other language archive stays reachable");
    assert.doesNotMatch(html, /Опубликованных статей пока нет/, "a filtered archive is not reported as an empty blog");
  });
  test("the archive shows the active topic next to the articles and keeps it while paging", async () => {
    prisma.blogPublication.findMany.mockResolvedValue(
      Array.from({ length: 8 }, (_, index) => ({
        postId: `post-${index}`,
        locale: "en",
        title: `Article ${index}`,
        summary: `Summary ${index}`,
        readingTime: 1,
        coverKey: null,
        coverAlt: "",
        topics: ["react" as const],
        firstPublishedAt: FIRST,
        revisedAt: null,
        post: { id: `post-${index}`, slug: `slug-${index}`, publishedAt: FIRST },
      })),
    );
    prisma.blogPublication.count.mockResolvedValue(20);
    const html = render(await BlogPage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve({ topic: "react" }) }));
    assert.match(html, />React</);
    assert.match(html, /<a href="\/en\/blog"[^>]*>All topics<\/a>/);
    assert.match(html, /href="\/en\/blog\?topic=react&amp;page=2" rel="next"/, "paging keeps the topic");
    assert.doesNotMatch(html, /href="\/en\/blog\?topic=react&amp;page=0"/);
  });
  test("the article page redirects to the other public edition, returns 404 when nothing is public and renders escaped JSON-LD", async () => {
    const previousSiteUrl = process.env.SITE_URL;
    const hostile = { ...edition(), title: "</script><script>alert(1)</script>" };
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([hostile]));
    prisma.blogPublication.findFirst.mockResolvedValue(null);
    let html = "";
    const messages = await captureErrors(async () => {
      html = render(await withSiteUrl(() => BlogDetailPage({ params: Promise.resolve({ lang: "en", slug: "stable-slug" }), searchParams: Promise.resolve({}) })));
    });
    assert.equal(messages.length, 0);
    assert.match(html, /<article lang="en"/);
    assert.match(html, /By Sergey Antonov/);
    assert.match(html, /href="\/en\/blog"/);
    assert.doesNotMatch(html, /<script>alert\(1\)/, "the structured data must not be able to close its script element");
    assert.match(html, /\\u003cscript>alert\(1\)\\u003c\/script>/);
    const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
    assert.equal(jsonLd["@type"], "BlogPosting");
    assert.equal(jsonLd.headline, hostile.title);
    assert.equal(jsonLd.author.name, "Sergey Antonov");
    assert.equal(jsonLd.datePublished, FIRST.toISOString());
    // The test pins SITE_URL itself, so a developer shell that exports SITE_URL cannot change the expectation.
    assert.equal(jsonLd.mainEntityOfPage, `${ORIGIN}/en/blog/stable-slug`);
    assert.equal(jsonLd.keywords, "React");
    assert.equal(process.env.SITE_URL, previousSiteUrl, "the test restores SITE_URL after rendering");

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([edition({ locale: "ru" })]));
    await assert.rejects(BlogDetailPage({ params: Promise.resolve({ lang: "en", slug: "stable-slug" }), searchParams: Promise.resolve({}) }), digest(redirectDigest("/ru/blog/stable-slug")));
    prisma.blogPost.findFirst.mockResolvedValue(null);
    await assert.rejects(BlogDetailPage({ params: Promise.resolve({ lang: "en", slug: "missing" }), searchParams: Promise.resolve({}) }), digest(NOT_FOUND));

    resetTestState();
    prisma.blogPost.findFirst.mockRejectedValue(new Error("ECONNREFUSED"));
    let unavailable = "";
    const errors = await captureErrors(async () => {
      unavailable = render(await BlogDetailPage({ params: Promise.resolve({ lang: "en", slug: "stable-slug" }), searchParams: Promise.resolve({}) }));
    });
    assert.match(unavailable, /The blog is temporarily unavailable/);
    assert.match(unavailable, /href="\/en\/blog\/stable-slug"/);
    assert.equal(errors.length, 1);
  });
});

describe("Navigation and structured data", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const EARLIER = new Date("2026-02-01T10:00:00Z");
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
  test("the archive page renders cards and pagination, and treats unknown topics as the unfiltered first page", async () => {
    prisma.blogPublication.findMany.mockResolvedValue(cards(8));
    prisma.blogPublication.count.mockResolvedValue(20);
    const html = render(await BlogPage(archiveProps("en")));
    assert.match(html, /href="\/en\/blog\/article-0"/);
    assert.match(html, /href="\/en\/blog\/feed\.xml"/);
    assert.match(html, /Page 1 of 3/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Previous<\/button>/);
    assert.match(html, /href="\/en\/blog\?page=2"[^>]*>Next<\/a>/);

    resetTestState();
    prisma.blogPublication.findMany.mockResolvedValue([]);
    prisma.blogPublication.count.mockResolvedValue(0);
    const unfiltered = render(await BlogPage(archiveProps("en", { topic: "unknown" })));
    assert.match(unfiltered, /No published articles yet/);
    assert.doesNotMatch(unfiltered, /temporarily unavailable/);
  });
  test("the article page renders the next-article link and complete JSON-LD, and survives a related-query outage", async () => {
    const edition = publicationRow({
      title: "Live title",
      summary: "Live summary",
      revisedAt: REVISED,
      coverKey: "bundled/pampadu",
      coverAlt: "Pampadu overview",
      topics: ["react"],
    });
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([edition]));
    prisma.blogPublication.findFirst.mockResolvedValue({
      postId: "post-2",
      locale: "en",
      title: "Next story",
      summary: "Summary",
      readingTime: 1,
      topics: [],
      firstPublishedAt: EARLIER,
      revisedAt: null,
      post: { id: "post-2", slug: "next-story", publishedAt: EARLIER },
    });
    const html = render(await withSiteUrl(() => BlogDetailPage(articleProps("en"))));
    assert.match(html, /href="\/en\/blog\/next-story"[^>]*>Next article: Next story →/);
    assert.match(html, /<img src="\/test-blog-image\.png" alt="Pampadu overview"/);
    const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
    assert.equal(jsonLd.dateModified, REVISED.toISOString());
    assert.equal(jsonLd.inLanguage, "en");
    assert.equal(jsonLd.description, "Live summary");
    assert.equal(jsonLd.image, `${ORIGIN}/test-blog-image.png`);
    assert.equal(jsonLd.mainEntityOfPage, `${ORIGIN}/en/blog/stable-slug`);
    assert.equal(jsonLd.keywords, "React");

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(publishedPost([publicationRow({ title: "Still readable" })]));
    prisma.blogPublication.findFirst.mockRejectedValue(new Error("ECONNREFUSED related"));
    let fallback = "";
    const messages = await captureErrors(async () => {
      fallback = render(await BlogDetailPage(articleProps("en")));
    });
    assert.match(fallback, /Still readable/);
    assert.doesNotMatch(fallback, /Next article/);
    assert.equal(messages.length, 1);
    assert.match(String(messages[0][0]), /Related blog query failed for en\/stable-slug/);

    resetTestState();
    await assert.rejects(BlogDetailPage(articleProps("de")), isNotFound);
    assert.equal(prisma.blogPost.findFirst.calls.length, 0);
  });
});
