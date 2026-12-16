import "../setup/pages";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { describe } from "node:test";

import { BlogList } from "@/app/[lang]/(home)/_components/blog/blog-list";
import { BlogPagination } from "@/app/[lang]/(home)/_components/blog/blog-pagination";
import { isValidBlogArchivePage } from "@/lib/blog-archive";
import { blogTopics } from "@/lib/blog-content";
import { formatBlogDate, formatBlogDateTime, localizeReadingTime, SITE_TIME_ZONE } from "@/lib/blog-format";
import { blogFiltersSchema } from "@/lib/validations/admin/blog-filters";
import { getBlogArchiveHref, parsePublicBlogParams } from "@/lib/validations/public/blog";

import { labels, topicLabels } from "../helpers/article";
import { element, render } from "../helpers/rendering";

describe("Archive links", () => {
  test("locale archive parameters reset invalid values and omit page one", () => {
    assert.deepEqual(parsePublicBlogParams({ page: "2", topic: "react" }), { page: 2, topic: "react" });
    assert.deepEqual(parsePublicBlogParams({ page: "invalid", topic: "unknown" }), { page: 1, topic: undefined });
    assert.equal(getBlogArchiveHref("en", 1, "react"), "/en/blog?topic=react");
    assert.equal(getBlogArchiveHref("ru", 2), "/ru/blog?page=2");
  });
});

describe("Localization and page boundaries", () => {
  const failures = (schema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, value: unknown) => {
    const result = schema.safeParse(value);
    return result.success ? [] : result.error!.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  };
  test("archive page boundaries allow only page one for an empty result", () => {
    assert.equal(isValidBlogArchivePage(1, 0), true);
    assert.equal(isValidBlogArchivePage(2, 0), false);
    assert.equal(isValidBlogArchivePage(2, 2), true);
    assert.equal(isValidBlogArchivePage(3, 2), false);
  });
  test("public archive parameters never throw and omit defaults from URLs", () => {
    assert.deepEqual(parsePublicBlogParams({}), { page: 1, topic: undefined });
    assert.deepEqual(parsePublicBlogParams({ page: "2", topic: "react" }), { page: 2, topic: "react" });
    for (const page of ["0", "-1", "1.5", "abc", "", "10001", "1e3", " 2 "]) assert.equal(parsePublicBlogParams({ page }).page, 1, JSON.stringify(page));
    assert.equal(parsePublicBlogParams({ page: "10000" }).page, 10000);
    assert.deepEqual(parsePublicBlogParams({ page: ["2", "3"] }), { page: 1, topic: undefined });
    assert.deepEqual(parsePublicBlogParams({ topic: ["react"] }), { page: 1, topic: undefined });
    assert.deepEqual(parsePublicBlogParams({ topic: "unknown" }), { page: 1, topic: undefined });
    assert.equal(getBlogArchiveHref("en", 1), "/en/blog");
    assert.equal(getBlogArchiveHref("en", 1, "react"), "/en/blog?topic=react");
    assert.equal(getBlogArchiveHref("ru", 2), "/ru/blog?page=2");
    assert.equal(getBlogArchiveHref("ru", 2, "react"), "/ru/blog?topic=react&page=2");
  });
  test("dates use the site timezone and reading time is localized from a template", () => {
    // 23:30Z is already the next day in Europe/Moscow; the plan requires an explicit site timezone.
    const date = new Date("2026-03-05T23:30:00Z");
    assert.equal(SITE_TIME_ZONE, "Europe/Moscow");
    assert.equal(formatBlogDate(date, "en"), "March 6, 2026");
    assert.equal(formatBlogDate(date, "ru"), "6 марта 2026 г.");
    assert.match(formatBlogDateTime(date, "ru"), /^6 мар\. 2026 г\., 02:30$/);
    assert.match(formatBlogDateTime(date, "en"), /^Mar 6, 2026, 2:30 AM$/);
    assert.equal(localizeReadingTime("{minutes} min read", 4), "4 min read");
    assert.equal(localizeReadingTime("{minutes} мин чтения", 1), "1 мин чтения");
    assert.equal(localizeReadingTime("no placeholder", 4), "no placeholder");
  });
  test("dictionaries stay symmetric and cover every blog label and topic the pages read", () => {
    const read = (lang: string) => JSON.parse(readFileSync(new URL(`../../../app/[lang]/dictionaries/${lang}.json`, import.meta.url), "utf8")) as Record<string, unknown>;
    const en = read("en");
    const ru = read("ru");
    const flatten = (value: unknown, prefix = ""): string[] =>
      Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => (child && typeof child === "object" ? flatten(child, `${prefix}${key}.`) : [`${prefix}${key}`]));
    assert.deepEqual(flatten(en).sort(), flatten(ru).sort());

    const blog = en.blog as Record<string, unknown>;
    for (const key of [
      "page_heading",
      "feed",
      "empty",
      "empty_description",
      "other_archive",
      "unavailable",
      "unavailable_description",
      "retry",
      "back",
      "author",
      "published",
      "revised",
      "reading_time",
      "contents",
      "next_article",
      "copy_code",
      "copied",
      "preview",
      "preview_live",
      "preview_changes",
      "previous",
      "next",
      "page",
    ]) {
      assert.equal(typeof blog[key], "string", key);
    }
    assert.match(String(blog.reading_time), /\{minutes\}/);
    assert.match(String(blog.page), /\{page\}/);
    assert.match(String(blog.page), /\{total\}/);
    assert.deepEqual(Object.keys(blog.topics as object).sort(), [...blogTopics].sort());
    assert.deepEqual(Object.keys((ru.blog as Record<string, unknown>).topics as object).sort(), [...blogTopics].sort());
    assert.equal(typeof (en.nav as Record<string, unknown>).translation_unavailable, "string");
    assert.equal(typeof (ru.nav as Record<string, unknown>).translation_unavailable, "string");
    assert.match(String((en.meta as Record<string, Record<string, string>>).blog.title), /Blog/i);
    assert.doesNotMatch(String((en.meta as Record<string, Record<string, string>>).blog.title), /Contacts/);
    assert.doesNotMatch(String((ru.meta as Record<string, Record<string, string>>).blog.title), /Контакты/);
    assert.deepEqual(failures(blogFiltersSchema, { page: 1, limit: 10, search: "", status: [], language: [] }), []);
  });
});

describe("Cards and pagination", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");

  test("the archive list gives each headline one link, keeps topic links outside it and localizes metadata", () => {
    const html = render(
      element(BlogList, {
        lang: "en",
        readingTimeLabel: labels.reading_time,
        topicLabels,
        items: [
          {
            postId: "post-1",
            locale: "en",
            title: "First post",
            summary: "Summary one",
            readingTime: 5,
            coverKey: "bundled/pampadu",
            coverAlt: "Pampadu overview",
            topics: ["react", "testing"],
            firstPublishedAt: FIRST,
            revisedAt: null,
            post: { id: "post-1", slug: "first", publishedAt: FIRST },
          },
          {
            postId: "post-2",
            locale: "en",
            title: "Second <script>post</script>",
            summary: "Summary two",
            readingTime: 1,
            coverKey: null,
            coverAlt: "",
            topics: [],
            firstPublishedAt: FIRST,
            revisedAt: null,
            post: { id: "post-2", slug: "second", publishedAt: FIRST },
          },
        ],
      }),
    );
    assert.equal(html.match(/<article lang="en"/g)?.length, 2);
    assert.equal(html.match(/href="\/en\/blog\/first"/g)?.length, 1, "one descriptive link per headline");
    assert.match(html, /<h2[^>]*><a href="\/en\/blog\/first">First post<\/a><\/h2>/);
    assert.match(html, /Second &lt;script&gt;post&lt;\/script&gt;/, "titles are rendered as text");
    assert.match(html, new RegExp(`<time dateTime="${FIRST.toISOString()}">March 5, 2026</time>`));
    assert.match(html, /5 min read/);
    assert.match(html, /1 min read/);
    assert.match(html, /<a href="\/en\/blog\?topic=react"[^>]*>React<\/a>/);
    assert.match(html, /<a href="\/en\/blog\?topic=testing"[^>]*>Testing<\/a>/);
    assert.doesNotMatch(html, /href="\/en\/blog\/second\?topic=/, "topic links lead to the filtered archive, not the article");
  });
  test("the archive list shows a cover thumbnail as a plain lazy image and skips unknown cover keys", () => {
    const card = (coverKey: string | null, coverAlt: string) => ({
      postId: "post-1",
      locale: "en" as const,
      title: "Covered post",
      summary: "Summary",
      readingTime: 2,
      coverKey,
      coverAlt,
      topics: [],
      firstPublishedAt: FIRST,
      revisedAt: null,
      post: { id: "post-1", slug: "covered", publishedAt: FIRST },
    });

    const withCover = render(element(BlogList, { lang: "en", readingTimeLabel: labels.reading_time, topicLabels, items: [card("bundled/pampadu", "Pampadu overview")] }));
    assert.match(withCover, /<img[^>]*alt="Pampadu overview"/);
    assert.match(withCover, /<img[^>]*loading="lazy"/, "thumbnails below the fold load lazily");
    assert.match(withCover, /<img[^>]*sizes="\(max-width: 1023px\) 100vw, 620px"/, "the thumbnail declares its rendered width");
    assert.equal(withCover.match(/href="\/en\/blog\/covered"/g)?.length, 1, "the thumbnail does not duplicate the headline link");

    const withoutKnownCover = render(element(BlogList, { lang: "en", readingTimeLabel: labels.reading_time, topicLabels, items: [card("bundled/unknown", "Alt")] }));
    assert.doesNotMatch(withoutKnownCover, /<img/, "an unregistered cover key renders no image");
    assert.match(withoutKnownCover, /Covered post/, "the card itself still renders");

    const withoutCover = render(element(BlogList, { lang: "en", readingTimeLabel: labels.reading_time, topicLabels, items: [card(null, "")] }));
    assert.doesNotMatch(withoutCover, /<img/);
  });
  test("pagination uses ordinary Previous and Next links with ?page=N and omits page one", () => {
    const html = render(element(BlogPagination, { lang: "en", page: 2, totalPages: 3, topic: "react", previousLabel: "Previous", nextLabel: "Next", pageLabel: "Page {page} of {total}" }));
    assert.match(html, /<a href="\/en\/blog\?topic=react" rel="prev"[^>]*>Previous<\/a>/);
    assert.match(html, /<a href="\/en\/blog\?topic=react&amp;page=3" rel="next"[^>]*>Next<\/a>/);
    assert.match(html, /Page 2 of 3/);
    assert.equal(render(element(BlogPagination, { lang: "ru", page: 1, totalPages: 1, previousLabel: "Назад", nextLabel: "Вперёд", pageLabel: "x" })), "", "a single page shows no pagination");
    const last = render(element(BlogPagination, { lang: "ru", page: 3, totalPages: 3, previousLabel: "Назад", nextLabel: "Вперёд", pageLabel: "x" }));
    assert.match(last, /<a href="\/ru\/blog\?page=2" rel="prev"[^>]*>Назад<\/a>/);
    assert.match(last, /<button[^>]*disabled=""[^>]*>Вперёд<\/button>/);
  });
});

describe("Empty results and escaping", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");

  test("the archive list handles an empty result and escapes hostile summaries while falling back for unknown topics", () => {
    const empty = render(element(BlogList, { lang: "en", readingTimeLabel: labels.reading_time, topicLabels, items: [] }));
    assert.equal(empty.includes("<article"), false);

    const item = {
      postId: "post-1",
      locale: "en",
      title: "Legacy post",
      summary: "Safe <script>alert(1)</script> & text",
      readingTime: 1,
      coverKey: null,
      coverAlt: "",
      topics: ["legacy"],
      firstPublishedAt: FIRST,
      revisedAt: null,
      post: { id: "post-1", slug: "legacy", publishedAt: FIRST },
    };
    const html = render(element(BlogList, { lang: "en", readingTimeLabel: labels.reading_time, topicLabels, items: [item] as never }));
    assert.match(html, /Safe &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; text/);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /href="\/en\/blog\?topic=legacy"[^>]*>legacy<\/a>/, "unknown topic identifiers fall back to the stored value");
  });
  test("public pagination disables Previous on the first page and hides itself for zero or single pages", () => {
    const first = render(element(BlogPagination, { lang: "en", page: 1, totalPages: 3, topic: "react", previousLabel: "Previous", nextLabel: "Next", pageLabel: "Page {page} of {total}" }));
    assert.match(first, /<button[^>]*disabled=""[^>]*>Previous<\/button>/);
    assert.match(first, /href="\/en\/blog\?topic=react&amp;page=2" rel="next"[^>]*>Next<\/a>/);
    assert.match(first, /Page 1 of 3/);
    assert.equal(render(element(BlogPagination, { lang: "en", page: 1, totalPages: 0, previousLabel: "Previous", nextLabel: "Next", pageLabel: "x" })), "");
    assert.equal(render(element(BlogPagination, { lang: "en", page: 1, totalPages: 1, previousLabel: "Previous", nextLabel: "Next", pageLabel: "x" })), "");
  });
});
