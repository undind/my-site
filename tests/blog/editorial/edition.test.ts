import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { adminBlogLocale, adminBlogLocalePreference, blogEditionStatusLabels, getBlogEditionState, pickBlogEdition } from "@/lib/blog-edition";

import { doc, paragraph } from "../helpers/documents";
import { completeDraft, draftRow, publicationRow } from "../helpers/rows";

describe("Admin language fallback", () => {
  test("the table, the editor and the preview pick the same translation and keep an explicit choice", () => {
    const englishOnly = [completeDraft({ locale: "en" }), draftRow({ locale: "ru" })];
    assert.equal(adminBlogLocale(englishOnly), "en", "a headline wins over an empty translation");
    assert.equal(adminBlogLocale(englishOnly, "ru"), "ru", "an explicit language is kept even when that translation is empty");

    const russianOnly = [draftRow({ locale: "en" }), completeDraft({ locale: "ru", title: "Русский заголовок" })];
    assert.equal(adminBlogLocale(russianOnly), "ru", "a Russian-only article opens its Russian draft");
    assert.equal(adminBlogLocale(russianOnly, "en"), "en");
    assert.equal(adminBlogLocale(russianOnly, "de"), "ru", "an unsupported language falls back to the table's choice");
    assert.equal(adminBlogLocale(russianOnly, null), "ru");

    const bodyOnly = [draftRow({ locale: "en" }), completeDraft({ locale: "ru", title: "", summary: "" })];
    assert.equal(adminBlogLocale(bodyOnly), "ru", "without headlines the started translation wins");

    const shortBody = [draftRow({ locale: "en" }), { ...draftRow({ locale: "ru" }), body: doc(paragraph("Черновик")) }];
    assert.equal(adminBlogLocale(shortBody), "ru", "a short body counts as started, an empty paragraph does not");

    const bilingual = [completeDraft({ locale: "en" }), completeDraft({ locale: "ru", title: "Русский заголовок" })];
    assert.equal(adminBlogLocale(bilingual), adminBlogLocalePreference[0]);
    assert.equal(pickBlogEdition(bilingual, adminBlogLocalePreference)?.locale, "en", "the fallback is the table's own pick");
    assert.equal(adminBlogLocale(bilingual, "ru"), "ru");

    assert.equal(adminBlogLocale([]), "ru", "without translations the first supported locale is used");
  });
});

describe("Shared edition status", () => {
  const LATER = new Date("2026-04-01T10:00:00Z");

  test("empty, started, live, withdrawn, archived and revised editions share one rule", () => {
    assert.deepEqual(getBlogEditionState({ draft: draftRow(), publication: null }), { status: "empty", live: false, changed: false }, "a blank translation is empty");
    assert.deepEqual(
      getBlogEditionState({ draft: { ...draftRow(), body: doc({ type: "paragraph" }) }, publication: null }),
      { status: "empty", live: false, changed: false },
      "an empty Tiptap paragraph is still empty",
    );
    assert.deepEqual(
      getBlogEditionState({ draft: { ...draftRow(), body: doc(paragraph("Черновик")) }, publication: null }),
      { status: "draft", live: false, changed: false },
      "a short body-only translation is a draft",
    );
    assert.deepEqual(getBlogEditionState({ draft: completeDraft(), publication: null }), { status: "draft", live: false, changed: false });

    assert.deepEqual(
      getBlogEditionState({ draft: completeDraft({ version: 1 }), publication: publicationRow({ sourceDraftVersion: 1 }) }),
      { status: "live", live: true, changed: false },
      "a saved draft at the published version is live without pending changes",
    );
    assert.deepEqual(
      getBlogEditionState({ draft: completeDraft({ version: 2 }), publication: publicationRow({ sourceDraftVersion: 1 }) }),
      { status: "live", live: true, changed: true },
      "a saved draft ahead of the publication awaits publication",
    );
    assert.deepEqual(
      getBlogEditionState({ draft: completeDraft({ version: 1 }), publication: publicationRow({ sourceDraftVersion: 1, withdrawnAt: LATER }) }),
      { status: "withdrawn", live: false, changed: false },
      "a withdrawn publication is not live",
    );
    assert.deepEqual(
      getBlogEditionState({ draft: completeDraft({ version: 1 }), publication: publicationRow({ sourceDraftVersion: 1 }), archived: true }),
      { status: "withdrawn", live: false, changed: false },
      "an archived article is not live",
    );
    assert.deepEqual(getBlogEditionState({ draft: undefined, publication: null }), { status: "empty", live: false, changed: false }, "a missing draft is empty");
    assert.deepEqual(blogEditionStatusLabels, { live: "Live", withdrawn: "Withdrawn", draft: "Draft", empty: "Empty" });
  });
});
