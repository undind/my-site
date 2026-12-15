import type { Locale } from "@/app/[lang]/locales";
import type { Prisma } from "@/generated/prisma/client";

export function publicBlogVisibility(lang?: Locale, topic?: string): Prisma.BlogPublicationWhereInput {
  return {
    ...(lang && { locale: lang }),
    withdrawnAt: null,
    post: { archivedAt: null },
    ...(topic && { topics: { has: topic } }),
  };
}
