import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { type BlogDocument, blogTopics, validateBlogDocument } from "@/lib/blog-content";
import { blogEditionSchema, blogLocaleSchema, emptyBlogEdition, publishBlogEditionSchema, saveBlogSchema } from "@/lib/validations/admin/blog";

import { completeEdition, type Node, paragraph } from "../helpers/documents";

describe("Draft completeness", () => {
  test("incomplete drafts are valid but incomplete publications are rejected", () => {
    const empty = emptyBlogEdition();
    assert.deepEqual(validateBlogDocument(empty.body), []);
    assert.ok(!publishBlogEditionSchema.safeParse(empty).success);
    assert.ok(publishBlogEditionSchema.safeParse(completeEdition()).success);
    assert.ok(saveBlogSchema.safeParse({ slug: "stable-slug", editions: { en: empty, ru: empty } }).success);
    assert.ok(!saveBlogSchema.safeParse({ slug: "change me!", editions: { en: empty, ru: empty } }).success);
  });
});

describe("Publication requirements", () => {
  const document = (...content: Node[]): BlogDocument => ({ formatVersion: 1, document: { type: "doc", content } });
  const complete = {
    ...emptyBlogEdition(),
    title: "A maintainable frontend",
    summary: "A sufficiently detailed summary of the article.",
    body: document(paragraph("Enough useful article text to make this edition ready for readers.")),
  };
  const failures = (schema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, value: unknown) => {
    const result = schema.safeParse(value);
    return result.success ? [] : result.error!.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  };
  test("publishing requires a meaningful title, summary and body while saving allows incomplete drafts", () => {
    assert.deepEqual(failures(publishBlogEditionSchema, complete), []);
    assert.match(failures(publishBlogEditionSchema, { ...complete, title: "ab" }).join(" "), /title: Add a meaningful title/);
    assert.match(failures(publishBlogEditionSchema, { ...complete, title: "   " }).join(" "), /title/);
    assert.match(failures(publishBlogEditionSchema, { ...complete, summary: "too short" }).join(" "), /summary: Add a summary of at least 20/);
    assert.match(failures(publishBlogEditionSchema, { ...complete, body: document() }).join(" "), /body: Add at least 20 characters/);
    assert.deepEqual(failures(blogEditionSchema, emptyBlogEdition()), []);
    assert.deepEqual(failures(blogEditionSchema, { ...complete, title: "", summary: "", body: document() }), []);
  });
  test("field limits, cover alt, topics and body rules are enforced on every edition", () => {
    assert.match(failures(blogEditionSchema, { ...complete, title: "x".repeat(151) }).join(" "), /title:.*150/);
    assert.match(failures(blogEditionSchema, { ...complete, summary: "x".repeat(301) }).join(" "), /summary:.*300/);
    assert.match(failures(blogEditionSchema, { ...complete, seoTitle: "x".repeat(71) }).join(" "), /seoTitle:.*70/);
    assert.match(failures(blogEditionSchema, { ...complete, seoDescription: "x".repeat(171) }).join(" "), /seoDescription:.*170/);
    assert.match(failures(blogEditionSchema, { ...complete, coverAlt: "x".repeat(301) }).join(" "), /coverAlt:.*300/);
    assert.match(failures(blogEditionSchema, { ...complete, coverKey: "bundled/cover" }).join(" "), /coverAlt: Add localized alt text/);
    assert.deepEqual(failures(blogEditionSchema, { ...complete, coverKey: "bundled/cover", coverAlt: "Cover" }), []);
    assert.match(failures(blogEditionSchema, { ...complete, coverKey: "https://evil/x.png", coverAlt: "Cover" }).join(" "), /coverKey: Select a registered blog cover/);
    assert.match(failures(blogEditionSchema, { ...complete, topics: ["nope"] }).join(" "), /topics/);
    assert.deepEqual(failures(blogEditionSchema, { ...complete, topics: blogTopics.slice(0, 6) }), []);
    assert.match(failures(blogEditionSchema, { ...complete, topics: blogTopics.slice(0, 7) }).join(" "), /topics:.*six/);
    assert.match(
      failures(blogEditionSchema, {
        ...complete,
        body: document({ type: "paragraph", content: [{ type: "text", text: "x".repeat(30), marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }),
      }).join(" "),
      /body: Unsafe or invalid article link/,
    );
    assert.deepEqual(failures(blogEditionSchema, { ...complete, topics: [], coverKey: "" }), []);
  });
  test("slug rules and edition structure are enforced on save", () => {
    const empty = emptyBlogEdition();
    for (const slug of ["stable-slug", "a", "2026-recap", "v2-migration"]) assert.deepEqual(failures(saveBlogSchema, { slug, editions: { en: empty, ru: empty } }), [], slug);
    for (const slug of ["", "   ", "-leading", "trailing-", "double--hyphen", "UPPER", "кириллица", "with_underscore", "x".repeat(101)]) {
      assert.ok(!saveBlogSchema.safeParse({ slug, editions: { en: empty, ru: empty } }).success, slug);
    }
    assert.ok(!saveBlogSchema.safeParse({ slug: "ok", editions: { en: empty } }).success);
    assert.ok(!saveBlogSchema.safeParse({ slug: "ok", editions: { en: empty, ru: empty, de: empty } }).success);
    assert.deepEqual(failures(saveBlogSchema, { slug: "ok", editions: { en: complete, ru: complete } }), []);
    assert.equal(saveBlogSchema.safeParse({ slug: "  trimmed  ", editions: { en: empty, ru: empty } }).success, true);
  });
});

describe("Malformed content", () => {
  function document(...content: Node[]): BlogDocument {
    return { formatVersion: 1, document: { type: "doc", content } };
  }
  const invalidDocument = (...content: unknown[]): unknown => ({ formatVersion: 1, document: { type: "doc", content } });
  const complete = {
    ...emptyBlogEdition(),
    title: "A maintainable frontend",
    summary: "A sufficiently detailed summary of the article.",
    body: document(paragraph("Enough useful article text to make this edition ready for readers.")),
  };
  test("edition schemas trim persisted fields and keep malformed bodies as field issues", () => {
    const parsed = saveBlogSchema.parse({
      slug: "  trimmed-slug  ",
      editions: {
        en: {
          ...complete,
          title: "  A padded title  ",
          summary: "  A padded summary that is long enough.  ",
          coverKey: "  bundled/pampadu  ",
          coverAlt: "  Padded cover alt  ",
          seoTitle: "  SEO  ",
          seoDescription: "  Description  ",
          topics: ["react"],
        },
        ru: complete,
      },
    });
    assert.equal(parsed.slug, "trimmed-slug");
    assert.equal(parsed.editions.en.title, "A padded title");
    assert.equal(parsed.editions.en.summary, "A padded summary that is long enough.");
    assert.equal(parsed.editions.en.coverKey, "bundled/pampadu");
    assert.equal(parsed.editions.en.coverAlt, "Padded cover alt");
    assert.equal(parsed.editions.en.seoTitle, "SEO");
    assert.equal(parsed.editions.en.seoDescription, "Description");

    const nullBody = blogEditionSchema.safeParse({ ...complete, body: null });
    assert.equal(nullBody.success, false);
    assert.ok(!nullBody.success && nullBody.error.issues.some((issue) => issue.path.join(".") === "body" && /versioned document/.test(issue.message)));

    const badNode = blogEditionSchema.safeParse({ ...complete, body: invalidDocument(null) });
    assert.equal(badNode.success, false);
    assert.ok(!badNode.success && badNode.error.issues.some((issue) => issue.path.join(".") === "body" && /Every article node/.test(issue.message)));
  });
  test("malformed publication bodies do not throw out of schema validation", () => {
    for (const body of [null, invalidDocument(paragraph("Enough useful article text."), null)]) {
      const result = publishBlogEditionSchema.safeParse({ ...complete, body });
      assert.equal(result.success, false);
      assert.ok(!result.success && result.error.issues.some((issue) => issue.path.join(".") === "body"));
    }
  });
  test("publication rejects XML-forbidden title and summary characters as field errors", () => {
    for (const field of ["title", "summary"] as const) {
      for (const character of ["\u0000", "\u000B", "\u001F", "\uD800", "\uFFFE"]) {
        const result = publishBlogEditionSchema.safeParse({ ...complete, [field]: `${complete[field].slice(0, 10)}${character}${complete[field].slice(10)}` });
        assert.equal(result.success, false, `${field} must reject ${JSON.stringify(character)}`);
        assert.ok(!result.success && result.error.issues.some((issue) => issue.path.join(".") === field && /control characters/.test(issue.message)));
      }
    }
    assert.equal(publishBlogEditionSchema.safeParse({ ...complete, title: "Tabs\tand\nnewlines are valid XML" }).success, true);
    assert.equal(publishBlogEditionSchema.safeParse({ ...complete, title: "A valid emoji 😀 remains text" }).success, true);
  });
});

describe("Supported locales", () => {
  test("blog locale schema accepts only supported locales", () => {
    assert.deepEqual(blogLocaleSchema.safeParse("en").data, "en");
    assert.deepEqual(blogLocaleSchema.safeParse("ru").data, "ru");
    assert.equal(blogLocaleSchema.safeParse("de").success, false);
  });
});
