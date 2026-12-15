import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { BlogPagination as AdminBlogPagination } from "@/app/admin/_components/blog/pagination";
import { BlogTable } from "@/app/admin/_components/blog/table";
import { parseBlogFilters } from "@/lib/validations/admin/blog-filters";

import { element, render } from "../helpers/rendering";
import { completeDraft, draftRow, postRow, publicationRow } from "../helpers/rows";

describe("Publication badges", () => {
  const LATER = new Date("2026-04-01T10:00:00Z");
  test("the admin table shows live, withdrawn and draft states, unpublished changes and the editorial links", () => {
    const items = [
      postRow({ id: "changed", slug: "changed", drafts: [completeDraft({ postId: "changed", version: 2 })], publications: [publicationRow({ postId: "changed", sourceDraftVersion: 1 })] }),
      postRow({ id: "live", slug: "live", drafts: [completeDraft({ postId: "live", version: 1 })], publications: [publicationRow({ postId: "live", sourceDraftVersion: 1 })] }),
      postRow({ id: "draft", slug: "draft", drafts: [completeDraft({ postId: "draft", title: "Only a draft" })] }),
      postRow({
        id: "withdrawn",
        slug: "withdrawn",
        drafts: [completeDraft({ postId: "withdrawn", version: 1 })],
        publications: [publicationRow({ postId: "withdrawn", sourceDraftVersion: 1, withdrawnAt: LATER })],
      }),
      postRow({ id: "archived", slug: "archived", archivedAt: LATER, publications: [publicationRow({ postId: "archived" })] }),
    ];
    const html = render(element(BlogTable, { items: items as unknown as Parameters<typeof BlogTable>[0]["items"] }));
    assert.match(html, /Only a draft/);
    assert.match(html, / · Archived/);
    assert.match(html, /Withdrawn/);
    assert.equal(html.match(/>Live</g)?.length, 2, "live means an unwithdrawn edition on an unarchived post, even with newer drafts");
    const row = (slug: string) => {
      const match = new RegExp(`>${slug}(?:<| · Archived<)`).exec(html);
      assert.ok(match, `row ${slug} exists`);
      return html.slice(match.index, html.indexOf("</tr>", match.index));
    };
    assert.match(row("changed"), /Unpublished changes/, "a draft version above the published version is flagged");
    assert.doesNotMatch(row("live"), /Unpublished changes/, "an edition saved at the published version is not flagged");
    assert.doesNotMatch(row("withdrawn"), /Unpublished changes/);
    assert.match(row("draft"), />Draft</);
    assert.match(row("withdrawn"), />Withdrawn</);
    assert.match(row("archived"), / · Archived/);
    assert.equal(html.match(/href="\/admin\/blog\/preview\/[^"]+"/g)?.length, 5, "every post has a preview link");
    assert.equal(html.match(/href="\/admin\/blog\/edit\/[^"]+"/g)?.length, 5, "every post has an edit link");
    assert.equal(html.match(/href="\/en\/blog\/[^"]+"[^>]*target="_blank"/g)?.length, 2, "only live editions link to the public article");
    assert.match(html, /href="\/en\/blog\/live"[^>]*target="_blank"/);
    assert.doesNotMatch(html, /href="\/en\/blog\/archived"/, "an archived post has no public link");
  });
  test("the table flags unpublished changes only when a draft version exceeds its publication", () => {
    const items = [
      postRow({
        id: "changed",
        slug: "changed",
        drafts: [completeDraft({ postId: "changed", version: 2 }), completeDraft({ postId: "changed", locale: "ru", version: 1 })],
        publications: [publicationRow({ postId: "changed", sourceDraftVersion: 1 })],
      }),
      postRow({ id: "live", slug: "live", drafts: [completeDraft({ postId: "live", version: 1 })], publications: [publicationRow({ postId: "live", sourceDraftVersion: 1 })] }),
      postRow({ id: "draft", slug: "draft", drafts: [completeDraft({ postId: "draft", title: "Only a draft" })] }),
    ];
    const html = render(element(BlogTable, { items: items as unknown as Parameters<typeof BlogTable>[0]["items"] }));
    assert.equal(html.match(/Unpublished changes/g)?.length, 1, "only the live edition whose draft moved ahead is flagged");
  });
});

describe("Empty results and pagination", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const LATER = new Date("2026-04-02T10:00:00Z");
  test("the admin table renders an empty state, slug fallback titles and the latest draft timestamp", () => {
    const empty = render(element(BlogTable, { items: [] }));
    assert.match(empty, /No articles found/);

    const fallback = postRow({ drafts: [draftRow({ title: "", summary: "", updatedAt: LATER })], publications: [] });
    const html = render(element(BlogTable, { items: [fallback] as unknown as Parameters<typeof BlogTable>[0]["items"] }));
    assert.match(html, />stable-slug</);
    assert.match(html, /Apr 2, 2026/, "the latest draft update is shown in the site timezone");
    assert.match(html, />Draft</);

    const noDrafts = postRow({ createdAt: FIRST, drafts: [], publications: [] });
    const dated = render(element(BlogTable, { items: [noDrafts] as unknown as Parameters<typeof BlogTable>[0]["items"] }));
    assert.match(dated, /Mar 5, 2026/, "a post without drafts falls back to its creation date");
  });
  test("admin pagination reports result ranges and keeps filter state on navigation links", () => {
    const filters = parseBlogFilters({ limit: "10" });
    const pageTwo = render(element(AdminBlogPagination, { filters, pagination: { page: 2, total: 25, totalPages: 3, limit: 10 } }));
    assert.match(pageTwo, /Showing 11–20 of 25/);
    assert.match(pageTwo, /Page 2 of 3/);
    assert.match(pageTwo, /href="\/admin\/blog"[^>]*>Previous<\/a>/);
    assert.match(pageTwo, /href="\/admin\/blog\?page=3"[^>]*>Next<\/a>/);

    const first = render(element(AdminBlogPagination, { filters, pagination: { page: 1, total: 25, totalPages: 3, limit: 10 } }));
    assert.match(first, /<button[^>]*disabled=""[^>]*>Previous<\/button>/);

    const empty = render(element(AdminBlogPagination, { filters, pagination: { page: 1, total: 0, totalPages: 0, limit: 10 } }));
    assert.match(empty, /No articles found/);
    assert.doesNotMatch(empty, /Page 1 of/);
    assert.doesNotMatch(empty, /Previous|Next/);
  });
});
