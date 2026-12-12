import { type ProjectFilters } from "@/lib/validations/admin/project/filters";

export function getProjectsHref(filters: ProjectFilters, page = filters.page) {
  const params = new URLSearchParams();
  const search = filters.search.trim();

  if (search) params.set("search", search);
  filters.status.forEach((status) => params.append("status", status));
  filters.tags.forEach((tag) => params.append("tags", tag));
  if (filters.limit !== 10) params.set("limit", String(filters.limit));
  if (page > 1) params.set("page", String(page));

  const query = params.toString();
  return query ? `/admin/projects?${query}` : "/admin/projects";
}
