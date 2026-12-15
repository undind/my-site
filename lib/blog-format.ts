import type { Locale } from "@/app/[lang]/locales";

export const SITE_TIME_ZONE = "Europe/Moscow";

export function formatBlogDate(date: Date, lang: Locale) {
  return new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: SITE_TIME_ZONE }).format(date);
}

export function formatBlogDateTime(date: Date, lang: Locale) {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: SITE_TIME_ZONE }).format(date);
}

export function localizeReadingTime(template: string, minutes: number) {
  return template.replace("{minutes}", String(minutes));
}
