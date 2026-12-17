import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { blogEditorState, diffBlogFields, extractDirtyBlogFields, hasBlogRecoveryDirty, hasDirtyValue, isCreatedArticleRedirect, isNextRedirect, mergeBlogRecovery } from "@/lib/blog-recovery";
import { emptyBlogEdition, type SaveBlogInput } from "@/lib/validations/admin/blog";

import { completeEdition, doc, paragraph } from "../helpers/documents";

const makeValues = (overrides?: { slug?: string; en?: Partial<SaveBlogInput["editions"]["en"]>; ru?: Partial<SaveBlogInput["editions"]["ru"]> }): SaveBlogInput => ({
  slug: overrides?.slug ?? "stable-slug",
  editions: {
    en: { ...completeEdition("English v1"), ...overrides?.en },
    ru: { ...completeEdition("Русский v1"), ...overrides?.ru },
  },
});

describe("Recovery field extraction", () => {
  test("hasDirtyValue and extractDirtyBlogFields ignore false leaves in nested arrays and objects", () => {
    assert.equal(hasDirtyValue(false), false);
    assert.equal(hasDirtyValue(undefined), false);
    assert.equal(hasDirtyValue([false, false]), false);
    assert.equal(hasDirtyValue({ document: { content: [false] } }), false);
    assert.equal(hasDirtyValue([false, true]), true);
    assert.equal(hasDirtyValue({ document: { content: [false, { text: true }] } }), true);

    const dirty = extractDirtyBlogFields({
      slug: false,
      editions: {
        en: { title: false, topics: [false], body: { document: { content: [false] } } },
        ru: { title: true, topics: [false, true] },
      },
    });
    assert.deepEqual(dirty, { slug: false, editions: { en: [], ru: ["title", "topics"] } });
  });
});

describe("Recovered field diffing", () => {
  const baseline = makeValues({
    ru: { topics: ["react", "typescript"], summary: "Старое описание.", seoTitle: "SEO v1", seoDescription: "Описание SEO v1" },
  });

  test("captures every modified field, treating the document and topics as complete values", () => {
    const values: SaveBlogInput = {
      ...baseline,
      editions: {
        ...baseline.editions,
        ru: {
          ...baseline.editions.ru,
          summary: "Новое описание.",
          body: doc(paragraph("Новый русский текст.")),
          topics: ["typescript"],
          seoTitle: "",
        },
      },
    };
    const dirty = diffBlogFields(values, baseline);
    assert.deepEqual(dirty, { slug: false, editions: { en: [], ru: ["summary", "body", "seoTitle", "topics"] } });
    assert.equal(hasBlogRecoveryDirty(dirty), true);
  });

  test("excludes fields reverted to their saved value while keeping cleared fields and removed topics", () => {
    const values: SaveBlogInput = {
      ...baseline,
      editions: {
        ...baseline.editions,
        ru: { ...baseline.editions.ru, seoDescription: "Описание SEO v1", seoTitle: "", topics: [] },
      },
    };
    const dirty = diffBlogFields(values, baseline);
    assert.deepEqual(dirty.editions.ru, ["seoTitle", "topics"], "the reverted SEO description is not an edit");
    assert.equal(hasBlogRecoveryDirty(dirty), true);
  });

  test("slug changes are reported and two blank bodies compare equal", () => {
    const blank = makeValues({ en: { body: emptyBlogEdition().body } });
    const withEmptyParagraph = makeValues({ en: { body: doc(paragraph("")) } });
    const values: SaveBlogInput = { ...blank, slug: "renamed-slug", editions: { ...blank.editions, en: withEmptyParagraph.editions.en } };
    const dirty = diffBlogFields(values, blank);
    assert.deepEqual(dirty, { slug: true, editions: { en: [], ru: [] } });
    assert.deepEqual(diffBlogFields(blank, blank), { slug: false, editions: { en: [], ru: [] } });
    assert.equal(hasBlogRecoveryDirty(diffBlogFields(blank, blank)), false);
  });
});

describe("Editor state from a stored article", () => {
  test("builds values, versions, publication state and a locked published slug from the article row", () => {
    const publishedAt = new Date("2026-12-01T10:00:00Z");
    const withdrawnAt = new Date("2026-12-02T10:00:00Z");
    const ru = completeEdition("Русский заголовок");
    const state = blogEditorState({
      slug: "published-slug",
      publishedAt,
      archivedAt: null,
      drafts: [
        {
          locale: "ru",
          title: ru.title,
          summary: ru.summary,
          body: ru.body,
          coverKey: null,
          coverAlt: "",
          seoTitle: "",
          seoDescription: "",
          topics: ["react"],
          version: 3,
        },
      ],
      publications: [{ locale: "en", sourceDraftVersion: 2, withdrawnAt }],
    });
    assert.deepEqual(state.values, {
      slug: "published-slug",
      editions: { en: emptyBlogEdition(), ru },
    });
    assert.deepEqual(state.versions, { en: 1, ru: 3 }, "a missing translation starts at version 1");
    assert.equal(state.slugLocked, true);
    assert.equal(state.archived, false);
    assert.deepEqual(state.publications, [{ locale: "en", sourceDraftVersion: 2, withdrawnAt }]);
  });
});

describe("Selective recovery merge", () => {
  test("restoring Russian edits keeps a newer English translation and version from the server", () => {
    const serverBaseline = {
      values: makeValues({ en: { title: "English v2 from another tab", summary: "Updated English summary from another tab." } }),
      versions: { en: 2, ru: 1 },
      expectedSlug: "stable-slug",
    };
    const snapshot = {
      values: makeValues({ en: { title: "English v1" }, ru: { title: "Русский несохранённый" } }),
      dirty: extractDirtyBlogFields({ editions: { ru: { title: true } } }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "stable-slug",
    };

    const merged = mergeBlogRecovery(serverBaseline, snapshot);
    assert.deepEqual(merged.values.editions.en, serverBaseline.values.editions.en, "untouched EN keeps the latest server fields");
    assert.equal(merged.values.editions.ru.title, "Русский несохранённый", "locally edited RU title is restored");
    assert.equal(merged.values.editions.ru.summary, serverBaseline.values.editions.ru.summary, "untouched RU fields come from the baseline");
    assert.deepEqual(merged.versions, { en: 2, ru: 1 }, "untouched EN keeps server v2 while edited RU keeps its original v1");
    assert.equal(merged.slugDirty, false);
    assert.equal(merged.expectedSlug, "stable-slug");
  });

  test("restoring Russian edits after another tab updates Russian preserves the original version so save catches the conflict", () => {
    const serverBaseline = {
      values: makeValues({ ru: { title: "Русский v2 из другой вкладки", summary: "Новое описание из другой вкладки." } }),
      versions: { en: 1, ru: 2 },
      expectedSlug: "stable-slug",
    };
    const snapshot = {
      values: makeValues({ ru: { title: "Мой несохранённый русский заголовок", body: doc(paragraph("Мой новый текст.")) } }),
      dirty: extractDirtyBlogFields({ editions: { ru: { title: true, body: true } } }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "stable-slug",
    };

    const merged = mergeBlogRecovery(serverBaseline, snapshot);
    assert.equal(merged.values.editions.ru.title, "Мой несохранённый русский заголовок");
    assert.deepEqual(merged.values.editions.ru.body, doc(paragraph("Мой новый текст.")));
    assert.equal(merged.values.editions.ru.summary, "Новое описание из другой вкладки.");
    assert.deepEqual(merged.versions, { en: 1, ru: 1 }, "edited RU keeps v1 so saving detects the competing v2 draft");
  });

  test("slug edits keep the original expectedSlug while an untouched slug adopts a server rename", () => {
    const serverBaseline = {
      values: makeValues({ slug: "renamed-on-server" }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "renamed-on-server",
    };

    const untouchedSlug = mergeBlogRecovery(serverBaseline, {
      values: makeValues({ slug: "old-slug", ru: { title: "Edited RU" } }),
      dirty: extractDirtyBlogFields({ editions: { ru: { title: true } } }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "old-slug",
    });
    assert.equal(untouchedSlug.values.slug, "renamed-on-server");
    assert.equal(untouchedSlug.expectedSlug, "renamed-on-server");
    assert.equal(untouchedSlug.slugDirty, false);

    const editedSlug = mergeBlogRecovery(serverBaseline, {
      values: makeValues({ slug: "my-new-slug" }),
      dirty: extractDirtyBlogFields({ slug: true }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "old-slug",
    });
    assert.equal(editedSlug.values.slug, "my-new-slug");
    assert.equal(editedSlug.expectedSlug, "old-slug");
    assert.equal(editedSlug.slugDirty, true);
  });

  test("new-article recovery restores only the fields typed before leaving", () => {
    const emptyBaseline = {
      values: { slug: "", editions: { en: emptyBlogEdition(), ru: emptyBlogEdition() } },
      versions: { en: 1, ru: 1 },
      expectedSlug: "",
    };
    const merged = mergeBlogRecovery(emptyBaseline, {
      values: { slug: "draft-slug", editions: { en: { ...emptyBlogEdition(), title: "Draft title" }, ru: emptyBlogEdition() } },
      dirty: extractDirtyBlogFields({ slug: true, editions: { en: { title: true } } }),
    });
    assert.equal(merged.values.slug, "draft-slug");
    assert.equal(merged.values.editions.en.title, "Draft title");
    assert.equal(merged.slugDirty, true);
  });

  test("a recovered edition identical to the fresh server content keeps the server version", () => {
    const sharedTitle = "Одинаковый заголовок";
    const serverBaseline = {
      values: makeValues({ ru: { title: sharedTitle } }),
      versions: { en: 1, ru: 2 },
      expectedSlug: "stable-slug",
    };
    const merged = mergeBlogRecovery(serverBaseline, {
      values: makeValues({ ru: { title: sharedTitle } }),
      dirty: extractDirtyBlogFields({ editions: { ru: { title: true } } }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "stable-slug",
    });
    assert.deepEqual(merged.values.editions.ru, serverBaseline.values.editions.ru, "the identical recovered content matches the server edition");
    assert.deepEqual(merged.versions, { en: 1, ru: 2 }, "identical content keeps the newer server version so later edits do not conflict");
  });

  test("identical recovered edits leave no unsaved differences requiring another save", () => {
    const sharedTitle = "Одинаковый заголовок";
    const serverBaseline = {
      values: makeValues({ ru: { title: sharedTitle } }),
      versions: { en: 1, ru: 2 },
      expectedSlug: "stable-slug",
    };
    const merged = mergeBlogRecovery(serverBaseline, {
      values: makeValues({ ru: { title: sharedTitle } }),
      dirty: extractDirtyBlogFields({ editions: { ru: { title: true } } }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "stable-slug",
    });

    const remaining = diffBlogFields(merged.values, serverBaseline.values);
    assert.equal(hasBlogRecoveryDirty(remaining), false);
    assert.deepEqual(remaining, { slug: false, editions: { en: [], ru: [] } });
  });

  test("a slug rename recovered after publication keeps the published slug and reports the skipped rename", () => {
    const serverBaseline = {
      values: makeValues({ slug: "published-slug", en: { title: "Published English" }, ru: { title: "Fresh Russian" } }),
      versions: { en: 2, ru: 1 },
      expectedSlug: "published-slug",
      slugLocked: true,
    };
    const merged = mergeBlogRecovery(serverBaseline, {
      values: makeValues({ slug: "local-rename", en: { title: "Recovered English" }, ru: { title: "Local Russian" } }),
      dirty: extractDirtyBlogFields({ slug: true, editions: { en: { title: true }, ru: { title: true } } }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "original-slug",
    });
    assert.equal(merged.values.slug, "published-slug", "the published slug is kept");
    assert.equal(merged.expectedSlug, "published-slug", "publishing later still targets the published slug");
    assert.equal(merged.slugDirty, false, "a rejected rename is not retried on save");
    assert.equal(merged.slugRenameSkipped, true);
    assert.equal(merged.values.editions.en.title, "Recovered English");
    assert.equal(merged.values.editions.ru.title, "Local Russian");
    assert.deepEqual(merged.versions, { en: 1, ru: 1 }, "edited editions keep their original versions");
  });

  test("a rename skipped because of publication leaves other fields clean when they differ only in slug", () => {
    const serverBaseline = {
      values: makeValues({ slug: "published-slug" }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "published-slug",
      slugLocked: true,
    };
    const merged = mergeBlogRecovery(serverBaseline, {
      values: makeValues({ slug: "local-rename" }),
      dirty: extractDirtyBlogFields({ slug: true }),
      versions: { en: 1, ru: 1 },
      expectedSlug: "published-slug",
    });
    assert.deepEqual(merged.values, serverBaseline.values);
    assert.equal(merged.slugDirty, false);
    assert.equal(merged.slugRenameSkipped, true);
  });
});

describe("Created-article redirect detection", () => {
  test("recognizes only Next.js redirects to an article edit route", () => {
    assert.equal(isNextRedirect({ digest: "NEXT_REDIRECT;replace;/admin;307;" }), true);
    assert.equal(isNextRedirect({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" }), false);
    assert.equal(isNextRedirect(new Error("Network error")), false);
    assert.equal(isCreatedArticleRedirect({ digest: "NEXT_REDIRECT;push;/admin/blog/edit/post-123;307;" }), true);
    assert.equal(isCreatedArticleRedirect({ digest: "NEXT_REDIRECT;replace;/admin/blog/edit/cm123abc;303;" }), true);
    assert.equal(isCreatedArticleRedirect({ digest: "NEXT_REDIRECT;replace;/admin;307;" }), false, "auth redirect does not count as created");
    assert.equal(isCreatedArticleRedirect({ digest: "NEXT_REDIRECT;push;/admin/blog/create;307;" }), false);
    assert.equal(isCreatedArticleRedirect({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" }), false);
    assert.equal(isCreatedArticleRedirect(new Error("Network error")), false);
    assert.equal(isCreatedArticleRedirect(null), false);
  });
});
