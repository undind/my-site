import { z } from "zod";

import { isBlogTopic } from "@/lib/blog-content";

const pageSchema = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(10000)).catch(1);
const topicSchema = z.string().refine(isBlogTopic).optional().catch(undefined);

export function parsePublicBlogParams(searchParams: Record<string, string | string[] | undefined>) {
  const parsed = z.object({ page: pageSchema, topic: topicSchema }).catch({ page: 1, topic: undefined }).parse(searchParams);
  return { page: parsed.page, topic: parsed.topic };
}

export function getBlogArchiveHref(lang: string, page = 1, topic?: string) {
  const params = new URLSearchParams();
  if (topic) params.set("topic", topic);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/${lang}/blog${query ? `?${query}` : ""}`;
}
