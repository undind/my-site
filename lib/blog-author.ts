import type { Locale } from "@/app/[lang]/locales";

const publicAuthorNames: Record<Locale, string> = {
  en: "Sergey Antonov",
  ru: "Сергей Антонов",
};

export function getPublicBlogAuthor(lang: Locale): string {
  return publicAuthorNames[lang];
}
