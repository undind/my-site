import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { locales } from "@/app/[lang]/locales";
import { projectLanguages } from "@/lib/project-content";
import { listPublishedBlogSitemapEntries } from "@/lib/queries/public-blog";
import { listPublishedProjectSitemapEntries } from "@/lib/queries/public-projects";
import { getAbsoluteUrl } from "@/lib/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const staticEntries: MetadataRoute.Sitemap = locales.flatMap((lang) =>
    ["", "/about", "/projects", "/blog"].map((path) => ({
      url: getAbsoluteUrl(`/${lang}${path}`),
      changeFrequency: path === "/projects" || path === "/blog" ? ("weekly" as const) : ("monthly" as const),
    })),
  );

  const [projectsResult, blogResult] = await Promise.allSettled([listPublishedProjectSitemapEntries(), listPublishedBlogSitemapEntries()]);
  const projectEntries: MetadataRoute.Sitemap =
    projectsResult.status === "fulfilled"
      ? projectsResult.value.flatMap((project) =>
          projectLanguages(project).map((lang) => ({
            url: getAbsoluteUrl(`/${lang}/projects/${project.slug}`),
            lastModified: project.updatedAt,
            changeFrequency: "monthly" as const,
          })),
        )
      : [];
  const blogEntries: MetadataRoute.Sitemap =
    blogResult.status === "fulfilled"
      ? blogResult.value.map((edition) => ({
          url: getAbsoluteUrl(`/${edition.locale}/blog/${edition.post.slug}`),
          lastModified: edition.revisedAt ?? edition.firstPublishedAt,
          changeFrequency: "monthly" as const,
        }))
      : [];

  if (projectsResult.status === "rejected") console.error("Project sitemap query failed.");
  if (blogResult.status === "rejected") console.error("Blog sitemap query failed.");
  return [...staticEntries, ...projectEntries, ...blogEntries];
}
