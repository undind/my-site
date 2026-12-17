import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

import { signIn } from "../../helpers/browser-session";
import { closingFramesShowingResync, recordPopoverDuring } from "../../helpers/popover-frames";

type ProjectSeed = {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  tags?: string[];
};

async function seedTag(db: Client, id: string, name: string, slug: string) {
  await db.query('INSERT INTO "Tag" ("id","name","slug","updatedAt") VALUES ($1,$2,$3,now())', [id, name, slug]);
}

async function seedProject(db: Client, project: ProjectSeed) {
  await db.query('INSERT INTO "Project" ("id","title","slug","shortDescription","description","status","publishedAt","updatedAt") VALUES ($1,$2,$3,$4,$5,$6::"ProjectStatus",$7,now())', [
    project.id,
    project.title,
    `project-${project.id}`,
    `Short description for ${project.title}.`,
    `<p>${project.title}</p>`,
    project.status,
    project.status === "PUBLISHED" ? new Date() : null,
  ]);
  for (const tagId of project.tags ?? []) {
    await db.query('INSERT INTO "_ProjectToTag" ("A","B") VALUES ($1,$2)', [project.id, tagId]);
  }
}

test("the project list filter badge follows the applied URL through Escape, outside click, Apply, Reset, search and history", async ({ page, context, baseURL }) => {
  test.setTimeout(120000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const authorId = randomUUID();
  const password = randomUUID();
  const tagId = randomUUID();
  const publishedId = randomUUID();
  const draftId = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, authorId, password);
    await seedTag(db, tagId, "React", "react");
    await seedProject(db, { id: publishedId, title: "Published project", status: "PUBLISHED", tags: [tagId] });
    await seedProject(db, { id: draftId, title: "Draft project", status: "DRAFT" });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/projects");

    const filters = page.getByRole("button", { name: /^Filters/ });
    const dialog = page.getByRole("dialog");
    const publishedRow = page.getByRole("table").getByText("Published project", { exact: true });
    const draftRow = page.getByRole("table").getByText("Draft project", { exact: true });
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(publishedRow).toBeVisible();
    await expect(draftRow).toBeVisible();
    // Pending choices inside the popover never move the badge.
    await filters.click();
    await dialog.getByRole("checkbox", { name: "PUBLISHED", exact: true }).click();
    await expect(dialog.getByRole("checkbox", { name: "PUBLISHED", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(filters).toHaveAccessibleName("Filters");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(page).toHaveURL(/\/admin\/projects$/);
    await expect(draftRow).toBeVisible();

    // Reopening starts from the applied URL: the discarded choice is gone.
    await filters.click();
    await expect(dialog.getByRole("checkbox", { name: "PUBLISHED", exact: true })).toHaveAttribute("aria-checked", "false");
    await dialog.getByRole("checkbox", { name: "DRAFT", exact: true }).click();
    await page.getByRole("heading", { name: "Projects" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(filters).toHaveAccessibleName("Filters");

    // Apply commits status, tags and page size to the URL, resets pagination and filters the rows.
    await filters.click();
    await expect(dialog.getByRole("checkbox", { name: "DRAFT", exact: true })).toHaveAttribute("aria-checked", "false");
    await dialog.getByRole("checkbox", { name: "PUBLISHED", exact: true }).click();
    await dialog.getByRole("checkbox", { name: "React", exact: true }).click();
    await dialog.getByRole("combobox", { name: "Per page" }).click();
    await page.getByRole("option", { name: "20", exact: true }).click();
    await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/projects\?status=PUBLISHED&tags=react&limit=20$/);
    await expect(filters).toHaveAccessibleName("Filters, 3 active");
    await expect(publishedRow).toBeVisible();
    await expect(draftRow).toHaveCount(0);

    // History restores the URL, the badge and the rows together.
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/projects$/);
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(draftRow).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/projects\?status=PUBLISHED&tags=react&limit=20$/);
    await expect(filters).toHaveAccessibleName("Filters, 3 active");
    await expect(draftRow).toHaveCount(0);

    // Reset clears the applied filters, the list and the page size.
    await filters.click();
    await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/projects$/);
    await expect(filters).toHaveAccessibleName("Filters");
    await expect(draftRow).toBeVisible();

    // Search applies through the form; the badge keeps counting only the applied filters.
    await page.getByLabel("Search").fill("Draft");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/projects\?search=Draft$/);
    await expect(draftRow).toBeVisible();
    await expect(publishedRow).toHaveCount(0);
    await expect(filters).toHaveAccessibleName("Filters");
  } finally {
    await db.query('DELETE FROM "Project" WHERE "id"=$1 OR "id"=$2', [publishedId, draftId]);
    await db.query('DELETE FROM "Tag" WHERE "id"=$1', [tagId]);
    await db.query('DELETE FROM "user" WHERE id=$1', [authorId]);
    await db.end();
  }
});

test("the project filter dropdown closes without flashing resynced choices when applied or cleared", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const authorId = randomUUID();
  const password = randomUUID();
  await db.connect();
  try {
    await signIn(db, context, baseURL!, authorId, password);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/projects");

    const filters = page.getByRole("button", { name: /^Filters/ });
    const dialog = page.getByRole("dialog");
    await filters.click();
    await dialog.getByRole("checkbox", { name: "PUBLISHED", exact: true }).click();

    // Applying must close the list directly from the chosen state, never from the older applied filters.
    const applied = await recordPopoverDuring(page, async () => {
      await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    });
    await expect(page).toHaveURL(/\/admin\/projects\?status=PUBLISHED$/);
    await expect(filters).toHaveAccessibleName("Filters, 1 active");
    expect(
      applied.some((frame) => frame.open && frame.checked.PUBLISHED === "true"),
      "the open dropdown showed the chosen filter",
    ).toBe(true);
    expect(closingFramesShowingResync(applied, "PUBLISHED"), "no closing frame reverts the list to the applied filters").toEqual([]);

    // Clearing must close from the applied state instead of blanking the list while it is still visible.
    await filters.click();
    await expect(dialog.getByRole("checkbox", { name: "PUBLISHED", exact: true })).toHaveAttribute("aria-checked", "true");
    const cleared = await recordPopoverDuring(page, async () => {
      await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    });
    await expect(page).toHaveURL(/\/admin\/projects$/);
    await expect(filters).toHaveAccessibleName("Filters");
    expect(
      cleared.some((frame) => frame.open && frame.checked.PUBLISHED === "true"),
      "the open dropdown showed the applied filter before clearing",
    ).toBe(true);
    expect(closingFramesShowingResync(cleared, "PUBLISHED"), "no closing frame clears the list while it is still visible").toEqual([]);
  } finally {
    await db.query('DELETE FROM "user" WHERE id=$1', [authorId]);
    await db.end();
  }
});
