import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { locales } from "@/app/[lang]/locales";
import { projectLanguages } from "@/lib/project-content";
import { listPublishedProjectSitemapEntries } from "@/lib/queries/public-projects";
import { getAbsoluteUrl } from "@/lib/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const staticEntries: MetadataRoute.Sitemap = locales.flatMap((lang) =>
    ["", "/about", "/projects", "/blog"].map((path) => ({
      url: getAbsoluteUrl(`/${lang}${path}`),
      changeFrequency: path === "/projects" ? ("weekly" as const) : ("monthly" as const),
    })),
  );

  try {
    const projects = await listPublishedProjectSitemapEntries();
    const projectEntries: MetadataRoute.Sitemap = projects.flatMap((project) =>
      projectLanguages(project).map((lang) => ({
        url: getAbsoluteUrl(`/${lang}/projects/${project.slug}`),
        lastModified: project.updatedAt,
        changeFrequency: "monthly" as const,
      })),
    );
    return [...staticEntries, ...projectEntries];
  } catch {
    return staticEntries;
  }
}
