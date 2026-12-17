import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

import { login, signIn } from "../../helpers/browser-session";
import { closingFramesShowingResync, recordPopoverDuring } from "../../helpers/popover-frames";

async function openActionsMenu(page: Page) {
  await page.getByRole("button", { name: "More article actions" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

type DraftSeed = {
  locale: "en" | "ru";
  title?: string;
  summary?: string;
  body?: string;
  version?: number;
  topics?: string[];
  seoTitle?: string;
  seoDescription?: string;
};
type PublicationSeed = { locale: "en" | "ru"; title: string; summary: string; body: string; sourceDraftVersion: number };

const bodyDocument = (text: string) => JSON.stringify({ formatVersion: 1, document: { type: "doc", content: text ? [{ type: "paragraph", content: [{ type: "text", text }] }] : [] } });

const COMPLETE_EN = { locale: "en" as const, title: "English draft title", summary: "A summary long enough for a complete draft.", body: "English body text long enough for the article." };
const COMPLETE_RU = { locale: "ru" as const, title: "Сохранённый заголовок", summary: "Достаточно длинное описание русского черновика.", body: "Русский текст черновика для статьи." };
const BLANK_EN = { locale: "en" as const, title: "", summary: "", body: "" };

async function seedPost(db: Client, post: { id: string; slug: string; authorId: string; drafts: DraftSeed[]; publications?: PublicationSeed[]; archived?: boolean }) {
  await db.query('INSERT INTO "BlogPost" ("id","slug","authorId","publishedAt","archivedAt") VALUES ($1,$2,$3,$4,$5)', [
    post.id,
    post.slug,
    post.authorId,
    post.publications?.length ? new Date() : null,
    post.archived ? new Date() : null,
  ]);
  for (const draft of post.drafts) {
    await db.query(
      'INSERT INTO "BlogDraft" ("postId","locale","title","summary","body","version","updatedAt","topics","seoTitle","seoDescription") VALUES ($1,$2::"BlogLocale",$3,$4,$5::jsonb,$6,now(),$7,$8,$9)',
      [post.id, draft.locale, draft.title ?? "", draft.summary ?? "", bodyDocument(draft.body ?? ""), draft.version ?? 1, draft.topics ?? [], draft.seoTitle ?? "", draft.seoDescription ?? ""],
    );
  }
  for (const publication of post.publications ?? []) {
    await db.query(
      'INSERT INTO "BlogPublication" ("postId","locale","title","summary","body","readingTime","coverAlt","seoTitle","seoDescription","sourceDraftVersion") VALUES ($1,$2::"BlogLocale",$3,$4,$5::jsonb,1,\'\',\'\',\'\',$6)',
      [post.id, publication.locale, publication.title, publication.summary, bodyDocument(publication.body), publication.sourceDraftVersion],
    );
  }
}

/** The Tiptap editors only exist once the client bundle has hydrated, so this waits for the page to be interactive. */
async function waitForEditor(page: Page) {
  await expect(page.getByRole("textbox", { name: /^Article body/ })).toBeVisible();
}

async function expectAxeClean(page: Page, context: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const violations = result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
  expect(violations, `axe violations on ${context}`).toEqual([]);
}

test("anonymous users cannot preview a draft", async ({ page, request }) => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const userId = randomUUID();
  const postId = randomUUID();
  const slug = `private-draft-${postId}`;
  const secretTitle = `Private draft ${postId}`;
  const secretBody = `Unpublished secret body ${postId}`;
  const body = JSON.stringify({ formatVersion: 1, document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: secretBody }] }] } });
  await db.connect();
  try {
    await db.query('INSERT INTO "user" ("id","email","name","updatedAt") VALUES ($1,$2,$3,now())', [userId, `${userId}@example.test`, "Test Author"]);
    await db.query('INSERT INTO "BlogPost" ("id","slug","authorId") VALUES ($1,$2,$3)', [postId, slug, userId]);
    await db.query(
      'INSERT INTO "BlogDraft" ("postId","locale","title","summary","body","updatedAt") VALUES ($1,\'en\'::"BlogLocale",$2,$3,$4::jsonb,now()), ($1,\'ru\'::"BlogLocale",\'\',\'\',$4::jsonb,now())',
      [postId, secretTitle, "A private draft summary that must not be visible anonymously.", body],
    );

    const previewResponse = await request.get(`/admin/blog/preview/${postId}?lang=en`, { maxRedirects: 0 });
    expect(previewResponse.status()).toBe(307);
    expect(previewResponse.headers().location).toMatch(/\/admin$/);
    const previewHtml = await previewResponse.text();
    expect(previewHtml).not.toContain(secretTitle);
    expect(previewHtml).not.toContain(secretBody);

    await page.goto(`/admin/blog/preview/${postId}?lang=en`);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.locator("body")).not.toContainText(secretTitle);
    await expect(page.locator("body")).not.toContainText(secretBody);

    const publicResponse = await request.get(`/en/blog/${slug}`);
    expect(publicResponse.status()).toBe(404);
    const publicHtml = await publicResponse.text();
    expect(publicHtml).not.toContain(secretTitle);
    expect(publicHtml).not.toContain(secretBody);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [userId]);
    await db.query('DELETE FROM "user" WHERE id=$1', [userId]);
    await db.end();
  }
});

test("independent language saves preserve stale-tab recovery and private drafts", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await page.goto("/admin/blog/create");
    await expect(page.getByRole("textbox", { name: "Article body EN" })).toBeVisible();
    await page.getByLabel("Title (EN)", { exact: true }).fill("Initial title");
    await page.getByLabel("Slug", { exact: true }).fill(id);
    await page.getByLabel("Summary (EN)").fill("A summary long enough for publication.");
    await page.getByRole("textbox", { name: "Article body EN" }).fill("An article long enough for public reading.");
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/blog\/edit\//);
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(other.getByRole("textbox", { name: "Article body EN" })).toBeVisible();
    await page.getByLabel("Title (EN)", { exact: true }).fill("Reviewed English article");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await other.getByRole("button", { name: /^RU ·/ }).click();
    await other.getByLabel("Title (RU)", { exact: true }).fill("Частный черновик");
    await other.getByRole("button", { name: "Save draft" }).click();
    await expect(other.getByText("Draft saved.", { exact: true })).toBeVisible();
    await other.getByRole("button", { name: /^EN ·/ }).click();
    await other.getByRole("button", { name: "Publish EN" }).click();
    await expect(other.getByRole("button", { name: "Copy current draft" })).toBeVisible();
    await expect(other.getByLabel("Title (EN)", { exact: true })).toHaveValue("Initial title");
    await page.getByRole("button", { name: "Publish EN" }).click();
    await expect(page.getByRole("button", { name: /^EN · Live/ })).toBeVisible();
    const editUrl = page.url();
    await page.goto("/ru/blog/" + id);
    await expect(page).toHaveURL(baseURL + "/en/blog/" + id);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reviewed English article");
    await expect(page.locator("body")).not.toContainText("Частный черновик");
    await expect(page.locator('[aria-disabled="true"]').filter({ hasText: "RU" })).toBeVisible();
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/en/blog/" + id);
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      // The header, the language switcher and the footer are part of the check, not just the article.
      await expectAxeClean(page, `article ${colorScheme}`);
      await page.setViewportSize({ width: 375, height: 900 });
      await page.goto("/en/blog");
      await expect(page.locator("article")).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await expectAxeClean(page, `filled archive ${colorScheme}`);
    }
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto("/ru/blog");
    await expect(page.getByText("Опубликованных статей пока нет")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await expectAxeClean(page, "empty archive");

    await page.goto(editUrl);
    await page.getByRole("button", { name: /^RU ·/ }).click();
    await page.getByLabel("Title (RU)", { exact: true }).fill("Русская публикация");
    await page.getByLabel("Summary (RU)").fill("Достаточно подробное описание публикации.");
    await page.getByRole("textbox", { name: "Article body RU" }).fill("Этот текст доступен в русской версии статьи.");
    await page.getByRole("button", { name: "Save draft" }).click();
    await page.getByRole("button", { name: "Publish RU", exact: true }).click();
    await expect(page.getByRole("button", { name: /^RU · Live/ })).toBeVisible();

    async function checkVisibility(live: string[]) {
      const sitemap = await context.request.get("/sitemap.xml");
      expect(sitemap.ok()).toBeTruthy();
      const xml = await sitemap.text();
      for (const lang of ["en", "ru"]) {
        const archive = "/" + lang + "/blog";
        const path = archive + "/" + id;
        const feed = await context.request.get(archive + "/feed.xml");
        const list = await context.request.get(archive);
        expect(feed.ok() && list.ok()).toBeTruthy();
        expect((await feed.text()).includes(path)).toBe(live.includes(lang));
        expect(xml.includes(path)).toBe(live.includes(lang));
        expect((await list.text()).includes('href="' + path + '"')).toBe(live.includes(lang));
      }
    }
    await checkVisibility(["en", "ru"]);
    await page.getByRole("button", { name: /^EN ·/ }).click();
    await openActionsMenu(page);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("menuitem", { name: "Withdraw EN" }).click();
    await expect(page.getByText("EN withdrawn.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish EN", exact: true })).toBeVisible();
    await checkVisibility(["ru"]);
    await openActionsMenu(page);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("menuitem", { name: "Archive article" }).click();
    await expect(page.getByText(/Archived. Publishing an edition/)).toBeVisible();
    await checkVisibility([]);

    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width: 375, height: 900 });
      await page.goto("/en/blog");
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await expect(page.getByText("No published articles yet")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await expectAxeClean(page, `empty archive ${colorScheme}`);
      await page.goto("/ru/blog");
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await expect(page.getByText("Опубликованных статей пока нет")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await expectAxeClean(page, `empty archive ru ${colorScheme}`);
    }
    await page.goto(editUrl);
    await page.getByRole("button", { name: /^EN ·/ }).click();
    await page.getByRole("button", { name: "Publish EN", exact: true }).click();
    await expect(page.getByRole("button", { name: /^EN · Live/ })).toBeVisible();
    await checkVisibility(["en"]);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("the article list keeps edit and preview reachable at every width", async ({ page, context, baseURL }) => {
  test.setTimeout(60000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  const slug = `long-slug-${id}`;
  const title = "A very long article title that keeps going and wraps across several lines on a phone screen";
  const body = JSON.stringify({ formatVersion: 1, document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Long enough draft body for the article list." }] }] } });
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await db.query('INSERT INTO "BlogPost" ("id","slug","authorId") VALUES ($1,$2,$3)', [postId, slug, id]);
    await db.query(
      'INSERT INTO "BlogDraft" ("postId","locale","title","summary","body","updatedAt") VALUES ($1,\'en\'::"BlogLocale",$2,$3,$4::jsonb,now()), ($1,\'ru\'::"BlogLocale",\'\',\'\',$4::jsonb,now())',
      [postId, title, "Summary long enough for the list card.", body],
    );

    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/blog");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

      const edit = page.getByRole("link", { name: `Edit ${title}` });
      const preview = page.getByRole("link", { name: `Preview ${title}` });
      // The hidden representation must not answer role queries either, so every check below covers the visible list only.
      await expect(edit).toHaveCount(1);
      await expect(preview).toHaveCount(1);
      await expect(edit).toBeVisible();
      await expect(preview).toBeVisible();
      for (const control of [edit, preview]) {
        const position = await control.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, width: window.innerWidth };
        });
        expect(position.left, `left edge at ${width}px`).toBeGreaterThanOrEqual(0);
        expect(position.right, `right edge at ${width}px`).toBeLessThanOrEqual(position.width);
        await control.focus();
        expect(await control.evaluate((element) => element === document.activeElement), `focus lands on the visible control at ${width}px`).toBe(true);
      }

      if (width < 1024) {
        await expect(page.getByRole("table")).toHaveCount(0);
      } else {
        await expect(page.getByRole("columnheader", { name: "EN" })).toBeVisible();
        await expect(page.getByRole("columnheader", { name: "Updated" })).toBeVisible();
      }
    }
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("the navigation keeps the logo, language switcher and menu button on one row", async ({ page }) => {
  await page.goto("/en/blog");
  const controls = () => ({
    logo: page.locator('a[href="/en"]').first(),
    language: page.locator('a[href="/en/blog"][aria-current="true"]').first(),
    menu: page.getByRole("button", { name: "Menu" }),
  });
  const boxes = async () =>
    Promise.all(
      Object.values(controls()).map(async (control) => {
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        return box!;
      }),
    );

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const [logo, language, menu] = await boxes();
    const centers = [logo, language, menu].map((box) => box.y + box.height / 2);
    expect(Math.max(...centers) - Math.min(...centers), `one row at ${width}px`).toBeLessThanOrEqual(8);
    expect(logo.x + logo.width, `logo does not overlap the switcher at ${width}px`).toBeLessThanOrEqual(language.x + 1);
    expect(language.x + language.width, `switcher does not overlap the menu button at ${width}px`).toBeLessThanOrEqual(menu.x + 1);
  }

  // 200% browser zoom halves the CSS viewport on a phone: the header may shrink but must not overlap.
  await page.setViewportSize({ width: 188, height: 800 });
  const [logo, language, menu] = await boxes();
  expect(logo.x + logo.width).toBeLessThanOrEqual(language.x + 1);
  expect(language.x + language.width).toBeLessThanOrEqual(menu.x + 1);
  expect(menu.x + menu.width).toBeLessThanOrEqual(188);
});

test("unsaved edits survive browser back and forward through the recovery offer", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `history-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });

    const dialogs: string[] = [];
    const logged: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    page.on("console", (message) => logged.push(message.text()));

    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}\\?lang=en`));
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "EN · Draft", exact: true })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    const typedTitle = "Несохранённый заголовок";
    await page.getByLabel("Title (RU)", { exact: true }).fill(typedTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/RU · \d+ words? · Unsaved changes/)).toBeVisible();

    // Browser history cannot be cancelled: leaving stores the edits above the route, and the saved
    // draft must still be what the editor loads when the page comes back.
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}\\?lang=en`));
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    // Until the offer is answered the editor, save and publish stay blocked, so nothing can drop the copy.
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Publish EN", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "More article actions" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toBeDisabled();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toBeDisabled();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(COMPLETE_EN.title);
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(COMPLETE_RU.title);
    // Even a forced submit is rejected and leaves the offer and the saved draft untouched.
    await page.locator("form").evaluate((form) => (form as HTMLFormElement).requestSubmit());
    await expect(page.getByText("Restore or discard the unsaved edits from your previous visit first.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    const draftBeforeDecision = await db.query<{ title: string }>('SELECT "title" FROM "BlogDraft" WHERE "postId"=$1 AND "locale"=\'ru\'', [postId]);
    expect(draftBeforeDecision.rows[0].title).toBe(COMPLETE_RU.title);
    expect(decodeURIComponent(page.url()), "the draft never appears in the URL").not.toContain(typedTitle);
    expect(dialogs, "history navigations cannot be cancelled, so they do not ask for confirmation").toEqual([]);

    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(typedTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish RU", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);

    // The guarded preview link asks before leaving the restored text and stays on the editor.
    await page.getByRole("link", { name: "Preview saved RU" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(typedTitle);
    expect(dialogs, "the preview link confirms before leaving unsaved edits").toEqual(["You have unsaved changes. Leave without saving?"]);

    // Leaving again keeps a fresh copy; an explicit discard clears it for good.
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(COMPLETE_RU.title);

    await page.goBack();
    await page.goForward();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
    expect(logged.join("\n"), "the draft is never written to the console").not.toContain(typedTitle);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("previewing in a new tab neither asks nor drops later unsaved edits", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `new-tab-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });

    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);
    const firstTitle = "First unsaved edit";
    await page.getByLabel("Title (EN)", { exact: true }).fill(firstTitle);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();

    // Cmd/Ctrl-click opens the preview in a new tab: the guard must not ask, nor record a discard.
    const previewLink = page.getByRole("link", { name: "Preview saved EN" });
    const [preview] = await Promise.all([context.waitForEvent("page"), previewLink.click({ modifiers: ["Meta"] })]);
    await preview.waitForLoadState("networkidle");
    await expect(preview).toHaveURL(new RegExp(`/admin/blog/preview/${postId}\\?lang=en`));
    await preview.close();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(firstTitle);
    expect(dialogs, "a new-tab click must not ask to leave the editor").toEqual([]);

    // Editing after that click and leaving through history must still keep the latest text.
    const secondTitle = "Second unsaved edit";
    await page.getByLabel("Title (EN)", { exact: true }).fill(secondTitle);
    await expect(page.getByRole("button", { name: "EN · Draft · Unsaved edits", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    expect(dialogs, "history navigations do not ask either").toEqual([]);
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(secondTitle);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("guarded links confirm before discarding and an explicit discard removes the recovery offer", async ({ page, context, baseURL }) => {
  test.setTimeout(60000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `guarded-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/admin/blog/edit/${postId}?lang=en`);
    await waitForEditor(page);

    const editedTitle = "Changed before leaving";
    await page.getByLabel("Title (EN)", { exact: true }).fill(editedTitle);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();

    const blogLink = page.getByRole("link", { name: "Blog", exact: true });
    page.once("dialog", (dialog) => {
      expect(dialog.message()).toBe("You have unsaved changes. Leave without saving?");
      void dialog.dismiss();
    });
    await blogLink.click();
    // A cancelled confirmation keeps the editor open with the typed text.
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(editedTitle);

    page.once("dialog", (dialog) => void dialog.accept());
    await blogLink.click();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}\\?lang=en`));
    // An intentional leave is not offered as recovery later.
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(COMPLETE_EN.title);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("signing out clears unsaved edits and another author never sees them", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const firstId = randomUUID();
  const secondId = randomUUID();
  const password = randomUUID();
  const firstPost = randomUUID();
  const secondPost = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, firstId, password);
    await seedPost(db, { id: firstPost, slug: `first-${firstPost}`, authorId: firstId, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/admin/blog/edit/${firstPost}?lang=en`);
    await waitForEditor(page);
    const secretTitle = "Private unsaved title";
    await page.getByLabel("Title (EN)", { exact: true }).fill(secretTitle);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();

    // Logging out asks first and then drops the in-memory copy with the authenticated layout.
    await page.getByRole("button", { name: new RegExp(`${firstId}@example\\.test`) }).click();
    page.once("dialog", (dialog) => {
      expect(dialog.message()).toBe("You have unsaved changes. Leave without saving?");
      void dialog.accept();
    });
    await page.getByRole("menuitem", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    // A different author signs in on the same browser and gets no trace of the first author's text.
    await signIn(db, context, baseURL!, secondId, password);
    await seedPost(db, { id: secondPost, slug: `second-${secondPost}`, authorId: secondId, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.goto("/admin/blog");
    await expect(page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` })).toHaveCount(1);
    await expect(page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` })).toHaveAttribute("href", `/admin/blog/edit/${secondPost}?lang=en`);
    await expect(page.locator("body")).not.toContainText(secretTitle);
    await page.goto(`/admin/blog/edit/${firstPost}?lang=en`);
    await expect(page.locator("body")).not.toContainText(secretTitle);
    await expect(page.locator("body")).not.toContainText(COMPLETE_EN.title);
    await page.goto(`/admin/blog/edit/${secondPost}?lang=en`);
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);

    // Returning to the first author does not bring the stale copy back either.
    await login(context, baseURL!, `${firstId}@example.test`, password);
    await page.goto(`/admin/blog/edit/${firstPost}?lang=en`);
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(COMPLETE_EN.title);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1 OR "authorId"=$2', [firstId, secondId]);
    await db.query('DELETE FROM "user" WHERE id=$1 OR id=$2', [firstId, secondId]);
    await db.end();
  }
});

test("recovered edits are saved against their original version and never overwrite a newer draft", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `competing-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    const recoveredTitle = "Восстановленный заголовок";
    await page.getByLabel("Title (RU)", { exact: true }).fill(recoveredTitle);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    await page.goBack();
    await page.goForward();
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(recoveredTitle);

    // Another tab saves the same translation while the first tab holds the recovered text.
    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: "RU · Draft", exact: true }).click();
    await other.getByLabel("Title (RU)", { exact: true }).fill("Заголовок из другой вкладки");
    await other.getByRole("button", { name: "Save draft" }).click();
    await expect(other.getByText("Draft saved.", { exact: true })).toBeVisible();
    await other.close();

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("button", { name: "Copy current draft" })).toBeVisible();
    await expect(page.getByText(/This article was saved in another tab/)).toBeVisible();
    expect(await page.getByLabel("Title (RU)", { exact: true }).inputValue(), "the recovered text stays available to copy").toBe(recoveredTitle);
    await expect(page.getByRole("button", { name: "Publish RU", exact: true })).toBeDisabled();

    const draft = await db.query<{ title: string; version: number }>('SELECT "title","version" FROM "BlogDraft" WHERE "postId"=$1 AND "locale"=\'ru\'', [postId]);
    expect(draft.rows[0]).toEqual({ title: "Заголовок из другой вкладки", version: 2 });
    const publications = await db.query('SELECT 1 FROM "BlogPublication" WHERE "postId"=$1', [postId]);
    expect(publications.rowCount, "recovered text is never published automatically").toBe(0);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("restoring Russian edits keeps an updated English translation from another tab without false conflicts", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `selective-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    const restoredRuTitle = "Восстановленный русский заголовок";
    await page.getByLabel("Title (RU)", { exact: true }).fill(restoredRuTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);

    // Another tab updates only the English translation while the first tab holds unsaved Russian edits.
    const other = await context.newPage();
    await other.goto(`/admin/blog/edit/${postId}?lang=en`);
    await waitForEditor(other);
    const updatedEnTitle = "Updated English in other tab";
    await other.getByLabel("Title (EN)", { exact: true }).fill(updatedEnTitle);
    await other.getByRole("button", { name: "Save draft" }).click();
    await expect(other.getByText("Draft saved.", { exact: true })).toBeVisible();
    await other.close();

    await page.goForward();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();

    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(restoredRuTitle);
    await expect(page.getByRole("button", { name: "EN · Draft", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "EN · Draft", exact: true }).click();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(updatedEnTitle);

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy current draft" })).toHaveCount(0);

    const drafts = await db.query<{ locale: string; title: string; version: number }>('SELECT "locale","title","version" FROM "BlogDraft" WHERE "postId"=$1 ORDER BY "locale" ASC', [postId]);
    expect(drafts.rows).toEqual([
      { locale: "en", title: updatedEnTitle, version: 2 },
      { locale: "ru", title: restoredRuTitle, version: 2 },
    ]);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("a duplicate-slug creation left through history before completion keeps its unsaved draft", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const existingPostId = randomUUID();
  const takenSlug = `taken-${id}`;
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: existingPostId, slug: takenSlug, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/admin/blog");
    await page.getByRole("link", { name: "Create article" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await waitForEditor(page);

    const unsavedTitle = "Unsaved duplicate-slug article";
    await page.getByLabel("Title (EN)", { exact: true }).fill(unsavedTitle);
    await page.getByLabel("Slug", { exact: true }).fill(takenSlug);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();

    let markIntercepted!: () => void;
    let releaseCreate!: () => void;
    const intercepted = new Promise<void>((resolve) => {
      markIntercepted = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseCreate = resolve;
    });
    const handler = async (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      markIntercepted();
      await gate;
      await route.continue();
    };
    await page.route("**/admin/blog/create", handler);
    try {
      const responsePromise = page.waitForResponse((response) => response.url().includes("/admin/blog/create") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Create draft" }).click();
      await intercepted;
      await page.goBack();
      await expect(page).toHaveURL(/\/admin\/blog$/);
      releaseCreate();
      await responsePromise.catch(() => undefined);
    } finally {
      await page.unroute("**/admin/blog/create", handler);
    }

    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(unsavedTitle);
    await expect(page.getByLabel("Slug", { exact: true })).toHaveValue(takenSlug);

    await page.getByLabel("Slug", { exact: true }).fill(`fresh-${id}`);
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/edit\/[^/?]+$/);

    await page.getByRole("link", { name: "Blog", exact: true }).click();
    await page.getByRole("link", { name: "Create article" }).click();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("a new article keeps its recovery copy until it is created and not afterwards", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/admin/blog");
    await page.getByRole("link", { name: "Create article" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await waitForEditor(page);
    const draftTitle = "Draft in progress";
    await page.getByLabel("Title (EN)", { exact: true }).fill(draftTitle);
    await expect(page.getByRole("button", { name: "EN · Empty · Unsaved edits", exact: true })).toBeVisible();
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await waitForEditor(page);
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(draftTitle);
    await expect(page.getByRole("button", { name: "EN · Empty · Unsaved edits", exact: true })).toBeVisible();

    const slug = `new-${id}`;
    await page.getByLabel("Slug", { exact: true }).fill(slug);
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/edit\/[^/?]+$/);
    await expect(page.getByRole("button", { name: "EN · Draft", exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Blog", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.getByRole("link", { name: "Create article" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await expect(page.getByRole("button", { name: "Restore unsaved edits" }), "the created article clears the new-article copy").toHaveCount(0);
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue("");
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("each article opens in its own language and keeps a manual tab through save, preview and return", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const russianOnlyId = randomUUID();
  const englishOnlyId = randomUUID();
  const bilingualId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: russianOnlyId, slug: `ru-only-${russianOnlyId}`, authorId: id, drafts: [BLANK_EN, { ...COMPLETE_RU, title: "Только русская статья" }] });
    await seedPost(db, {
      id: englishOnlyId,
      slug: `en-only-${englishOnlyId}`,
      authorId: id,
      drafts: [
        { ...COMPLETE_EN, title: "English only article" },
        { locale: "ru", title: "", summary: "", body: "" },
      ],
    });
    await seedPost(db, {
      id: bilingualId,
      slug: `bilingual-${bilingualId}`,
      authorId: id,
      drafts: [
        { ...COMPLETE_EN, title: "Bilingual headline", version: 2 },
        { ...COMPLETE_RU, title: "Двуязычная статья" },
      ],
      publications: [{ ...COMPLETE_EN, sourceDraftVersion: 1 }],
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");

    await expect(page.getByRole("link", { name: "Edit Bilingual headline" })).toHaveAttribute("href", `/admin/blog/edit/${bilingualId}?lang=en`);
    await expect(page.getByRole("link", { name: "Preview Bilingual headline" })).toHaveAttribute("href", `/admin/blog/preview/${bilingualId}?lang=en`);
    await expect(page.getByRole("link", { name: "Edit Только русская статья" })).toHaveAttribute("href", `/admin/blog/edit/${russianOnlyId}?lang=ru`);
    await expect(page.getByRole("link", { name: "Preview Только русская статья" })).toHaveAttribute("href", `/admin/blog/preview/${russianOnlyId}?lang=ru`);
    await expect(page.getByRole("table").getByText("Unpublished changes")).toBeVisible();

    await page.getByRole("link", { name: "Edit Bilingual headline" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${bilingualId}\\?lang=en`));
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "EN · Live · Unpublished changes", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toBeVisible();

    // A manual choice belongs to that article: the next article opens in its own language.
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    await page.getByRole("link", { name: "Blog", exact: true }).click();
    await page.getByRole("link", { name: "Edit English only article" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${englishOnlyId}\\?lang=en`));
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "EN · Draft", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "RU · Empty", exact: true })).toBeVisible();

    // An explicit language is honored even when that translation is empty.
    await page.goto(`/admin/blog/edit/${englishOnlyId}?lang=ru`);
    await expect(page.getByRole("button", { name: "RU · Empty", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue("");

    // Local edits are flagged before the save; the saved status changes once the section is saved.
    await waitForEditor(page);
    await page.getByLabel("Title (RU)", { exact: true }).fill("Русский черновик");
    await expect(page.getByRole("button", { name: "RU · Empty · Unsaved edits", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "RU · Empty · Unsaved edits", exact: true })).toHaveCount(0);

    // A direct link without a language falls back to the translation the table shows.
    await page.goto(`/admin/blog/edit/${russianOnlyId}`);
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue("Только русская статья");
    // A manual tab choice survives saving and the refresh that follows.
    await page.getByRole("link", { name: "Blog", exact: true }).click();
    await page.getByRole("link", { name: "Edit Bilingual headline" }).click();
    await waitForEditor(page);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    await page.getByLabel("Title (RU)", { exact: true }).fill("Двуязычная статья обновлена");
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "EN · Live · Unpublished changes", exact: true })).toBeVisible();

    // Preview opens the active language and returning from it keeps that language.
    await page.getByRole("link", { name: "Preview saved RU" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/preview/${bilingualId}\\?lang=ru`));
    await expect(page.locator("article")).toHaveAttribute("lang", "ru");
    await page.getByRole("link", { name: "Back to editor" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${bilingualId}\\?lang=ru`));
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "EN · Live · Unpublished changes", exact: true }).click();
    await page.getByRole("link", { name: "Preview saved EN" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/preview/${bilingualId}\\?lang=en`));
    await expect(page.locator("article")).toHaveAttribute("lang", "en");
    await page.getByRole("link", { name: "Back to editor" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${bilingualId}\\?lang=en`));
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "EN · Live · Unpublished changes", exact: true })).toHaveAttribute("aria-pressed", "true");
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("the filter badge follows the applied URL through Escape, outside click, Apply, Reset, search and history", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, {
      id: postId,
      slug: `filter-${postId}`,
      authorId: id,
      drafts: [
        { ...COMPLETE_EN, title: "Filterable draft" },
        { locale: "ru", title: "", summary: "", body: "" },
      ],
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");

    const filters = page.getByRole("button", { name: /^Filters/ });
    const draftRow = page.getByRole("link", { name: "Edit Filterable draft" });
    const dialog = page.getByRole("dialog");
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(draftRow).toBeVisible();

    // Pending choices inside the popover never move the badge.
    await filters.click();
    await dialog.getByRole("checkbox", { name: "published", exact: true }).click();
    await expect(dialog.getByRole("checkbox", { name: "published", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(filters).toHaveAccessibleName("Filters");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await expect(draftRow).toBeVisible();

    // Reopening starts from the applied URL: the discarded choice is gone.
    await filters.click();
    await expect(dialog.getByRole("checkbox", { name: "published", exact: true })).toHaveAttribute("aria-checked", "false");
    await dialog.getByRole("checkbox", { name: "archived", exact: true }).click();
    await page.getByRole("heading", { name: "Blog" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(filters).toHaveAccessibleName("Filters");

    // Apply commits the selection to the URL, resets pagination and filters the rows.
    await filters.click();
    await expect(dialog.getByRole("checkbox", { name: "archived", exact: true })).toHaveAttribute("aria-checked", "false");
    await dialog.getByRole("checkbox", { name: "published", exact: true }).click();
    await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/blog\?status=published$/);
    await expect(filters).toHaveAccessibleName("Filters, 1 active");
    await expect(page.getByText("No articles found").first()).toBeVisible();
    await expect(draftRow).toHaveCount(0);

    // History restores the URL, the badge and the rows together.
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(draftRow).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/blog\?status=published$/);
    await expect(filters).toHaveAccessibleName("Filters, 1 active");
    await expect(page.getByText("No articles found").first()).toBeVisible();

    // Reset clears the applied filters and the list.
    await filters.click();
    await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(draftRow).toBeVisible();

    // Search applies through the form and the badge still counts only the applied filters.
    await page.getByLabel("Search").fill("Filterable");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/blog\?search=Filterable$/);
    await expect(draftRow).toBeVisible();
    await expect(filters).toHaveAccessibleName("Filters");
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("the filter dropdown closes without flashing resynced choices when applied or cleared", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");

    const filters = page.getByRole("button", { name: /^Filters/ });
    const dialog = page.getByRole("dialog");
    await filters.click();
    await dialog.getByRole("checkbox", { name: "published", exact: true }).click();

    // Applying must close the list directly from the chosen state, never from the older applied filters.
    const applied = await recordPopoverDuring(page, async () => {
      await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    });
    await expect(page).toHaveURL(/\/admin\/blog\?status=published$/);
    await expect(filters).toHaveAccessibleName("Filters, 1 active");
    expect(
      applied.some((frame) => frame.open && frame.checked.published === "true"),
      "the open dropdown showed the chosen filter",
    ).toBe(true);
    expect(closingFramesShowingResync(applied, "published"), "no closing frame reverts the list to the applied filters").toEqual([]);

    // Clearing must close from the applied state instead of blanking the list while it is still visible.
    await filters.click();
    await expect(dialog.getByRole("checkbox", { name: "published", exact: true })).toHaveAttribute("aria-checked", "true");
    const cleared = await recordPopoverDuring(page, async () => {
      await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    });
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await expect(filters).toHaveAccessibleName("Filters");
    expect(
      cleared.some((frame) => frame.open && frame.checked.published === "true"),
      "the open dropdown showed the applied filter before clearing",
    ).toBe(true);
    expect(closingFramesShowingResync(cleared, "published"), "no closing frame clears the list while it is still visible").toEqual([]);
  } finally {
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("direct loads hydrate without errors and the sidebar works after resizing in both directions", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `hydrate-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });

    const errors: string[] = [];
    const record = (source: string, text: string) => {
      if (/418|hydration|hydrat|did not match|Minified React error/i.test(text)) errors.push(`${source}: ${text.slice(0, 200)}`);
    };
    const watch = (target: Page) => {
      target.on("pageerror", (error) => record("pageerror", error.message));
      target.on("console", (message) => {
        if (message.type() === "error") record("console", message.text());
      });
    };
    watch(page);

    const routes = ["/admin/blog", "/admin/blog/create", `/admin/blog/edit/${postId}?lang=ru`, `/admin/blog/preview/${postId}?lang=ru`, "/admin/dashboard", "/admin/projects"];
    for (const width of [375, 767, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        await page.waitForLoadState("networkidle");
      }
    }

    // A second desktop tab on the shared admin screens reports the same.
    const other = await context.newPage();
    watch(other);
    await other.setViewportSize({ width: 1280, height: 900 });
    await other.goto("/admin/blog");
    await expect(other.locator("main")).toBeVisible();
    await other.goto("/admin/dashboard");
    await expect(other.locator("main")).toBeVisible();
    await other.close();
    expect(errors, "hydration errors during direct loads").toEqual([]);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    const sidebar = page.locator('[data-slot="sidebar"]');
    const toggle = page.locator("header").getByRole("button", { name: "Toggle Sidebar" });
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    await toggle.click();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await toggle.click();
    await expect(sidebar).toHaveAttribute("data-state", "expanded");

    // Resizing to a phone turns the sidebar into a sheet, and back again into the desktop sidebar.
    await page.setViewportSize({ width: 375, height: 900 });
    await expect(sidebar).toHaveCount(0);
    await toggle.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const background = await dialog.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(background, "mobile sidebar sheet has a solid background").not.toBe("rgba(0, 0, 0, 0)");
    await expect(dialog.getByRole("link", { name: "Blog", exact: true })).toBeVisible();

    // Opening the account dropdown inside the mobile sheet renders it above the sheet.
    await dialog.locator('[aria-haspopup="menu"]').click();
    const accountItem = page.getByRole("menuitem", { name: "Account" });
    const logoutItem = page.getByRole("menuitem", { name: "Log out" });
    await expect(accountItem).toBeVisible();
    await expect(logoutItem).toBeVisible();
    const [sheetZ, popperZ] = await Promise.all([
      dialog.evaluate((element) => Number(getComputedStyle(element).zIndex) || 0),
      page.locator("[data-radix-popper-content-wrapper]").evaluate((element) => Number(getComputedStyle(element).zIndex) || 0),
    ]);
    expect(popperZ, "account dropdown stacks above the mobile sheet").toBeGreaterThan(sheetZ);
    await page.keyboard.press("Escape");
    await expect(accountItem).toHaveCount(0);

    await dialog.getByRole("button", { name: "Close sidebar" }).click();
    await expect(dialog).toHaveCount(0);

    // Selecting a navigation link on mobile closes the drawer automatically.
    await toggle.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("link", { name: "Projects", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/projects$/);
    await expect(dialog).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    await toggle.click();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("recovering returns every modified field, including summary, body, topics and cleared values", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, {
      id: postId,
      slug: `fields-${postId}`,
      authorId: id,
      drafts: [COMPLETE_EN, { ...COMPLETE_RU, topics: ["react", "typescript"], seoTitle: "SEO RU v1", seoDescription: "Описание SEO v1" }],
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();

    // Title first, then summary, then the rich-text body, all in the same language tab.
    const changedTitle = "Изменённый русский заголовок";
    const changedSummary = "Изменённое русское описание черновика.";
    const changedBody = "Изменённый русский текст статьи.";
    await page.getByLabel("Title (RU)", { exact: true }).fill(changedTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toBeVisible();
    await page.getByLabel("Summary (RU)", { exact: true }).fill(changedSummary);
    await page.getByRole("textbox", { name: "Article body RU" }).fill(changedBody);

    // Remove a topic, clear one optional field and change then revert another one.
    const topicsDetails = page.locator("details", { has: page.locator("#editions\\.ru\\.topics") });
    await topicsDetails.locator("summary").click();
    await page.locator("#editions\\.ru\\.topics").getByText("react", { exact: true }).click();
    await expect(topicsDetails.locator("summary")).toContainText("1/6 selected");
    const seoDetails = page.locator("details", { has: page.locator("#editions\\.ru\\.seoTitle") });
    await seoDetails.locator("summary").click();
    await page.locator("#editions\\.ru\\.seoTitle").fill("");
    await page.locator("#editions\\.ru\\.seoDescription").fill("Временное изменение.");
    await page.locator("#editions\\.ru\\.seoDescription").fill("Описание SEO v1");

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();

    // Every restored value is visible: inputs, body, topics, the cleared field, active language and dirty marker.
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(changedTitle);
    await expect(page.getByLabel("Summary (RU)", { exact: true })).toHaveValue(changedSummary);
    await expect(page.getByRole("textbox", { name: "Article body RU" })).toContainText(changedBody);
    await expect(topicsDetails.locator("summary")).toContainText("1/6 selected");
    await seoDetails.locator("summary").click();
    await expect(page.locator("#editions\\.ru\\.seoTitle")).toHaveValue("");
    await expect(page.locator("#editions\\.ru\\.seoDescription")).toHaveValue("Описание SEO v1");
    await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();

    // Saving advances only the edited edition and stores the recovered values.
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    const drafts = await db.query<{ locale: string; title: string; summary: string; version: number; topics: string[]; seoTitle: string; seoDescription: string; body: unknown }>(
      'SELECT "locale","title","summary","version","topics","seoTitle","seoDescription","body" FROM "BlogDraft" WHERE "postId"=$1 ORDER BY "locale" ASC',
      [postId],
    );
    expect(drafts.rows.map(({ body: _body, ...row }) => row)).toEqual([
      { locale: "en", title: COMPLETE_EN.title, summary: COMPLETE_EN.summary, version: 1, topics: [], seoTitle: "", seoDescription: "" },
      { locale: "ru", title: changedTitle, summary: changedSummary, version: 2, topics: ["typescript"], seoTitle: "", seoDescription: "Описание SEO v1" },
    ]);
    expect(JSON.stringify(drafts.rows[1].body)).toContain(changedBody);

    // Reopening the saved article shows the same stored fields.
    await page.goto(`/admin/blog/edit/${postId}?lang=ru`);
    await waitForEditor(page);
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(changedTitle);
    await expect(page.getByLabel("Summary (RU)", { exact: true })).toHaveValue(changedSummary);
    await expect(page.getByRole("textbox", { name: "Article body RU" })).toContainText(changedBody);
    await expect(page.locator("details", { has: page.locator("#editions\\.ru\\.topics") }).locator("summary")).toContainText("1/6 selected");
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("a slug edited first is restored together with later changes in both languages", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `slug-first-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);

    const newSlug = `renamed-${postId}`;
    const newEnTitle = "English title after the slug";
    const newRuSummary = "Новое описание после смены слага.";
    await page.getByLabel("Slug", { exact: true }).fill(newSlug);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    await page.getByLabel("Title (EN)", { exact: true }).fill(newEnTitle);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    await page.getByLabel("Summary (RU)", { exact: true }).fill(newRuSummary);

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();

    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Slug", { exact: true })).toHaveValue(newSlug);
    await expect(page.getByLabel("Summary (RU)", { exact: true })).toHaveValue(newRuSummary);
    await page.getByRole("button", { name: /^EN ·/ }).click();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(newEnTitle);

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    const post = (await db.query<{ slug: string }>('SELECT "slug" FROM "BlogPost" WHERE "id"=$1', [postId])).rows[0];
    expect(post.slug).toBe(newSlug);
    const drafts = await db.query<{ locale: string; title: string; summary: string; version: number }>(
      'SELECT "locale","title","summary","version" FROM "BlogDraft" WHERE "postId"=$1 ORDER BY "locale" ASC',
      [postId],
    );
    expect(drafts.rows).toEqual([
      { locale: "en", title: newEnTitle, summary: COMPLETE_EN.summary, version: 2 },
      { locale: "ru", title: COMPLETE_RU.title, summary: newRuSummary, version: 2 },
    ]);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("a rejected creation keeps every recovered field available", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const existingPostId = randomUUID();
  const takenSlug = `taken-${id}`;
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: existingPostId, slug: takenSlug, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: "Create article" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await waitForEditor(page);

    const createTitle = "Недоведённая статья";
    const createSummary = "Достаточно длинное описание новой статьи.";
    const createBody = "Текст новой статьи для проверки.";
    await page.getByLabel("Title (EN)", { exact: true }).fill(createTitle);
    await page.getByLabel("Summary (EN)").fill(createSummary);
    await page.getByRole("textbox", { name: "Article body EN" }).fill(createBody);
    await page.getByLabel("Slug", { exact: true }).fill(takenSlug);
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page.getByText("An article with this slug already exists.")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);

    // The rejected creation leaves the recovery copy available for the next visit.
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/blog\/create$/);
    await waitForEditor(page);
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByRole("button", { name: "EN · Empty · Unsaved edits", exact: true })).toBeVisible();
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(createTitle);
    await expect(page.getByLabel("Summary (EN)")).toHaveValue(createSummary);
    await expect(page.getByRole("textbox", { name: "Article body EN" })).toContainText(createBody);
    await expect(page.getByLabel("Slug", { exact: true })).toHaveValue(takenSlug);

    await page.getByLabel("Slug", { exact: true }).fill(`fresh-${id}`);
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/admin\/blog\/edit\/[^/?]+$/);
    await page.getByRole("link", { name: "Blog", exact: true }).click();
    await page.getByRole("link", { name: "Create article" }).click();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("a failed refresh keeps the recovery copy and offers Retry", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `retry-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();
    const changedTitle = "Заголовок после неудачного обновления";
    await page.getByLabel("Title (RU)", { exact: true }).fill(changedTitle);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);
    await page.goForward();
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();

    let aborted = 0;
    const abortServerActions = async (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
      if (route.request().method() === "POST") {
        aborted++;
        await route.abort();
        return;
      }
      await route.continue();
    };
    await page.route(/\/admin\/blog\/edit\//, abortServerActions);
    try {
      await page.getByRole("button", { name: "Restore unsaved edits" }).click();
      await expect(page.getByRole("button", { name: "Retry restore" })).toBeVisible();
      await expect(page.getByText("Could not refresh the article. Your unsaved edits are still here.")).toBeVisible();
      await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(COMPLETE_RU.title);
      expect(aborted).toBeGreaterThan(0);
    } finally {
      await page.unroute(/\/admin\/blog\/edit\//, abortServerActions);
    }

    await page.getByRole("button", { name: "Retry restore" }).click();
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(changedTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toHaveCount(0);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("reopening a stale rename after another tab published keeps the published slug", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  const originalSlug = `locked-${postId}`;
  const renamedSlug = `renamed-${postId}`;
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: originalSlug, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);

    const recoveredTitle = "Recovered after the article was published";
    await page.getByLabel("Slug", { exact: true }).fill(renamedSlug);
    await page.getByLabel("Title (EN)", { exact: true }).fill(recoveredTitle);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);

    // Another tab publishes the saved article under its original slug while the first tab is away.
    const other = await context.newPage();
    await other.goto(`/admin/blog/edit/${postId}?lang=en`);
    await waitForEditor(other);
    await other.getByRole("button", { name: "Publish EN" }).click();
    await expect(other.getByRole("button", { name: /^EN · Live/ })).toBeVisible();
    await other.close();

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();

    // The published slug stays, becomes read-only and the skipped local rename is explained.
    await expect(page.getByText(/local slug change was skipped/i)).toBeVisible();
    await expect(page.getByLabel("Slug", { exact: true })).toHaveValue(originalSlug);
    await expect(page.getByLabel("Slug", { exact: true })).not.toBeEditable();
    await expect(page.getByRole("button", { name: "EN · Live · Unsaved edits", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(recoveredTitle);

    // Saving persists the recovered text privately without renaming the published URL.
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy current draft" })).toHaveCount(0);
    const post = (await db.query<{ slug: string }>('SELECT "slug" FROM "BlogPost" WHERE "id"=$1', [postId])).rows[0];
    expect(post.slug).toBe(originalSlug);
    const drafts = await db.query<{ locale: string; title: string; version: number }>('SELECT "locale","title","version" FROM "BlogDraft" WHERE "postId"=$1 ORDER BY "locale" ASC', [postId]);
    expect(drafts.rows).toEqual([
      { locale: "en", title: recoveredTitle, version: 2 },
      { locale: "ru", title: COMPLETE_RU.title, version: 1 },
    ]);
    const publication = (await db.query<{ title: string; sourceDraftVersion: number }>('SELECT "title","sourceDraftVersion" FROM "BlogPublication" WHERE "postId"=$1 AND "locale"=\'en\'', [postId]))
      .rows[0];
    expect(publication).toEqual({ title: COMPLETE_EN.title, sourceDraftVersion: 1 });
    const live = await context.request.get(`/en/blog/${originalSlug}`);
    expect(live.ok()).toBeTruthy();
    expect(await live.text()).toContain(COMPLETE_EN.title);
    const relocated = await context.request.get(`/en/blog/${renamedSlug}`);
    expect(relocated.status()).toBe(404);

    // The live article changes only after an explicit republication.
    await page.getByRole("button", { name: "Republish EN", exact: true }).click();
    await expect(page.getByText("EN published.", { exact: true })).toBeVisible();
    const republished = await context.request.get(`/en/blog/${originalSlug}`);
    expect(await republished.text()).toContain(recoveredTitle);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("a slug renamed in another tab still triggers the stale-edit check after recovery", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  const firstSlug = `slug-edit-${postId}`;
  const otherSlug = `other-rename-${postId}`;
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: firstSlug, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);

    const localSlug = `local-${postId}`;
    const localTitle = "Local title before the slug conflict";
    await page.getByLabel("Slug", { exact: true }).fill(localSlug);
    await page.getByLabel("Title (EN)", { exact: true }).fill(localTitle);
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);

    const other = await context.newPage();
    await other.goto(`/admin/blog/edit/${postId}?lang=en`);
    await waitForEditor(other);
    await other.getByLabel("Slug", { exact: true }).fill(otherSlug);
    await other.getByRole("button", { name: "Save draft" }).click();
    await expect(other.getByText("Draft saved.", { exact: true })).toBeVisible();
    await other.close();

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();
    await expect(page.getByLabel("Slug", { exact: true })).toHaveValue(localSlug);
    await expect(page.getByLabel("Slug", { exact: true })).toBeEditable();

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("button", { name: "Copy current draft" })).toBeVisible();
    await expect(page.getByText(/The slug changed or the article was published in another tab/)).toBeVisible();
    expect(await page.getByLabel("Slug", { exact: true }).inputValue()).toBe(localSlug);
    expect(await page.getByLabel("Title (EN)", { exact: true }).inputValue()).toBe(localTitle);
    const post = (await db.query<{ slug: string }>('SELECT "slug" FROM "BlogPost" WHERE "id"=$1', [postId])).rows[0];
    expect(post.slug, "the failed save leaves the other tab's slug").toBe(otherSlug);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});

test("restoring identical edits from another tab keeps the server version for later edits", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const id = randomUUID();
  const password = randomUUID();
  const postId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, id, password);
    await seedPost(db, { id: postId, slug: `identical-${postId}`, authorId: id, drafts: [COMPLETE_EN, COMPLETE_RU] });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/blog");
    await page.getByRole("link", { name: `Edit ${COMPLETE_EN.title}` }).click();
    await waitForEditor(page);
    await page.getByRole("button", { name: "RU · Draft", exact: true }).click();

    // The first tab types the same Russian title the second tab saves while the first tab is away.
    const sharedTitle = "Одинаковый восстановленный заголовок";
    await page.getByLabel("Title (RU)", { exact: true }).fill(sharedTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/blog$/);

    const other = await context.newPage();
    await other.goto(`/admin/blog/edit/${postId}?lang=ru`);
    await waitForEditor(other);
    await other.getByLabel("Title (RU)", { exact: true }).fill(sharedTitle);
    await other.getByRole("button", { name: "Save draft" }).click();
    await expect(other.getByText("Draft saved.", { exact: true })).toBeVisible();
    await other.close();

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/admin/blog/edit/${postId}`));
    await expect(page.getByRole("button", { name: "Restore unsaved edits" })).toBeVisible();
    await page.getByRole("button", { name: "Restore unsaved edits" }).click();

    // The recovered Russian edition equals the newer server row: the editor is clean and keeps version 2.
    await expect(page.getByRole("button", { name: "RU · Draft", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Title (RU)", { exact: true })).toHaveValue(sharedTitle);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toHaveCount(0);
    await expect(page.getByText("Recovered edits already match the latest saved draft.", { exact: true })).toBeVisible();
    await expect(page.getByText("Unsaved edits restored. Save the draft to keep them.", { exact: true })).toHaveCount(0);

    // A later edit saves against the current server version instead of reporting a false conflict.
    const followUpSummary = "Новое описание после идентичного восстановления.";
    await page.getByLabel("Summary (RU)", { exact: true }).fill(followUpSummary);
    await expect(page.getByRole("button", { name: "RU · Draft · Unsaved edits", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy current draft" })).toHaveCount(0);

    const drafts = await db.query<{ locale: string; title: string; summary: string; version: number }>(
      'SELECT "locale","title","summary","version" FROM "BlogDraft" WHERE "postId"=$1 ORDER BY "locale" ASC',
      [postId],
    );
    expect(drafts.rows).toEqual([
      { locale: "en", title: COMPLETE_EN.title, summary: COMPLETE_EN.summary, version: 1 },
      { locale: "ru", title: sharedTitle, summary: followUpSummary, version: 3 },
    ]);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});
