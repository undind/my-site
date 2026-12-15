import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import sitemap from "@/app/sitemap";

import { captureErrors, ORIGIN, withSiteUrl } from "../helpers/environment";
import { prisma, resetTestState } from "../helpers/state";

describe("Project fallback", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const REVISED = new Date("2026-04-01T10:00:00Z");

  test("the sitemap adds published editions with their revision dates and keeps other entries when the blog query fails", async () => {
    prisma.project.findMany.mockResolvedValue([{ slug: "crm", sourceLocale: "ru", translations: [{ locale: "en" }, { locale: "ru" }], updatedAt: FIRST }]);
    prisma.blogPublication.findMany.mockResolvedValue([
      { locale: "en", firstPublishedAt: FIRST, revisedAt: null, post: { slug: "stable-slug" } },
      { locale: "ru", firstPublishedAt: FIRST, revisedAt: REVISED, post: { slug: "stable-slug" } },
    ]);
    const entries = await withSiteUrl(() => sitemap());
    const urls = entries.map((entry) => entry.url);
    for (const lang of ["en", "ru"]) for (const path of ["", "/about", "/projects", "/blog"]) assert.ok(urls.includes(`${ORIGIN}/${lang}${path}`), `${ORIGIN}/${lang}${path}`);
    assert.ok(urls.includes(`${ORIGIN}/ru/projects/crm`) && urls.includes(`${ORIGIN}/en/projects/crm`), "existing project entries stay intact");
    assert.deepEqual(
      entries.filter((entry) => entry.url.endsWith("/blog/stable-slug")),
      [
        { url: `${ORIGIN}/en/blog/stable-slug`, lastModified: FIRST, changeFrequency: "monthly" },
        { url: `${ORIGIN}/ru/blog/stable-slug`, lastModified: REVISED, changeFrequency: "monthly" },
      ],
      "a revised edition advertises its public revision date",
    );
    assert.equal(entries.length, 8 + 2 + 2);

    resetTestState();
    prisma.project.findMany.mockResolvedValue([{ slug: "crm", sourceLocale: "en", translations: [], updatedAt: FIRST }]);
    prisma.blogPublication.findMany.mockRejectedValue(new Error("ECONNREFUSED"));
    let degraded: Awaited<ReturnType<typeof sitemap>> = [];
    const messages = await captureErrors(async () => {
      degraded = await withSiteUrl(() => sitemap());
    });
    assert.ok(
      degraded.some((entry) => entry.url === `${ORIGIN}/en/projects/crm`),
      "a blog outage must not remove project entries",
    );
    assert.ok(
      degraded.some((entry) => entry.url === `${ORIGIN}/en/blog`),
      "a blog outage must not remove the static blog index",
    );
    assert.equal(degraded.length, 8 + 1);
    assert.equal(messages.length, 1);
    assert.match(String(messages[0][0]), /Blog sitemap query failed/);
  });
});

describe("Blog fallback", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");

  test("the sitemap keeps blog entries when the project query fails", async () => {
    prisma.project.findMany.mockRejectedValue(new Error("ECONNREFUSED projects"));
    prisma.blogPublication.findMany.mockResolvedValue([{ locale: "en", firstPublishedAt: FIRST, revisedAt: null, post: { slug: "stable-slug" } }]);
    let entries: Awaited<ReturnType<typeof sitemap>> = [];
    const messages = await captureErrors(async () => {
      entries = await withSiteUrl(() => sitemap());
    });
    assert.ok(
      entries.some((entry) => entry.url === `${ORIGIN}/en/blog/stable-slug`),
      "blog entries survive a project outage",
    );
    assert.ok(
      entries.some((entry) => entry.url === `${ORIGIN}/ru/blog`),
      "static entries survive a project outage",
    );
    assert.equal(entries.length, 8 + 1);
    assert.equal(messages.length, 1);
    assert.match(String(messages[0][0]), /Project sitemap query failed/);
  });
});
