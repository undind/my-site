import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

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
  const id = randomUUID(),
    email = id + "@example.test",
    password = randomUUID();
  await db.connect();
  try {
    await db.query('INSERT INTO "user" ("id","email","name","updatedAt") VALUES ($1,$2,$3,now())', [id, email, "Test Author"]);
    await db.query('INSERT INTO "account" ("id","accountId","userId","providerId","password","updatedAt") VALUES ($1,$1,$1,$2,$3,now())', [id, "credential", await hashPassword(password)]);
    const login = await context.request.post("/api/admin/auth/sign-in/email", { data: { email, password }, headers: { Origin: baseURL! } });
    expect(login.ok()).toBeTruthy();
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
    await expect(page.getByRole("button", { name: "Withdraw EN" })).toBeVisible();
    const editUrl = page.url();
    await page.goto("/ru/blog/" + id);
    await expect(page).toHaveURL(baseURL + "/en/blog/" + id);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reviewed English article");
    await expect(page.locator("body")).not.toContainText("Частный черновик");
    await expect(page.locator('[aria-disabled="true"]').filter({ hasText: "RU" })).toBeVisible();
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      const result = await new AxeBuilder({ page }).include("article").withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(result.violations.map((v) => v.id)).toEqual([]);
    }

    await page.goto(editUrl);
    await page.getByRole("button", { name: /^RU ·/ }).click();
    await page.getByLabel("Title (RU)", { exact: true }).fill("Русская публикация");
    await page.getByLabel("Summary (RU)").fill("Достаточно подробное описание публикации.");
    await page.getByRole("textbox", { name: "Article body RU" }).fill("Этот текст доступен в русской версии статьи.");
    await page.getByRole("button", { name: "Save draft" }).click();
    await page.getByRole("button", { name: "Publish RU", exact: true }).click();
    await expect(page.getByRole("button", { name: "Withdraw RU" })).toBeVisible();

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
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Withdraw EN" }).click();
    await expect(page.getByText("EN withdrawn.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish EN", exact: true })).toBeVisible();
    await checkVisibility(["ru"]);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Archive article" }).click();
    await expect(page.getByText(/Archived. Publishing an edition/)).toBeVisible();
    await checkVisibility([]);
    await page.getByRole("button", { name: "Publish EN", exact: true }).click();
    await expect(page.getByRole("button", { name: "Withdraw EN" })).toBeVisible();
    await checkVisibility(["en"]);
  } finally {
    await db.query('DELETE FROM "BlogPost" WHERE "authorId"=$1', [id]);
    await db.query('DELETE FROM "user" WHERE id=$1', [id]);
    await db.end();
  }
});
