import "server-only";

import { cache } from "react";
import { connection } from "next/server";

import type { Locale } from "@/app/[lang]/locales";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { localizedDetail } from "@/lib/project-content";

export const legacyProjectSlugs: Record<string, string> = {
  "1": "perfect-panel",
  "2": "pampadu",
  "3": "mission-crm",
};

const projectCardSelect = {
  translations: { select: { locale: true, title: true, shortDescription: true } },
  id: true,
  title: true,
  slug: true,
  shortDescription: true,
  coverImage: true,
  coverAlt: true,
  sourceLocale: true,
  publishedAt: true,
  tags: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.ProjectSelect;

const projectDetailSelect = {
  ...projectCardSelect,
  translations: true,
  description: true,
  demoUrl: true,
  repositoryUrl: true,
  seoTitle: true,
  seoDescription: true,
  updatedAt: true,
} satisfies Prisma.ProjectSelect;

export type PublicProjectCard = Prisma.ProjectGetPayload<{ select: typeof projectCardSelect }>;
export type PublicProjectDetail = Prisma.ProjectGetPayload<{ select: typeof projectDetailSelect }>;

async function queryPublishedProjects(page: number, limit = 6) {
  await connection();

  const where = { status: "PUBLISHED" } satisfies Prisma.ProjectWhereInput;
  const [items, total] = await Promise.all([
    prisma.project.findMany({
      where,
      select: projectCardSelect,
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.project.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}

export const listPublishedProjects = cache(queryPublishedProjects);

export async function getFeaturedProjects() {
  await connection();

  const featured = await prisma.project.findMany({
    where: { status: "PUBLISHED", featuredPosition: { not: null } },
    select: projectCardSelect,
    orderBy: { featuredPosition: "asc" },
    take: 3,
  });

  if (featured.length === 3) return featured;

  const remaining = await prisma.project.findMany({
    where: { status: "PUBLISHED", id: { notIn: featured.map((project) => project.id) } },
    select: projectCardSelect,
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: 3 - featured.length,
  });

  return [...featured, ...remaining];
}

async function findPublishedProject(slug: string, lang: Locale) {
  await connection();

  const canonicalSlug = Object.hasOwn(legacyProjectSlugs, slug) ? legacyProjectSlugs[slug] : undefined;
  if (!canonicalSlug) {
    const project = await prisma.project.findUnique({
      where: { slug, status: "PUBLISHED" },
      select: projectDetailSelect,
    });
    return project ? localizedDetail(project, lang) : null;
  }

  const projects = await prisma.project.findMany({
    where: { slug: { in: [canonicalSlug, slug] }, status: "PUBLISHED" },
    select: projectDetailSelect,
  });
  const project = projects.find((row) => row.slug === canonicalSlug) ?? projects[0];
  return project ? localizedDetail(project, lang) : null;
}

export const getPublishedProject = cache(findPublishedProject);

export async function listPublishedProjectSitemapEntries() {
  await connection();

  return prisma.project.findMany({
    where: { status: "PUBLISHED" },
    select: { translations: { select: { locale: true } }, slug: true, sourceLocale: true, updatedAt: true },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
  });
}
