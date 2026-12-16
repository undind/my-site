import "../setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { BlogArticleContent } from "@/app/[lang]/(home)/_components/blog/article-content";
import { BlogArticle } from "@/app/[lang]/(home)/_components/blog/blog-article";
import { getPublicBlogAuthor } from "@/lib/blog-author";
import { getBlogHeadings } from "@/lib/blog-content";

import { article, labels } from "../helpers/article";
import { doc, heading, type Node, paragraph } from "../helpers/documents";
import { element, render } from "../helpers/rendering";

describe("Bylines", () => {
  test("public bylines are localized per locale", () => {
    assert.equal(getPublicBlogAuthor("en"), "Sergey Antonov");
    assert.equal(getPublicBlogAuthor("ru"), "Сергей Антонов");
    assert.notEqual(getPublicBlogAuthor("en"), getPublicBlogAuthor("ru"));
  });
});

describe("Body and article layout", () => {
  const FIRST = new Date("2026-03-05T10:00:00Z");
  const LATER = new Date("2026-04-01T10:00:00Z");

  const text = (value: string, marks?: Node["marks"]): Node => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
  const link = (href: string, value: string): Node => text(value, [{ type: "link", attrs: { href } }]);
  const renderContent = (body: ReturnType<typeof doc>) => render(element(BlogArticleContent, { body, copyLabel: labels.copy_code, copiedLabel: labels.copied }));

  test("the renderer preserves emphasis, list starts, code whitespace and link safety rules", () => {
    const html = renderContent(
      doc(
        { type: "paragraph", content: [text("bold", [{ type: "bold" }]), text("italic", [{ type: "italic" }]), text("code", [{ type: "code" }]), { type: "hardBreak" }, text("after break")] },
        { type: "paragraph", content: [link("https://example.com/a", "ext"), link("/projects?x=1#top", "int"), link("mailto:me@example.com", "mail"), link("tel:+79000000000", "tel")] },
        { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [paragraph("third")] }] },
        { type: "bulletList", content: [{ type: "listItem", content: [paragraph("bullet")] }] },
        { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "const  x  = 1;\n  indent()" }] },
        { type: "codeBlock", content: [{ type: "text", text: "plain" }] },
        { type: "blockquote", content: [paragraph("quoted")] },
        { type: "horizontalRule" },
      ),
    );
    assert.match(html, /<p><span><strong>bold<\/strong><\/span><span><em>italic<\/em><\/span><span><code>code<\/code><\/span><br\/><span>after break<\/span><\/p>/);
    assert.match(html, /<a href="https:\/\/example\.com\/a" target="_blank" rel="noopener noreferrer">ext<\/a>/, "external http links open safely in a new tab");
    assert.match(html, /<a href="\/projects\?x=1#top">int<\/a>/, "internal links stay client-side without target");
    assert.match(html, /<a href="mailto:me@example\.com">mail<\/a>/);
    assert.match(html, /<a href="tel:\+79000000000">tel<\/a>/);
    assert.match(html, /<ol start="3"><li><p><span>third<\/span><\/p><\/li><\/ol>/);
    assert.match(html, /<ul><li><p><span>bullet<\/span><\/p><\/li><\/ul>/);
    assert.match(html, /<pre tabindex="0" aria-label="ts"><code class="language-ts">const  x  = 1;\n  indent\(\)<\/code><\/pre>/, "code keeps its whitespace and language");
    assert.match(html, /<pre tabindex="0"><code>plain<\/code><\/pre>/);
    assert.equal(html.match(/<button[^>]*type="button"[^>]*aria-label="Copy code"/g)?.length, 2, "every code block gets a keyboard-accessible copy action");
    assert.match(html, /<blockquote><p><span>quoted<\/span><\/p><\/blockquote>/);
    assert.match(html, /<hr\/>/);
  });
  test("unknown nodes and unregistered images render nothing while registered images keep their alt text and sizes", () => {
    const html = renderContent(
      doc(
        { type: "script", attrs: { src: "https://evil.example/x.js" } },
        { type: "paragraph", content: [{ type: "mention", attrs: { id: "1" }, text: "hidden" }] },
        { type: "image", attrs: { assetKey: "bundled/not-registered", alt: "Missing asset" } },
        { type: "image", attrs: { assetKey: "bundled/pampadu", alt: "Схема архитектуры" } },
      ),
    );
    assert.doesNotMatch(html, /evil\.example|hidden|Missing asset/);
    assert.match(html, /<img src="\/test-blog-image\.png" alt="Схема архитектуры" sizes="\(max-width: 768px\) 100vw, 68ch"/);
  });
  test("rendered heading IDs match the extracted anchors and skip empty headings", () => {
    const body = doc(heading(2, ""), heading(2, "Section"), heading(3, "C++ и C#"), heading(2, "Section"), heading(2, "Section 2"), heading(2, "   "));
    const html = renderContent(body);
    const rendered = Array.from(html.matchAll(/<h([23])(?: id="([^"]*)")?>/g)).map((match) => ({ level: Number(match[1]), id: match[2] }));
    const extracted = getBlogHeadings(body);
    assert.deepEqual(
      rendered.map((entry) => entry.level),
      [2, 2, 3, 2, 2, 2],
    );
    assert.deepEqual(
      rendered.map((entry) => entry.id),
      [undefined, "section", extracted[1].id, "section-2", "section-2-2", undefined],
      "empty headings consume no anchor, so later links target the correct section",
    );
    assert.equal(new Set(rendered.filter((entry) => entry.id).map((entry) => entry.id)).size, 4, "every emitted ID is unique");
    assert.match(extracted[1].id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });
  test("the article shows semantic dates, localized reading time, topics and the revision date only when it changed", () => {
    const html = render(element(BlogArticle, article()));
    assert.match(html, /<article lang="en"/);
    assert.match(html, /<h1[^>]*>A maintainable frontend<\/h1>/);
    assert.match(html, /By Sergey Antonov/);
    assert.match(html, new RegExp(`Published <time dateTime="${FIRST.toISOString()}">March 5, 2026</time>`));
    assert.match(html, /4 min read/);
    assert.doesNotMatch(html, /Updated/, "an unrevised article shows no revision date");
    assert.match(html, /<a href="\/en\/blog\?topic=react"[^>]*>React<\/a>/);
    assert.match(html, /← All articles/);
    assert.doesNotMatch(html, /Next article/);

    const revised = render(element(BlogArticle, article({ post: { revisedAt: LATER } })));
    assert.match(revised, new RegExp(`Updated <time dateTime="${LATER.toISOString()}">Apr 1, 2026, 1:00 PM</time>`));
    const sameInstant = render(element(BlogArticle, article({ post: { revisedAt: FIRST } })));
    assert.doesNotMatch(sameInstant, /Updated/);

    const next = render(element(BlogArticle, article({ nextPost: { slug: "next-slug", title: "Next title" } })));
    assert.match(next, /<a href="\/en\/blog\/next-slug"[^>]*>Next article: Next title →<\/a>/);
    const cover = render(element(BlogArticle, article({ post: { coverKey: "bundled/pampadu", coverAlt: "Pampadu overview" } })));
    assert.match(cover, /<img src="\/test-blog-image\.png" alt="Pampadu overview"/);
  });
  test("the table of contents appears from four H2s, lists only H2s and targets their anchors", () => {
    const three = render(element(BlogArticle, article({ post: { body: doc(heading(2, "One"), heading(2, "Two"), heading(2, "Three"), heading(3, "Deep"), paragraph("x".repeat(40))) } })));
    assert.doesNotMatch(three, /article-contents/);
    const body = doc(heading(2, "One"), heading(2, "Two"), heading(3, "Deep"), heading(2, "Three"), heading(2, "Four"), paragraph("x".repeat(40)));
    const html = render(element(BlogArticle, article({ post: { body } })));
    assert.match(html, /<nav class="toc" aria-labelledby="article-contents">/);
    assert.equal(three.includes("layoutWithToc"), false, "short articles keep the single reading column");
    assert.match(html, /class="layout layoutWithToc"/, "the contents list moves next to the text on wide screens");
    assert.match(html, /<nav class="toc" aria-labelledby="article-contents">([\s\S]*?)<div class="articleBody">/, "the contents stay before the body for narrow screens");
    const ids = getBlogHeadings(body)
      .filter((entry) => entry.level === 2)
      .map((entry) => entry.id);
    assert.deepEqual(
      Array.from(html.matchAll(/<li><a href="#([^"]+)">/g)).map((match) => match[1]),
      ids,
    );
    assert.equal(ids.includes("deep"), false);
    for (const id of ids) assert.ok(html.includes(`<h2 id="${id}">`), `the TOC link for ${id} targets a rendered heading`);
  });
});

describe("Inline formatting and unique anchors", () => {
  const text = (value: string, marks?: Node["marks"]): Node => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
  const renderContent = (body: ReturnType<typeof doc>) => render(element(BlogArticleContent, { body, copyLabel: labels.copy_code, copiedLabel: labels.copied }));

  test("article content nests inline marks, defaults list starts and escapes code content", () => {
    const html = renderContent(
      doc(
        { type: "paragraph", content: [text("both", [{ type: "bold" }, { type: "italic" }]), text(" linked", [{ type: "bold" }, { type: "link", attrs: { href: "https://example.com/x" } }])] },
        { type: "orderedList", content: [{ type: "listItem", content: [paragraph("first")] }] },
        { type: "codeBlock", content: [{ type: "text", text: '<script>alert("x") & more' }] },
      ),
    );
    assert.match(html, /<span><em><strong>both<\/strong><\/em><\/span>/);
    assert.match(html, /<a href="https:\/\/example\.com\/x" target="_blank" rel="noopener noreferrer"><strong> linked<\/strong><\/a>/);
    assert.match(html, /<ol start="1"><li><p><span>first<\/span><\/p><\/li><\/ol>/);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;alert/);
    assert.match(html, /&amp; more/);
    assert.equal(renderContent(doc()), "", "an empty document renders no markup");
  });
  test("the table of contents keeps the nav label id distinct from heading anchors", () => {
    const body = doc(heading(2, "Article contents"), heading(2, "One"), heading(2, "Two"), heading(2, "Three"), paragraph("x".repeat(40)));
    const html = render(element(BlogArticle, article({ post: { body } })));
    const ids = Array.from(html.matchAll(/<h2 id="([^"]+)"/g)).map((match) => match[1]);
    assert.equal(ids.includes("article-contents"), false, "heading anchors must not collide with the TOC label id");
    assert.equal(html.match(/id="article-contents"/g)?.length, 1);
  });
});
