import assert from "node:assert/strict";
import test from "node:test";

import { cleanDescription, editorContent, localizedDetail, projectWrites, shouldClearCoverAlt } from "@/lib/project-content";
import { createProjectSchema, emptyContent, getUpdateProjectFormSchema, getUpdateProjectSchema } from "@/lib/validations/admin/project/create";

const en = { ...emptyContent, title: "Work", shortDescription: "Summary", description: "<p>New <strong>work</strong></p>", seoTitle: "Work EN" };
const ru = { ...emptyContent, title: "Работа", shortDescription: "Описание", description: "<h2>Итоги</h2><ul><li><p>Текст</p></li></ul>" };
const project = { content: { en, ru: emptyContent }, sourceLocale: "en", demoUrl: "", repositoryUrl: "", status: "DRAFT", tags: [], featuredPosition: null, slug: "example" };
test("one complete language is sufficient, including on edit with empty URLs", () => {
  assert.ok(createProjectSchema.safeParse(project).success);
  assert.ok(getUpdateProjectSchema(project.slug).safeParse({ ...project, updatedAt: new Date().toISOString() }).success);
  assert.ok(createProjectSchema.safeParse({ ...project, sourceLocale: "ru", content: { en: emptyContent, ru } }).success);
  assert.ok(!createProjectSchema.safeParse({ ...project, sourceLocale: "ru" }).success);
});
test("legacy slugs remain editable only on their original projects", () => {
  for (const slug of ["1", "2", "3"]) {
    assert.ok(!createProjectSchema.safeParse({ ...project, slug }).success);
    assert.ok(getUpdateProjectFormSchema(slug).safeParse({ ...project, slug }).success);
    assert.ok(getUpdateProjectSchema(slug).safeParse({ ...project, slug, updatedAt: new Date().toISOString() }).success);
    assert.ok(!getUpdateProjectFormSchema("example").safeParse({ ...project, slug }).success);
    assert.ok(!getUpdateProjectSchema("example").safeParse({ ...project, slug, updatedAt: new Date().toISOString() }).success);
  }
});
test("cover alt resets only when replacing or removing an existing cover", () => {
  assert.equal(shouldClearCoverAlt("", "bundled/new"), false);
  assert.equal(shouldClearCoverAlt(undefined, "bundled/new"), false);
  assert.equal(shouldClearCoverAlt("bundled/old", "bundled/old"), false);
  assert.equal(shouldClearCoverAlt("bundled/old", "bundled/new"), true);
  assert.equal(shouldClearCoverAlt("bundled/old", ""), true);
});
test("reject incomplete translations and empty editor output", () => {
  for (const description of ["", "<p><br></p>", "<p>&nbsp;</p>"]) {
    assert.ok(!createProjectSchema.safeParse({ ...project, content: { en, ru: { ...ru, description } } }).success);
  }
});
test("existing descriptions are literal and fall back as a whole", () => {
  const old = { ...en, description: "A <b>tag</b> & B\n\nNext", sourceLocale: "en", translations: [] };
  assert.deepEqual(editorContent(old, "ru"), emptyContent);
  const result = localizedDetail(old, "ru");
  assert.equal(result.sourceLocale, "en");
  assert.equal(result.description, "<p>A &lt;b&gt;tag&lt;/b&gt; &amp; B</p><p>Next</p>");
});
test("localized fields survive storage with independent SEO, formatting and fallback", () => {
  const { primary, translations } = projectWrites({ en, ru }, "en");
  const stored = { ...primary, sourceLocale: "en", translations };
  assert.equal(primary.description, "New work");
  assert.deepEqual(editorContent(stored, "ru"), ru);
  assert.deepEqual(editorContent(stored, "en"), en);
  assert.deepEqual(localizedDetail(stored, "ru").languages, ["en", "ru"]);
  assert.equal(localizedDetail(stored, "ru").seoTitle, "");
  assert.equal(localizedDetail({ ...stored, translations: translations.filter((t) => t.locale === "en") }, "ru").title, en.title);
});
test("only permitted formatting and ordered-list starts survive paste", () => {
  assert.equal(cleanDescription('<p style="color:red">Text <em>here</em></p><script>unexpected</script><img src="x">'), "<p>Text <em>here</em></p>");
  assert.equal(cleanDescription('<ol start="4" class="unexpected"><li>Fourth</li></ol>'), '<ol start="4"><li>Fourth</li></ol>');
});
