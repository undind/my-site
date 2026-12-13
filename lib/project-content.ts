import sanitize from "sanitize-html";

import { hasLocale, type Locale, locales } from "@/app/[lang]/locales";
import { emptyContent, type ProjectContent } from "@/lib/validations/admin/project/create";

export function cleanDescription(html: string) {
  return sanitize(html, {
    allowedTags: ["p", "br", "h2", "h3", "strong", "em", "s", "u", "code", "pre", "ul", "ol", "li", "blockquote", "hr"],
    allowedAttributes: { ol: ["start"] },
    nestingLimit: 20,
  });
}

export function shouldClearCoverAlt(previousCover: string | undefined, nextCover: string) {
  return Boolean(previousCover && previousCover !== nextCover);
}

function plainDescription(html: string) {
  return sanitize(html.replace(/<br\s*\/?>|<\/(?:p|h2|h3|pre)>/g, "\n"), { allowedTags: [], allowedAttributes: {} })
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();
}

function legacyHtml(value: string) {
  return value
    .split(/\r?\n\r?\n/)
    .map((p) => "<p>" + p.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replace(/\r?\n/g, "<br>") + "</p>")
    .join("");
}

type Stored = {
  sourceLocale: string | null;
  title: string;
  shortDescription: string;
  description: string;
  coverAlt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  translations: (ProjectContent & { locale: string })[];
};

export function projectLanguages(project: { sourceLocale: string | null; translations: { locale: string }[] }) {
  const source = project.sourceLocale && hasLocale(project.sourceLocale) ? project.sourceLocale : "en";
  return [source, ...locales.filter((lang) => lang !== source && project.translations.some((t) => t.locale === lang))] as Locale[];
}

export function editorContent(project: Stored, lang: Locale): ProjectContent {
  const row = project.translations.find((t) => t.locale === lang);
  if (!row && projectLanguages(project)[0] !== lang) return { ...emptyContent };
  const content = row ?? project;
  return {
    title: content.title,
    shortDescription: content.shortDescription,
    description: row ? cleanDescription(row.description) : legacyHtml(project.description),
    seoTitle: content.seoTitle ?? "",
    seoDescription: content.seoDescription ?? "",
    coverAlt: content.coverAlt ?? "",
  };
}

export function localizedDetail<T extends Stored>(project: T, lang: Locale) {
  const languages = projectLanguages(project);
  const sourceLocale = languages.includes(lang) ? lang : languages[0];
  return { ...project, ...editorContent(project, sourceLocale), sourceLocale, languages };
}

export function projectWrites(content: Record<Locale, ProjectContent>, source: Locale) {
  const translations = locales.filter((locale) => content[locale].title).map((locale) => ({ ...content[locale], locale, description: cleanDescription(content[locale].description) }));
  const primary = content[source];
  return { translations, primary: { ...primary, description: plainDescription(cleanDescription(primary.description)) } };
}
