"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { randomUUID } from "node:crypto";

import { type Locale, locales } from "@/app/[lang]/locales";
import { requireAuth } from "@/lib/auth-server";
import { type BlogEditorState, blogEditorState } from "@/lib/blog-recovery";
import { AppError } from "@/lib/db/errors";
import { archiveBlogPost, createBlogPost, getBlogPost, publishBlogPost, saveBlogPost, withdrawBlogEdition } from "@/lib/queries/blog";
import { blogIdSchema, blogLocaleSchema, blogVersionSchema, blogVersionsSchema, type SaveBlogInput, saveBlogSchema } from "@/lib/validations/admin/blog";

export type BlogActionResult = {
  success: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  versions?: Partial<Record<Locale, number>>;
  conflictLocale?: Locale;
  recoveryRequired?: boolean;
};

function revalidateBlogPaths(slug?: string) {
  revalidatePath("/admin/blog");
  revalidatePath("/admin/dashboard");
  revalidatePath("/sitemap.xml");
  for (const lang of locales) {
    revalidatePath(`/${lang}/blog`);
    revalidatePath(`/${lang}/blog/feed.xml`);
    if (slug) revalidatePath(`/${lang}/blog/${slug}`);
  }
}

function validationErrors(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return Object.fromEntries(error.issues.map((issue) => [issue.path.map(String).join("."), [issue.message]]));
}

function actionError(error: unknown, fallback: string, operation: string): BlogActionResult {
  if (error instanceof AppError) {
    if (error.code === "CONFLICT") return { success: false, errors: { slug: ["An article with this slug already exists."] } };
    if (error.code === "NOT_FOUND") return { success: false, message: "Article not found." };
    if (error.code === "STALE_EDIT") {
      const locale = error.field?.split(".").pop();
      return {
        success: false,
        message: error.message,
        conflictLocale: blogLocaleSchema.safeParse(locale).success ? (locale as Locale) : undefined,
        recoveryRequired: true,
      };
    }
    if (error.code === "INVALID_REFERENCE") {
      return { success: false, message: error.field ? undefined : error.message, errors: error.field ? { [error.field]: [error.message] } : undefined };
    }
  }
  console.error("Blog action failed", { operation, code: error instanceof AppError ? error.code : "UNKNOWN", requestId: randomUUID() });
  return { success: false, message: fallback };
}

export async function createBlogAction(input: SaveBlogInput): Promise<BlogActionResult> {
  await requireAuth();
  const parsed = saveBlogSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: "Check the article fields.", errors: validationErrors(parsed.error) };

  let post;
  try {
    post = await createBlogPost(parsed.data);
  } catch (error) {
    return actionError(error, "Failed to create the article.", "create");
  }
  revalidateBlogPaths(post.slug);
  revalidatePath(`/admin/blog/edit/${post.id}`);
  redirect(`/admin/blog/edit/${post.id}`);
}

export async function saveBlogAction(id: string, input: SaveBlogInput, expectedSlug: string, versions: Record<Locale, number>, editedLocales: Locale[], slugDirty: boolean): Promise<BlogActionResult> {
  await requireAuth();
  if (!blogIdSchema.safeParse(id).success) return { success: false, message: "Invalid article identifier." };
  const parsed = saveBlogSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: "Check the article fields.", errors: validationErrors(parsed.error) };
  const parsedVersions = blogVersionsSchema.safeParse(versions);
  if (!parsedVersions.success) return { success: false, message: "Invalid draft version." };
  if (!Array.isArray(editedLocales) || typeof slugDirty !== "boolean") return { success: false, message: "Invalid draft changes." };
  const localesToSave = [...new Set(editedLocales)].filter((locale): locale is Locale => blogLocaleSchema.safeParse(locale).success);
  if (localesToSave.length !== editedLocales.length || (slugDirty && !saveBlogSchema.shape.slug.safeParse(expectedSlug).success)) {
    return { success: false, message: "Invalid draft changes." };
  }

  try {
    const post = await saveBlogPost(id, parsed.data, expectedSlug, parsedVersions.data, localesToSave, slugDirty);
    revalidateBlogPaths(post.slug);
    revalidatePath(`/admin/blog/edit/${id}`);
    return {
      success: true,
      message: "Draft saved.",
      versions: Object.fromEntries(post.drafts.filter((draft) => localesToSave.includes(draft.locale)).map((draft) => [draft.locale, draft.version])) as Partial<Record<Locale, number>>,
    };
  } catch (error) {
    return actionError(error, "Failed to save the draft. Please try again.", "save");
  }
}

export async function publishBlogAction(id: string, locale: Locale, version: number, expectedSlug: string): Promise<BlogActionResult> {
  await requireAuth();
  const parsedSlug = saveBlogSchema.shape.slug.safeParse(expectedSlug);
  if (!blogIdSchema.safeParse(id).success || !blogLocaleSchema.safeParse(locale).success || !blogVersionSchema.safeParse(version).success || !parsedSlug.success) {
    return { success: false, message: "Invalid publication request." };
  }

  try {
    const post = await publishBlogPost(id, locale, version, parsedSlug.data);
    revalidateBlogPaths(post.slug);
    revalidatePath(`/admin/blog/edit/${id}`);
    revalidatePath(`/admin/blog/preview/${id}`);
    return { success: true, message: `${locale.toUpperCase()} published.` };
  } catch (error) {
    return actionError(error, "Failed to publish the article. Please try again.", "publish");
  }
}

export async function withdrawBlogAction(id: string, locale: Locale): Promise<BlogActionResult> {
  await requireAuth();
  if (!blogIdSchema.safeParse(id).success || !blogLocaleSchema.safeParse(locale).success) return { success: false, message: "Invalid withdrawal request." };
  try {
    const post = await getBlogPost(id);
    if (!post) return { success: false, message: "Article not found." };
    await withdrawBlogEdition(id, locale);
    revalidateBlogPaths(post.slug);
    return { success: true, message: `${locale.toUpperCase()} withdrawn.` };
  } catch (error) {
    return actionError(error, "Failed to withdraw the edition.", "withdraw");
  }
}

export async function archiveBlogAction(id: string): Promise<BlogActionResult> {
  await requireAuth();
  if (!blogIdSchema.safeParse(id).success) return { success: false, message: "Invalid article identifier." };
  try {
    const post = await getBlogPost(id);
    if (!post) return { success: false, message: "Article not found." };
    await archiveBlogPost(id);
    revalidateBlogPaths(post.slug);
    return { success: true, message: "Article archived. Publish an edition explicitly to restore it." };
  } catch (error) {
    return actionError(error, "Failed to archive the article.", "archive");
  }
}

export type BlogRefreshResult = {
  success: boolean;
  message?: string;
  state?: BlogEditorState;
};

/** Fresh authenticated article state, fetched before merging a recovery copy onto stale history defaults. */
export async function refreshBlogEditorAction(id: string): Promise<BlogRefreshResult> {
  await requireAuth();
  if (!blogIdSchema.safeParse(id).success) return { success: false, message: "Invalid article identifier." };
  try {
    const post = await getBlogPost(id);
    if (!post) return { success: false, message: "Article not found." };
    return { success: true, state: blogEditorState(post) };
  } catch (error) {
    return actionError(error, "Could not refresh the article. Your unsaved edits are still here.", "refresh");
  }
}
