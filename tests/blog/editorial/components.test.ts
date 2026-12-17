import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { BlogFiltersForm } from "@/app/admin/_components/blog/filters";
import { BlogPagination as AdminBlogPagination } from "@/app/admin/_components/blog/pagination";
import { BlogTable } from "@/app/admin/_components/blog/table";
import { parseBlogFilters } from "@/lib/validations/admin/blog-filters";

import { doc, paragraph } from "../helpers/documents";
import { element, render } from "../helpers/rendering";
import { completeDraft, draftRow, postRow, publicationRow } from "../helpers/rows";

type Items = Parameters<typeof BlogTable>[0]["items"];

/** The table is desktop-only and the cards are phone-only, so both views are checked side by side. */
function splitViews(html: string) {
  const table = html.slice(html.indexOf("<table"), html.indexOf("</table>") + "</table>".length);
  const cards = html.slice(html.indexOf('<ul class="flex list-none'), html.lastIndexOf("</ul>") + "</ul>".length);
  assert.ok(table.startsWith("<table"), "the wide view renders a table");
  assert.ok(cards.includes("<li"), "the narrow view renders cards");
  assert.match(html.slice(0, html.indexOf("<table")), /class="hidden lg:block"/, "the table is hidden on narrow screens");
  assert.match(cards.slice(0, 120), /lg:hidden/, "the cards are hidden on wide screens");
  return { table, cards };
}

/** The row block of one view that links to the editor for the given post id. */
function rowFor(view: string, tag: "tr" | "li", id: string) {
  const chunks = view
    .split(`<${tag}`)
    .slice(1)
    .map((chunk) => `<${tag}${chunk.split(`</${tag}>`)[0]}`);
  const row = chunks.find((chunk) => chunk.includes(`/admin/blog/edit/${id}"`) || chunk.includes(`/admin/blog/edit/${id}?`));
  assert.ok(row, `a ${tag} row for ${id} exists`);
  return row!;
}

describe("Publication badges", () => {
  const LATER = new Date("2026-04-01T10:00:00Z");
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
    postRow({ id: "archived", slug: "archived", archivedAt: LATER, drafts: [completeDraft({ postId: "archived" })], publications: [publicationRow({ postId: "archived" })] }),
    postRow({ id: "blank", slug: "blank", drafts: [draftRow({ postId: "blank" })] }),
  ];
  const html = render(element(BlogTable, { items: items as unknown as Items }));
  const { table, cards } = splitViews(html);

  test("the wide table reports live, withdrawn, draft and empty editions with unpublished changes", () => {
    assert.match(table, /Only a draft/);
    assert.match(table, / · Archived/);
    assert.equal(table.match(/>Live</g)?.length, 2, "live means an unwithdrawn edition on an unarchived post, even with newer drafts");
    assert.equal(table.match(/>Withdrawn</g)?.length, 2, "a withdrawn edition and an archived post are not live");
    assert.match(rowFor(table, "tr", "changed"), /Unpublished changes/, "a draft version above the published version is flagged");
    assert.doesNotMatch(rowFor(table, "tr", "live"), /Unpublished changes/, "an edition saved at the published version is not flagged");
    assert.doesNotMatch(rowFor(table, "tr", "withdrawn"), /Unpublished changes/);
    assert.match(rowFor(table, "tr", "draft"), />Draft</);
    assert.match(rowFor(table, "tr", "withdrawn"), />Withdrawn</);
    assert.match(rowFor(table, "tr", "blank"), />Empty</, "a translation nobody started is reported as empty");
    assert.match(rowFor(table, "tr", "archived"), / · Archived/);
    assert.equal(table.match(/href="\/admin\/blog\/preview\/[^"]+"/g)?.length, 6, "every post has a preview link");
    assert.equal(table.match(/href="\/admin\/blog\/edit\/[^"]+"/g)?.length, 6, "every post has an edit link");
    assert.equal(table.match(/href="\/en\/blog\/[^"]+"[^>]*target="_blank"/g)?.length, 2, "only live editions link to the public article");
    assert.match(rowFor(table, "tr", "live"), /href="\/en\/blog\/live"[^>]*target="_blank"/);
    assert.doesNotMatch(table, /href="\/en\/blog\/archived"/, "an archived post has no public link");
  });

  test("the phone cards repeat the same states, keep the actions labelled and hide the slug in details", () => {
    assert.match(rowFor(cards, "li", "changed"), /EN Live · Unpublished changes/);
    assert.match(rowFor(cards, "li", "changed"), /RU Empty/);
    assert.doesNotMatch(rowFor(cards, "li", "live"), /Unpublished changes/);
    assert.match(rowFor(cards, "li", "draft"), /EN Draft/);
    assert.match(rowFor(cards, "li", "withdrawn"), /EN Withdrawn/);
    assert.match(rowFor(cards, "li", "blank"), /EN Empty/);
    assert.match(rowFor(cards, "li", "archived"), / · Archived/);
    assert.equal(cards.match(/EN Live/g)?.length, 2, "live editions are marked on cards too");
    for (const id of ["changed", "live", "draft", "withdrawn", "archived", "blank"]) {
      const card = rowFor(cards, "li", id);
      assert.match(card, /href="\/admin\/blog\/preview\//, `preview action for ${id}`);
      assert.match(card, /aria-label="Preview [^"]+"/, `a labelled preview action for ${id}`);
      assert.match(card, />Preview<\/a>/, `a visible Preview label for ${id}`);
      assert.match(card, />Edit<\/a>/, `a visible Edit label for ${id}`);
    }
    assert.match(rowFor(cards, "li", "changed"), />EN<\/a>/, "a published translation is labelled with its language");
    assert.match(rowFor(cards, "li", "live"), /href="\/en\/blog\/live"[^>]*target="_blank"/);
    assert.doesNotMatch(cards, /href="\/en\/blog\/archived"/, "an archived post has no public link on phones either");
    assert.match(rowFor(cards, "li", "live"), /<details/, "the slug moves into a disclosure");
    assert.match(rowFor(cards, "li", "live"), /break-all/, "long slugs wrap instead of widening the card");
  });

  test("the table flags unpublished changes only when a draft version exceeds its publication", () => {
    const mixed = [
      postRow({
        id: "changed",
        slug: "changed",
        drafts: [completeDraft({ postId: "changed", version: 2 }), completeDraft({ postId: "changed", locale: "ru", version: 1 })],
        publications: [publicationRow({ postId: "changed", sourceDraftVersion: 1 })],
      }),
      postRow({ id: "live", slug: "live", drafts: [completeDraft({ postId: "live", version: 1 })], publications: [publicationRow({ postId: "live", sourceDraftVersion: 1 })] }),
      postRow({ id: "draft", slug: "draft", drafts: [completeDraft({ postId: "draft", title: "Only a draft" })] }),
    ];
    const mixedHtml = render(element(BlogTable, { items: mixed as unknown as Items }));
    assert.equal(mixedHtml.match(/Unpublished changes/g)?.length, 2, "only the live edition whose draft moved ahead is flagged, once per view");
  });
});

describe("Preview links", () => {
  test("the preview and edit links carry the language of the translation the table shows", () => {
    const items = [
      postRow({ id: "english", slug: "english", drafts: [completeDraft({ postId: "english", title: "English headline" }), draftRow({ postId: "english", locale: "ru" })] }),
      postRow({ id: "russian", slug: "russian", drafts: [draftRow({ postId: "russian" }), completeDraft({ postId: "russian", locale: "ru", title: "Русский заголовок" })] }),
      postRow({ id: "body-only", slug: "body-only", drafts: [draftRow({ postId: "body-only" }), completeDraft({ postId: "body-only", locale: "ru", title: "", summary: "" })] }),
      postRow({
        id: "short-body",
        slug: "short-body",
        drafts: [draftRow({ postId: "short-body", body: doc({ type: "paragraph" }) }), draftRow({ postId: "short-body", locale: "ru", body: doc(paragraph("Черновик")) })],
      }),
      postRow({ id: "both", slug: "both", drafts: [completeDraft({ postId: "both", title: "Newest English" }), completeDraft({ postId: "both", locale: "ru", title: "Русский заголовок" })] }),
    ];
    const html = render(element(BlogTable, { items: items as unknown as Items }));
    const { table, cards } = splitViews(html);
    for (const [view, tag] of [
      [table, "tr"],
      [cards, "li"],
    ] as const) {
      assert.match(rowFor(view, tag, "english"), /href="\/admin\/blog\/preview\/english\?lang=en"/);
      assert.match(rowFor(view, tag, "russian"), /href="\/admin\/blog\/preview\/russian\?lang=ru"/);
      assert.match(rowFor(view, tag, "body-only"), /href="\/admin\/blog\/preview\/body-only\?lang=ru"/, "a filled body wins over an empty translation");
      assert.match(rowFor(view, tag, "short-body"), /href="\/admin\/blog\/preview\/short-body\?lang=ru"/, "even a short body wins over a blank Tiptap paragraph");
      assert.match(rowFor(view, tag, "both"), /href="\/admin\/blog\/preview\/both\?lang=en"/, "two filled translations preview the headline the table shows");
      assert.match(rowFor(view, tag, "english"), /href="\/admin\/blog\/edit\/english\?lang=en"/, "editing opens the same translation as the preview");
      assert.match(rowFor(view, tag, "russian"), /href="\/admin\/blog\/edit\/russian\?lang=ru"/);
      assert.match(rowFor(view, tag, "body-only"), /href="\/admin\/blog\/edit\/body-only\?lang=ru"/, "an empty translation with article text is never opened for editing");
      assert.match(rowFor(view, tag, "short-body"), /href="\/admin\/blog\/edit\/short-body\?lang=ru"/);
      assert.match(rowFor(view, tag, "both"), /href="\/admin\/blog\/edit\/both\?lang=en"/);
    }
    assert.match(rowFor(cards, "li", "short-body"), /EN Empty/, "an empty Tiptap paragraph counts as empty");
    assert.match(rowFor(cards, "li", "short-body"), /RU Draft/, "a short body counts as a started draft");
    assert.match(table, /Newest English/);
    assert.match(cards, /Newest English/);
  });
});

describe("Empty results and pagination", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const LATER = new Date("2026-04-02T10:00:00Z");
  test("the admin table renders an empty state, slug fallback titles and the latest draft timestamp", () => {
    const empty = render(element(BlogTable, { items: [] }));
    assert.match(empty, /No articles found/);
    assert.doesNotMatch(empty, /<table/, "an empty result renders one state instead of two empty views");

    const fallback = postRow({ drafts: [draftRow({ title: "", summary: "", updatedAt: LATER })], publications: [] });
    const html = render(element(BlogTable, { items: [fallback] as unknown as Items }));
    assert.match(html, />stable-slug</);
    assert.match(html, /Apr 2, 2026/, "the latest draft update is shown in the site timezone");
    assert.match(html, />Empty</, "a translation without content is reported as empty");

    const noDrafts = postRow({ createdAt: FIRST, drafts: [], publications: [] });
    const dated = render(element(BlogTable, { items: [noDrafts] as unknown as Items }));
    assert.match(dated, /Mar 5, 2026/, "a post without drafts falls back to its creation date");
    assert.match(dated, /href="\/admin\/blog\/preview\/post-1"/, "a post without drafts previews without a language parameter");
    assert.match(dated, /href="\/admin\/blog\/edit\/post-1"/, "a post without drafts is edited without a language parameter too");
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

describe("Filter badge", () => {
  test("the badge counts the filters applied in the URL", () => {
    const applied = render(element(BlogFiltersForm, { filters: parseBlogFilters({ status: "published", limit: "25" }) }));
    assert.match(applied, /aria-label="Filters, 2 active"/);
    assert.match(applied, /Filters \(2\)/);

    const none = render(element(BlogFiltersForm, { filters: parseBlogFilters({}) }));
    assert.match(none, /aria-label="Filters"/);
    assert.doesNotMatch(none, /Filters \(/);
  });
});
