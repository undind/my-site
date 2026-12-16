import { z } from "zod";

const positiveInt = z.coerce.number().int().min(1);
const statusSchema = z.enum(["draft", "empty", "published", "archived", "changes", "withdrawn"]);
const localeSchema = z.enum(["en", "ru"]);

export const blogFiltersSchema = z.object({
  page: positiveInt.default(1),
  limit: positiveInt.max(100).default(10),
  search: z.string().trim().max(100).default(""),
  status: z.array(statusSchema).default([]),
  language: z.array(localeSchema).default([]),
});

export type BlogFilters = z.infer<typeof blogFiltersSchema>;
type RawSearchParams = Record<string, string | string[] | undefined>;

export function parseBlogFilters(params: RawSearchParams): BlogFilters {
  const array = (value: unknown) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
  const parse = <T>(schema: z.ZodType<T>, value: unknown, fallback: T) => {
    const result = schema.safeParse(value);
    return result.success ? result.data : fallback;
  };

  return {
    page: parse(positiveInt, params.page, 1),
    limit: parse(positiveInt.max(100), params.limit, 10),
    search: parse(z.string().trim().max(100), params.search, ""),
    status: array(params.status).filter((value): value is z.infer<typeof statusSchema> => statusSchema.safeParse(value).success),
    language: array(params.language).filter((value): value is z.infer<typeof localeSchema> => localeSchema.safeParse(value).success),
  };
}

export function getAdminBlogHref(filters: BlogFilters, page = filters.page) {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set("search", filters.search.trim());
  filters.status.forEach((status) => params.append("status", status));
  filters.language.forEach((locale) => params.append("language", locale));
  if (filters.limit !== 10) params.set("limit", String(filters.limit));
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/blog${query ? `?${query}` : ""}`;
}
