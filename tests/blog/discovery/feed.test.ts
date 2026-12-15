import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { parser } from "sax";

import { GET as getFeed } from "@/app/[lang]/(home)/blog/feed.xml/route";

import { captureErrors, ORIGIN, withSiteUrl } from "../helpers/environment";
import { routeParams } from "../helpers/routes";
import { prisma } from "../helpers/state";

describe("Response and availability", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const REVISED = new Date("2026-04-01T10:00:00Z");
  const feedRequest = () => new Request(`${ORIGIN}/en/blog/feed.xml`);

  test("the RSS feed is localized, escapes every text field and links to absolute permalinks", async () => {
    prisma.blogPublication.findMany.mockResolvedValue([
      {
        postId: "post-1",
        locale: "en",
        title: 'A <b> & "quoted" title',
        summary: "Summary with </description><script>alert(1)</script> and 'apostrophes'",
        readingTime: 1,
        topics: [],
        firstPublishedAt: FIRST,
        revisedAt: REVISED,
        post: { id: "post-1", slug: "stable-slug", publishedAt: FIRST },
      },
      {
        postId: "post-2",
        locale: "en",
        title: "Legacy\u000B 😀 title",
        summary: "Legacy\u0000 summary\uD800",
        readingTime: 1,
        topics: [],
        firstPublishedAt: FIRST,
        revisedAt: null,
        post: { id: "post-2", slug: "legacy-controls", publishedAt: FIRST },
      },
    ]);
    const response = await withSiteUrl(() => getFeed(feedRequest(), routeParams({ lang: "en" })));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Content-Type") ?? "", /application\/rss\+xml/);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const xml = await response.text();
    const rss = parser(true, { xmlns: true });
    let items = 0;
    rss.onopentag = (tag) => {
      if (tag.name === "item") items++;
    };
    rss.write(xml).close();
    assert.equal(items, 2);
    assert.match(xml, /<rss version="2\.0"/);
    assert.match(xml, /<language>en<\/language>/);
    assert.match(xml, /<title>Sergey Antonov — Technical Blog<\/title>/);
    assert.match(xml, /<link>https:\/\/example\.com\/en\/blog<\/link>/);
    assert.match(xml, /<atom:link href="https:\/\/example\.com\/en\/blog\/feed\.xml" rel="self"/);
    assert.match(xml, /<title>A &lt;b&gt; &amp; &quot;quoted&quot; title<\/title>/);
    assert.match(xml, /<description>Summary with &lt;\/description&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt; and &apos;apostrophes&apos;<\/description>/);
    assert.doesNotMatch(xml, /<script>/);
    assert.match(xml, /<link>https:\/\/example\.com\/en\/blog\/stable-slug<\/link>/);
    assert.match(xml, /<guid isPermaLink="true">https:\/\/example\.com\/en\/blog\/stable-slug<\/guid>/);
    assert.match(xml, /<title>Legacy 😀 title<\/title>/);
    assert.match(xml, /<description>Legacy summary<\/description>/);
    assert.match(xml, /<link>https:\/\/example\.com\/en\/blog\/legacy-controls<\/link>/);
    assert.equal(xml.match(/<item>/g)?.length, 2, "sanitizing a legacy row preserves every feed item");
    assert.doesNotMatch(xml, /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    assert.match(xml, new RegExp(`<pubDate>${FIRST.toUTCString()}<\/pubDate>`));
    assert.doesNotMatch(xml, /<lastBuildDate>/, "publication order cannot represent revisions to older entries or withdrawals");
    assert.equal(prisma.blogPublication.findMany.calls.length, 1);
  });
  test("the feed validates the locale explicitly because the proxy skips file extensions and degrades safely on outages", async () => {
    const missing = await withSiteUrl(() => getFeed(feedRequest(), routeParams({ lang: "de" })));
    assert.equal(missing.status, 404);
    assert.equal(prisma.blogPublication.findMany.calls.length, 0);

    prisma.blogPublication.findMany.mockRejectedValue(new Error("ECONNREFUSED"));
    let unavailable: Response | undefined;
    const messages = await captureErrors(async () => {
      unavailable = await withSiteUrl(() => getFeed(feedRequest(), routeParams({ lang: "ru" })));
    });
    assert.equal(unavailable?.status, 503);
    assert.equal(unavailable?.headers.get("Retry-After"), "300");
    assert.equal(messages.length, 1);
    assert.match(String(messages[0][0]), /ru/);
  });
});

describe("Empty and legacy feeds", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const EARLIER = new Date("2026-02-01T10:00:00Z");
  const REVISED = new Date("2026-04-01T10:00:00Z");
  const feedContext = (lang = "en") => ({ params: Promise.resolve({ lang }) }) as unknown as Parameters<typeof getFeed>[1];
  const feedRequest = () => new Request(`${ORIGIN}/en/blog/feed.xml`);

  test("an empty feed is still valid RSS with security headers and no item or build date", async () => {
    prisma.blogPublication.findMany.mockResolvedValue([]);
    const response = await withSiteUrl(() => getFeed(feedRequest(), feedContext("en")));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Content-Type") ?? "", /application\/rss\+xml/);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    const xml = await response.text();
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(xml, /<rss version="2\.0"/);
    assert.match(xml, /<language>en<\/language>/);
    assert.match(xml, /<atom:link href="https:\/\/example\.com\/en\/blog\/feed\.xml" rel="self"/);
    assert.doesNotMatch(xml, /<item>/);
    assert.doesNotMatch(xml, /<lastBuildDate>/);
  });
  test("feed descriptions strip XML 1.0 control characters from legacy rows", async () => {
    prisma.blogPublication.findMany.mockResolvedValue([
      {
        postId: "post-1",
        locale: "en",
        title: "Title",
        summary: "Bad \u000B summary",
        readingTime: 1,
        topics: [],
        firstPublishedAt: FIRST,
        revisedAt: null,
        post: { id: "post-1", slug: "stable-slug", publishedAt: FIRST },
      },
    ]);
    const response = await withSiteUrl(() => getFeed(feedRequest(), feedContext("en")));
    const xml = await response.text();
    assert.equal(xml.includes("\u000B"), false, "XML 1.0 forbids vertical tab characters");
  });
  test("feed omits lastBuildDate because publication order does not track older revisions or withdrawals", async () => {
    prisma.blogPublication.findMany.mockResolvedValue([
      {
        postId: "post-1",
        locale: "en",
        title: "New",
        summary: "Summary",
        readingTime: 1,
        topics: [],
        firstPublishedAt: FIRST,
        revisedAt: null,
        post: { id: "post-1", slug: "new", publishedAt: FIRST },
      },
      {
        postId: "post-2",
        locale: "en",
        title: "Old",
        summary: "Summary",
        readingTime: 1,
        topics: [],
        firstPublishedAt: EARLIER,
        revisedAt: REVISED,
        post: { id: "post-2", slug: "old", publishedAt: EARLIER },
      },
    ]);
    const response = await withSiteUrl(() => getFeed(feedRequest(), feedContext("en")));
    const xml = await response.text();
    assert.doesNotMatch(xml, /<lastBuildDate>/);
    assert.match(xml, /<title>New<\/title>/);
    assert.match(xml, /<title>Old<\/title>/);
  });
});
