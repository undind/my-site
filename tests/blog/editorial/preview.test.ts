import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { BlogArticle } from "@/app/[lang]/(home)/_components/blog/blog-article";
import BlogPreviewPage, { dynamic as previewDynamic, metadata as previewMetadata } from "@/app/admin/(home)/blog/preview/[id]/page";

import { article } from "../helpers/article";
import { doc, paragraph } from "../helpers/documents";
import { element, render } from "../helpers/rendering";
import { previewProps } from "../helpers/routes";
import { completeDraft, draftRow, postRow, publicationRow } from "../helpers/rows";
import { prisma, resetTestState } from "../helpers/state";

describe("Access and visibility", () => {
  const LATER = new Date("2026-04-01T10:00:00Z");
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
  const isNotFound = (error: unknown) => error instanceof Error && "digest" in error && error.digest === NOT_FOUND;
  test("the private preview is authenticated, uncacheable, excluded from indexing and renders the draft through the shared article component", async () => {
    assert.equal(previewDynamic, "force-dynamic");
    assert.deepEqual(previewMetadata.robots, { index: false, follow: false, nocache: true });

    resetTestState(null);
    await assert.rejects(BlogPreviewPage({ params: Promise.resolve({ id: "post-1" }), searchParams: Promise.resolve({ lang: "ru" }) }), /redirect:\/admin/);
    assert.equal(prisma.blogPost.findFirst.calls.length, 0, "anonymous preview requests never reach the database");

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ publications: [publicationRow({ sourceDraftVersion: 1 })] }));
    const changed = render(await BlogPreviewPage({ params: Promise.resolve({ id: "post-1" }), searchParams: Promise.resolve({ lang: "ru" }) }));
    assert.match(changed, /RU · есть неопубликованные изменения/, "the banner names the language and uses the localized dictionary");
    assert.match(changed, /<article lang="ru"/);
    assert.match(changed, /Русский заголовок/);
    assert.match(changed, /Enough useful article text/, "preview and live rendering use the same article component");
    assert.match(changed, /Автор: Сергей Антонов/);
    assert.match(changed, /href="\/admin\/blog\/edit\/post-1\?lang=ru"/, "returning from the preview keeps the language being previewed");
    assert.match(changed, /<a href="\?lang=en"[^>]*>EN<\/a>/);
    assert.match(changed, /href="\?lang=ru" aria-current="page"[^>]*>RU<\/a>/);

    const live = render(await BlogPreviewPage({ params: Promise.resolve({ id: "post-1" }), searchParams: Promise.resolve({ lang: "en" }) }));
    assert.match(live, /Private preview: EN · matches the live edition/);

    prisma.blogPost.findFirst.mockResolvedValue(postRow({ archivedAt: LATER, publications: [publicationRow({ sourceDraftVersion: 1 })] }));
    assert.match(
      render(await BlogPreviewPage({ params: Promise.resolve({ id: "post-1" }), searchParams: Promise.resolve({ lang: "en" }) })),
      /contains unpublished changes/,
      "an archived parent is not live",
    );

    const fallback = render(await BlogPreviewPage({ params: Promise.resolve({ id: "post-1" }), searchParams: Promise.resolve({ lang: "de" }) }));
    assert.match(fallback, /<article lang="en"/, "an unknown language opens the translation the admin table shows a headline for");

    prisma.blogPost.findFirst.mockResolvedValue(null);
    await assert.rejects(BlogPreviewPage({ params: Promise.resolve({ id: "missing" }), searchParams: Promise.resolve({}) }), isNotFound);
  });
});

describe("Navigation and fallback language", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const LATER = new Date("2026-04-02T10:00:00Z");
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
  const isNotFound = (error: unknown) => error instanceof Error && (error as Error & { digest?: string }).digest === NOT_FOUND;

  test("preview articles show the state banner, hide public navigation and keep the edit link", () => {
    const preview = render(
      element(
        BlogArticle,
        article({
          preview: true,
          hasUnpublishedChanges: true,
          backHref: "/admin/blog/edit/post-1",
          nextPost: { slug: "next-story", title: "Next story" },
        }),
      ),
    );
    assert.match(preview, /Private preview: EN · contains unpublished changes/);
    assert.equal(preview.match(/href="\/admin\/blog\/edit\/post-1"/g)?.length, 2, "both preview back links lead to the editor");
    assert.doesNotMatch(preview, /← All articles/, "the reading back link is hidden in preview");
    assert.doesNotMatch(preview, /Next article/, "preview does not advertise the next public article");
    assert.doesNotMatch(preview, /href="\/en\/blog"/, "preview does not link to the public archive");
    assert.match(preview, /href="\/en\/blog\?topic=react"/);

    const live = render(element(BlogArticle, article({ preview: true, post: { topics: [] } })));
    assert.match(live, /Private preview: EN · matches the live edition/);
    assert.doesNotMatch(live, /\?topic=/, "an untagged post renders without topic links");
  });
  test("preview falls back to the first supported locale, names untitled drafts and flags missing or withdrawn publications", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [completeDraft({ locale: "en" })] }));
    await assert.rejects(BlogPreviewPage(previewProps("ru")), isNotFound);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [draftRow({ title: "", summary: "", savedAt: FIRST })] }));
    const untitled = render(await BlogPreviewPage(previewProps("en")));
    assert.match(untitled, /Untitled draft/);
    assert.match(untitled, /Private preview: EN · contains unpublished changes/);
    assert.match(untitled, /March 5, 2026/);
    assert.match(untitled, /Back to editor/);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [completeDraft({ version: 1 })], publications: [publicationRow({ sourceDraftVersion: 1, withdrawnAt: LATER })] }));
    const withdrawn = render(await BlogPreviewPage(previewProps("en")));
    assert.match(withdrawn, /contains unpublished changes/, "a withdrawn publication is never treated as the live edition");
  });
  test("short text wins over an empty paragraph before a draft is ready to publish", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [draftRow({ body: doc({ type: "paragraph" }) }), draftRow({ locale: "ru", body: doc(paragraph("Привет")) })] }));
    const html = render(await BlogPreviewPage(previewProps()));
    assert.match(html, /<article lang="ru"/);
    assert.match(html, /Привет/);
  });
  test("a direct preview link opens the translation the table headlines while an explicit language is always kept", async () => {
    prisma.blogPost.findFirst.mockResolvedValue(postRow());
    const both = render(await BlogPreviewPage(previewProps()));
    assert.match(both, /<article lang="en"/, "two filled translations open the one the table shows a headline for");
    assert.match(both, /A maintainable frontend/);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [draftRow(), completeDraft({ locale: "ru", title: "Русский заголовок" })] }));
    const russianOnly = render(await BlogPreviewPage(previewProps()));
    assert.match(russianOnly, /<article lang="ru"/, "an article written only in Russian opens its Russian draft");
    assert.match(russianOnly, /Русский заголовок/);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [draftRow(), completeDraft({ locale: "ru", title: "", summary: "" })] }));
    const bodyOnly = render(await BlogPreviewPage(previewProps()));
    assert.match(bodyOnly, /<article lang="ru"/, "without headlines the translation with article text wins");
    assert.match(bodyOnly, /Enough useful article text/);

    resetTestState();
    prisma.blogPost.findFirst.mockResolvedValue(postRow({ drafts: [completeDraft({ locale: "en" }), draftRow({ locale: "ru" })] }));
    const explicit = render(await BlogPreviewPage(previewProps("ru")));
    assert.match(explicit, /<article lang="ru"/, "an explicit language is kept even when that translation is still empty");
    assert.match(explicit, /Untitled draft/);
  });
});
