import "../setup/assets";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import {
  BLOG_BODY_LIMIT,
  type BlogDocument,
  blogTopics,
  cloneEmptyBlogDocument,
  emptyBlogDocument,
  getBlogHeadings,
  getBlogPlainText,
  getBlogReadingTime,
  hasBlogContent,
  isBlogAssetKey,
  isBlogTopic,
  isSafeBlogHref,
  validateBlogDocument,
} from "@/lib/blog-content";
import { getBlogAsset, getBlogAssetOptions, isRegisteredBlogAsset } from "@/lib/blog-media";
import { emptyBlogEdition, publishBlogEditionSchema } from "@/lib/validations/admin/blog";

import { heading, type Node, paragraph } from "../helpers/documents";

describe("Document basics", () => {
  function document(...content: BlogDocument["document"]["content"]): BlogDocument {
    return { formatVersion: 1, document: { type: "doc", content } };
  }
  test("unsupported nodes, unsafe links, and invalid media have actionable errors", () => {
    assert.match(validateBlogDocument(document({ type: "script", attrs: { src: "x" } })).join(" "), /Unsupported article node/);
    const linked = document({ type: "paragraph", content: [{ type: "text", text: "bad", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] });
    assert.match(validateBlogDocument(linked).join(" "), /Unsafe or invalid article link/);
    const image = document({ type: "image", attrs: { assetKey: "bundled/diagram", alt: "" } });
    assert.match(validateBlogDocument(image, { isAssetRegistered: () => false }).join(" "), /Unregistered article image|alt text/);
  });
  test("heading anchors support Cyrillic, Latin, and duplicate titles", () => {
    const body = document(
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Производительность React" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Производительность React" }] },
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Result" }] },
    );
    const headings = getBlogHeadings(body);
    assert.equal(headings.length, 3);
    assert.ok(headings[0].id.length > 0);
    assert.equal(new Set(headings.map((heading) => heading.id)).size, 3);
    assert.deepEqual(headings, getBlogHeadings(body));
  });
  test("plain text and reading time come from each displayed edition", () => {
    const en = document(paragraph("one two three"));
    const ru = document(paragraph("раз два три четыре"));
    assert.equal(getBlogPlainText(en), "one two three");
    assert.equal(getBlogReadingTime(en), 1);
    assert.equal(getBlogReadingTime(ru), 1);
    const long = document(paragraph(Array.from({ length: 401 }, (_, index) => `word${index}`).join(" ")));
    assert.equal(getBlogReadingTime(long), 3);
  });
});

describe("Structure and limits", () => {
  function document(...content: Node[]): BlogDocument {
    return { formatVersion: 1, document: { type: "doc", content } };
  }
  const linked = (href: string, text = "link"): Node => ({ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }] });
  const image = (attrs: Record<string, unknown>): Node => ({ type: "image", attrs });
  const validate = (...content: unknown[]) => validateBlogDocument({ formatVersion: 1, document: { type: "doc", content } }).join(" ");
  const invalidDocument = (...content: unknown[]): unknown => ({ formatVersion: 1, document: { type: "doc", content } });
  test("format version and document shape are enforced before anything else", () => {
    assert.match(validateBlogDocument(undefined).join(" "), /required/);
    assert.match(validateBlogDocument(null).join(" "), /versioned document/);
    assert.match(validateBlogDocument("text").join(" "), /versioned document/);
    assert.match(validateBlogDocument({ formatVersion: 1, document: { type: "paragraph", content: [] } }).join(" "), /Tiptap doc node/);
    assert.match(validateBlogDocument({ formatVersion: 2, document: { type: "doc", content: [] } }).join(" "), /Expected version 1/);
    assert.deepEqual(validateBlogDocument(document()), []);
    assert.match(validateBlogDocument({ formatVersion: 1, document: { type: "doc", content: "not an array" } }).join(" "), /Tiptap doc node/);
    assert.match(validate({ type: "paragraph", content: "not an array" }), /paragraph content must be an array/);
    assert.match(validateBlogDocument(document(paragraph("x".repeat(BLOG_BODY_LIMIT)))).join(" "), /exceeds 200,000 characters/);
  });
  test("node placement rules reject blocks in the wrong container", () => {
    assert.match(validate({ type: "hardBreak" }), /hardBreak node is not allowed inside doc/);
    assert.match(validate({ type: "image", attrs: { assetKey: "bundled/a", alt: "Diagram" }, content: [paragraph("x")] }), /image nodes cannot have children/);
    assert.match(validate({ type: "horizontalRule", content: [paragraph("x")] }), /horizontalRule nodes cannot have children/);
    assert.match(validate({ type: "paragraph", content: [{ type: "paragraph" }] }), /paragraph node is not allowed inside paragraph/);
    assert.match(validate({ type: "listItem", content: [paragraph("x")] }), /listItem node is not allowed inside doc/);
    assert.match(validate({ type: "codeBlock", content: [paragraph("x")] }), /paragraph node is not allowed inside codeBlock/);
    assert.match(validate({ type: "heading", attrs: { level: 2 }, text: "direct text" }), /heading nodes cannot contain direct text/);
    assert.match(validate({ type: "paragraph", content: [{ type: "text", text: 42 }] }), /Text nodes must contain a string/);
    assert.deepEqual(
      validateBlogDocument(
        invalidDocument({
          type: "blockquote",
          content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [paragraph("deep")] }] }] }] }],
        }),
      ),
      [],
    );
  });
  test("only H2 and H3 headings and sane list starts are accepted", () => {
    for (const level of [1, 4, 6, undefined, "h2"]) assert.match(validate({ type: "heading", attrs: { level }, content: [] }), /Only H2 and H3/);
    assert.deepEqual(validateBlogDocument(document({ type: "heading", attrs: { level: "3" }, content: [] })), []);
    for (const start of [0, -1, 1.5, 10_000, "3", null]) assert.match(validate({ type: "orderedList", attrs: { start }, content: [] }), /Ordered-list starts/);
    for (const start of [1, 9999]) assert.deepEqual(validateBlogDocument(document({ type: "orderedList", attrs: { start }, content: [] })), []);
    assert.deepEqual(validateBlogDocument(document({ type: "orderedList", content: [] })), []);
  });
  test("marks are limited to bold, italic, code and safe links", () => {
    assert.deepEqual(validateBlogDocument(document({ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "bold" }, { type: "italic" }, { type: "code" }] }] })), []);
    assert.match(validate({ type: "paragraph", content: [{ type: "text", text: "x", marks: "bold" }] }), /Text marks must be an array/);
    assert.match(validate({ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: 42 } }] }] }), /Unsafe or invalid article link/);
    assert.match(validate({ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "underline" }] }] }), /Unsupported text mark: underline/);
    assert.match(validate({ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link" }] }] }), /Unsafe or invalid article link: missing URL/);

    for (const href of [
      "javascript:alert(1)",
      "data:text/html,x",
      "vbscript:x",
      "file:///etc/passwd",
      "//evil.com",
      "/\\evil",
      "#section",
      "https://user:pw@example.com",
      "ftp://example.com",
      "",
      "   ",
      "https://exa\tmple.com",
    ]) {
      assert.equal(isSafeBlogHref(href), false, href);
      assert.match(validateBlogDocument(document(linked(href))).join(" "), /Unsafe or invalid article link/);
    }
    for (const href of ["/projects", "/en/blog/slug?q=1#top", "https://example.com/a?b=1", "HTTP://example.com", "mailto:me@example.com", "tel:+79000000000", " https://example.com "]) {
      assert.equal(isSafeBlogHref(href), true, href);
      assert.deepEqual(validateBlogDocument(document(linked(href))), [], href);
    }
  });
  test("code blocks keep their language identifier strict and images require registered assets with alt text", () => {
    for (const language of ["ts", "tsx", "c++", "c#", "objective-c", ""])
      assert.deepEqual(validateBlogDocument(document({ type: "codeBlock", attrs: { language }, content: [{ type: "text", text: "x" }] })), [], language);
    for (const language of ["not a language", "<script>", "x".repeat(41), 42])
      assert.match(validate({ type: "codeBlock", attrs: { language }, content: [{ type: "text", text: "x" }] }), /Code-block languages/);

    assert.match(validate(image({ assetKey: "https://evil/x.png", alt: "x" })), /valid bundled asset key/);
    assert.match(validate(image({ assetKey: "bundled/../../etc", alt: "x" })), /valid bundled asset key/);
    assert.match(validate(image({ assetKey: "bundled/diagram", alt: "   " })), /localized alt text/);
    assert.match(validate(image({ assetKey: "bundled/diagram", alt: "x".repeat(301) })), /localized alt text/);
    assert.match(validateBlogDocument(document(image({ assetKey: "bundled/diagram", alt: "Diagram" })), { isAssetRegistered: () => false }).join(" "), /Unregistered article image/);
    assert.deepEqual(validateBlogDocument(document(image({ assetKey: "bundled/diagram", alt: "Diagram" })), { isAssetRegistered: (key) => key === "bundled/diagram" }), []);
  });
  test("nesting depth and node count are capped", () => {
    let nested: Node = paragraph("x");
    for (let depth = 0; depth < 18; depth += 1) nested = { type: "blockquote", content: [nested] };
    assert.deepEqual(validateBlogDocument(document(nested)), []);
    nested = { type: "blockquote", content: [nested] };
    assert.match(validateBlogDocument(document(nested)).join(" "), /maximum nesting depth of 20/);

    assert.deepEqual(validateBlogDocument(document(...Array.from({ length: 999 }, () => paragraph("x")))), []);
    assert.match(validateBlogDocument(document(...Array.from({ length: 1_000 }, () => paragraph("x")))).join(" "), /maximum of 2,000 nodes/);
  });
  test("errors are reported once and never include article text", () => {
    const body = invalidDocument(
      paragraph("secret"),
      { type: "script", attrs: { src: "secret" } },
      { type: "script", attrs: { src: "secret" } },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "secret", marks: [{ type: "strike" }] },
          { type: "text", text: "secret", marks: [{ type: "strike" }] },
        ],
      },
    );
    const errors = validateBlogDocument(body);
    assert.equal(errors.filter((message) => /Unsupported article node/.test(message)).length, 1);
    assert.equal(errors.filter((message) => /Unsupported text mark/.test(message)).length, 1);
    assert.ok(!errors.join(" ").includes("secret"));
  });
  test("heading anchors skip empty headings and are stable for mixed scripts", () => {
    assert.deepEqual(getBlogHeadings(document({ type: "heading", attrs: { level: 2 }, content: [] })), []);
    const body = document(
      {
        type: "heading",
        attrs: { level: 2 },
        content: [
          { type: "text", text: "Заголовок" },
          { type: "text", text: " с кодом", marks: [{ type: "code" }] },
        ],
      },
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "C++ и C#" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Section" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Section" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Section 2" }] },
    );
    const headings = getBlogHeadings(body);
    assert.deepEqual(
      headings.map((heading) => heading.level),
      [2, 3, 2, 2, 2],
    );
    assert.ok(headings[0].id.length > 0 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(headings[0].id), headings[0].id);
    assert.equal(headings[1].id.length > 0, true);
    assert.deepEqual(
      headings.slice(2).map((heading) => heading.id),
      ["section", "section-2", "section-2-2"],
    );
    assert.equal(new Set(headings.map((heading) => heading.id)).size, 5);
  });
  test("plain text, reading time and publishability come from each displayed edition", () => {
    assert.equal(getBlogPlainText(document(paragraph("one two three"))), "one two three");
    assert.equal(
      getBlogPlainText(
        document(
          { type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] },
          { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "const  x  = 1;" }] },
          {
            type: "bulletList",
            content: [
              { type: "listItem", content: [paragraph("c")] },
              { type: "listItem", content: [paragraph("d")] },
            ],
          },
        ),
      ),
      "a b const x = 1; c d",
    );
    assert.equal(getBlogReadingTime(document()), 1);
    assert.equal(getBlogReadingTime(document(paragraph("Привет мир как дела".repeat(100)))), 2);
    assert.equal(getBlogReadingTime(document(paragraph("one-two three's 42 — dash"))), 1);
    assert.equal(hasBlogContent(document(paragraph("1234567890123456789"))), false);
    assert.equal(hasBlogContent(document(paragraph("12345678901234567890"))), true);
  });
});

describe("Media and text boundaries", () => {
  function document(...content: Node[]): BlogDocument {
    return { formatVersion: 1, document: { type: "doc", content } };
  }
  const text = (value: string, marks?: Node["marks"]): Node => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
  const invalidDocument = (...content: unknown[]): unknown => ({ formatVersion: 1, document: { type: "doc", content } });
  const complete = {
    ...emptyBlogEdition(),
    title: "A maintainable frontend",
    summary: "A sufficiently detailed summary of the article.",
    body: document(paragraph("Enough useful article text to make this edition ready for readers.")),
  };
  function validate(...content: unknown[]): string {
    return validateBlogDocument(invalidDocument(...content)).join(" ");
  }
  test("asset keys, topic names and safe hrefs cover boundary and malformed inputs", () => {
    for (const key of ["bundled/a", "bundled/photo-1", "bundled/2026"]) assert.equal(isBlogAssetKey(key), true, key);
    for (const key of ["", "bundled/", "bundled/A", "bundled/a_b", "bundled/a--b", "bundled/-a", "bundled/a-", "https://example.com/a", "bundled/../a"]) assert.equal(isBlogAssetKey(key), false, key);

    for (const topic of blogTopics) assert.equal(isBlogTopic(topic), true, topic);
    for (const topic of ["", "React", "unknown", "FRONTEND"]) assert.equal(isBlogTopic(topic), false, topic);

    for (const href of [`https://example.com/${"a".repeat(2_030)}`, "https://example.com/\u0000", "https://example.com/\u007f", "https://user@example.com", "ssh://example.com", "/\\evil", "//evil"])
      assert.equal(isSafeBlogHref(href), false, href);
    for (const href of ["/en/blog#section", "https://example.com/path?x=1#frag", "http://example.com:8080", "mailto:a@b.c", "tel:+79000000000"]) assert.equal(isSafeBlogHref(href), true, href);
    assert.equal(isSafeBlogHref(42 as unknown as string), false, "non-string links are rejected defensively");
  });
  test("the blog media catalog exposes only registered local assets with their dimensions", () => {
    const options = getBlogAssetOptions();
    assert.deepEqual(options.map((option) => option.key).sort(), ["bundled/mission-crm", "bundled/pampadu", "bundled/perfect-panel"]);
    for (const option of options) {
      assert.equal(isRegisteredBlogAsset(option.key), true);
      assert.ok(option.label.length > 0);
      assert.ok(option.width > 0 && option.height > 0);
      assert.match(option.src, /^\//);
      assert.equal(getBlogAsset(option.key)?.image.src, option.src);
      assert.equal(getBlogAsset(option.key)?.key, option.key);
    }
    assert.equal(isRegisteredBlogAsset("bundled/missing"), false);
    assert.equal(isRegisteredBlogAsset(""), false);
    assert.equal(getBlogAsset("bundled/missing"), null);
    assert.equal(getBlogAsset(""), null);
  });
  test("empty documents and editions are cloned independently", () => {
    const first = cloneEmptyBlogDocument();
    first.document.content.push(paragraph("only in the clone"));
    assert.deepEqual(emptyBlogDocument.document.content, [], "the shared empty document is never mutated");
    const second = cloneEmptyBlogDocument();
    assert.deepEqual(second.document.content, []);
    assert.notEqual(first, second);
    assert.notEqual(first.document, second.document);

    const edition = emptyBlogEdition();
    edition.body.document.content.push(paragraph("draft"));
    edition.topics.push("react");
    const fresh = emptyBlogEdition();
    assert.deepEqual(fresh.body.document.content, []);
    assert.deepEqual(fresh.topics, []);
    assert.equal(fresh.title, "");
    assert.equal(fresh.coverKey, "");
  });
  test("document validation handles non-serializable values and malformed containers without throwing", () => {
    const circular: { formatVersion: number; document: { type: "doc"; content: unknown[] } } = { formatVersion: 1, document: { type: "doc", content: [] } };
    circular.document.content.push(circular);
    assert.deepEqual(validateBlogDocument(circular), ["The article body must be serializable JSON."]);

    assert.deepEqual(validateBlogDocument(invalidDocument(null, 42, "text")), ["Every article node must have a valid type."]);
    assert.match(validate({ type: "doc", content: [] }), /A doc node is not allowed inside doc/);
    assert.match(validate({ type: "blockquote", content: "not an array" }), /blockquote content must be an array/);
    assert.match(validate({ type: "paragraph", content: [text("x", [null as never])] }), /Unsupported text mark: unknown/);
    assert.match(validate({ type: "horizontalRule", content: [paragraph("x")] }), /horizontalRule nodes cannot have children/);

    assert.deepEqual(validateBlogDocument(document({ type: "blockquote", content: [heading(2, text("Allowed"))] })), []);
    assert.match(validate({ type: "bulletList", content: [{ type: "listItem", content: [heading(2, text("No"))] }] }), /A heading node is not allowed inside listItem/);
    assert.match(validate({ type: "blockquote", content: [{ type: "horizontalRule" }] }), /A horizontalRule node is not allowed inside blockquote/);

    for (const language of [undefined, null]) {
      assert.deepEqual(validateBlogDocument(document({ type: "codeBlock", attrs: { language }, content: [text("x")] })), [], String(language));
    }
    assert.deepEqual(validateBlogDocument(document({ type: "image", attrs: { assetKey: "bundled/a", alt: "x".repeat(300) } })), []);
    assert.match(validate({ type: "image", attrs: { assetKey: 42, alt: "x" } }), /valid bundled asset key/);
  });
  test("heading anchors stay unique across nested headings and long titles", () => {
    const long = `Long ${"a".repeat(100)}`;
    const body = document(
      heading(2, text("Overview")),
      heading(2, text("Overview 2")),
      heading(2, text("Overview")),
      heading(2, text("Overview 2")),
      { type: "blockquote", content: [heading(3, text("Nested heading"))] },
      heading(2, text(" "), { type: "hardBreak" }, text(" ")),
      heading(2, text(long)),
      heading(2, text(long)),
    );
    const headings = getBlogHeadings(body);
    assert.deepEqual(
      headings.map((entry) => entry.id),
      ["overview", "overview-2", "overview-3", "overview-2-2", "nested-heading", headings[5].id, headings[6].id],
    );
    assert.equal(headings.length, 7, "a whitespace-only heading consumes no anchor");
    assert.equal(headings[4].level, 3, "headings nested in blockquotes are still indexed");
    assert.ok(headings[5].id.length <= 80, "generated anchor bases are capped");
    assert.notEqual(headings[5].id, headings[6].id);
    assert.equal(new Set(headings.map((entry) => entry.id)).size, headings.length);
    assert.deepEqual(getBlogHeadings(body), headings, "heading extraction is deterministic");
  });
  test("plain text extraction keeps nested block boundaries without losing words", () => {
    assert.equal(getBlogPlainText(document()), "");
    assert.equal(
      getBlogPlainText(document(paragraph("before"), { type: "horizontalRule" }, { type: "blockquote", content: [paragraph("quoted"), paragraph("again")] }, paragraph("after"))),
      "before quoted again after",
    );
    assert.equal(
      getBlogPlainText(
        document({
          type: "paragraph",
          content: [text("Hello"), { type: "hardBreak" }, text("world")],
        }),
      ),
      "Hello world",
    );
    assert.equal(getBlogPlainText(document({ type: "heading", attrs: { level: 2 }, content: [] })), "");
  });
  test("a word split across inline marks must not gain spaces in plain text or anchors", () => {
    const split = Array.from("abcdefghijk", (value, index) => text(value, index % 2 ? [{ type: "italic" }] : [{ type: "bold" }]));
    const body = document({ type: "paragraph", content: split });
    assert.equal(getBlogPlainText(body), "abcdefghijk");
    assert.equal(hasBlogContent(body), false);
    assert.equal(getBlogReadingTime(body), 1);
    const whole = document(paragraph("abcdefghijk"));
    assert.equal(publishBlogEditionSchema.safeParse({ ...complete, body }).success, false);
    assert.equal(publishBlogEditionSchema.safeParse({ ...complete, body: whole }).success, false);
    const anchored = getBlogHeadings(document(heading(2, text("Sec", [{ type: "bold" }]), text("tion", [{ type: "italic" }]))));
    assert.deepEqual(
      anchored.map((entry) => entry.id),
      ["section"],
    );
  });
  test("reading time and publishability use exact word and character boundaries", () => {
    const words = (count: number, word = "word") => document(paragraph(Array.from({ length: count }, () => word).join(" ")));
    assert.equal(getBlogReadingTime(words(200)), 1);
    assert.equal(getBlogReadingTime(words(201)), 2);
    assert.equal(getBlogReadingTime(words(400)), 2);
    assert.equal(getBlogReadingTime(words(401)), 3);
    assert.equal(getBlogReadingTime(words(201, "well-known")), 2, "hyphenated words count as one word each");
    assert.equal(getBlogReadingTime(document(paragraph("... — !!!"))), 1);
    assert.equal(hasBlogContent(document(paragraph("    12345678901234567890    "))), true);
    assert.equal(hasBlogContent(document(paragraph("1234567890123456789"))), false);
    assert.equal(hasBlogContent(document(paragraph("   "))), false);
  });
});
