import { type Locale, locales } from "@/app/[lang]/locales";
import type { BlogDocument, BlogNode } from "@/lib/blog-content";

export type BlogEditionSummary = {
  locale: Locale;
  title?: string | null;
  summary?: string | null;
  body?: unknown;
};

/** The order the admin table uses when it picks the headline shown for an article. */
export const adminBlogLocalePreference: readonly Locale[] = ["en", "ru"];

const filled = (value?: string | null) => !!value && value.trim().length > 0;

function hasMeaningfulNode(node: BlogNode): boolean {
  if (!node || typeof node !== "object") return false;
  if (node.type === "text") return typeof node.text === "string" && filled(node.text);
  if (node.type === "image" || node.type === "horizontalRule") return true;
  return Array.isArray(node.content) && node.content.some(hasMeaningfulNode);
}

/** True when a Tiptap document contains any non-whitespace text or non-empty media/divider block. */
export function hasBlogBodyContent(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const document = (body as Partial<BlogDocument>).document;
  if (!document || !Array.isArray(document.content)) return false;
  return document.content.some(hasMeaningfulNode);
}

/** A translation nobody has started: no title, no summary and no text or media in the body. */
export function isBlankBlogEdition(edition: { title?: string | null; summary?: string | null; body?: unknown }): boolean {
  return !filled(edition.title) && !filled(edition.summary) && !hasBlogBodyContent(edition.body);
}

/**
 * Picks the translation the admin UI should show first: the one with a headline, otherwise the one
 * with a summary or article text, otherwise the first translation in the preferred order.
 * Explicit language choices never go through this helper.
 */
export function pickBlogEdition<T extends BlogEditionSummary>(editions: readonly T[], preference: readonly Locale[] = locales): T | undefined {
  const ordered = preference.map((locale) => editions.find((edition) => edition.locale === locale)).filter((edition): edition is T => !!edition);
  return ordered.find((edition) => filled(edition.title)) ?? ordered.find((edition) => !isBlankBlogEdition(edition)) ?? ordered[0];
}
