import "server-only";

import { cache } from "react";
import { connection } from "next/server";

import type { Locale } from "@/app/[lang]/locales";
import type { Prisma } from "@/generated/prisma/client";
import { publicBlogVisibility } from "@/lib/blog-visibility";
import { prisma } from "@/lib/prisma";

const publicPostSelect = {
  id: true,
  slug: true,
  publishedAt: true,
} satisfies Prisma.BlogPostSelect;

const publicationListSelect = {
  postId: true,
  locale: true,
  title: true,
  summary: true,
  readingTime: true,
  topics: true,
  firstPublishedAt: true,
  revisedAt: true,
  post: { select: publicPostSelect },
} satisfies Prisma.BlogPublicationSelect;

/** Archive cards also show the cover thumbnail, which the feed does not need. */
const publicationCardSelect = {
  ...publicationListSelect,
  coverKey: true,
  coverAlt: true,
} satisfies Prisma.BlogPublicationSelect;

const publicationDetailSelect = {
  ...publicationListSelect,
  body: true,
  coverKey: true,
  coverAlt: true,
  seoTitle: true,
  seoDescription: true,
  sourceDraftVersion: true,
} satisfies Prisma.BlogPublicationSelect;

export type PublicBlogCard = Prisma.BlogPublicationGetPayload<{ select: typeof publicationCardSelect }>;
export type PublicBlogEdition = Prisma.BlogPublicationGetPayload<{ select: typeof publicationDetailSelect }>;

async function queryPublishedBlogPosts(lang: Locale, page: number, topic?: string, limit = 8) {
  await connection();
  const where = publicBlogVisibility(lang, topic);
  const [items, total] = await Promise.all([
    prisma.blogPublication.findMany({
      where,
      select: publicationCardSelect,
      orderBy: [{ firstPublishedAt: "desc" }, { postId: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.blogPublication.count({ where }),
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

export const listPublishedBlogPosts = cache(queryPublishedBlogPosts);

async function findPublishedBlogPost(slug: string, lang: Locale) {
  await connection();
  const post = await prisma.blogPost.findFirst({
    where: { slug, archivedAt: null, publications: { some: publicBlogVisibility() } },
    select: {
      ...publicPostSelect,
      publications: { where: { withdrawnAt: null }, select: publicationDetailSelect },
    },
  });

  if (!post) return null;
  const edition = post.publications.find((publication) => publication.locale === lang) ?? null;
  return {
    post: { id: post.id, slug: post.slug, publishedAt: post.publishedAt },
    edition: edition ? { ...edition, post: { id: post.id, slug: post.slug, publishedAt: post.publishedAt } } : null,
    availableLocales: post.publications.map((publication) => publication.locale),
  };
}

export const getPublishedBlogPost = cache(findPublishedBlogPost);

export async function getNextPublishedBlogPost(post: Pick<PublicBlogCard, "postId" | "firstPublishedAt">, lang: Locale) {
  await connection();
  return prisma.blogPublication.findFirst({
    where: {
      ...publicBlogVisibility(lang),
      OR: [{ firstPublishedAt: { lt: post.firstPublishedAt } }, { firstPublishedAt: post.firstPublishedAt, postId: { lt: post.postId } }],
    },
    select: publicationListSelect,
    orderBy: [{ firstPublishedAt: "desc" }, { postId: "desc" }],
  });
}

export async function listPublishedBlogSitemapEntries() {
  await connection();
  return prisma.blogPublication.findMany({
    where: publicBlogVisibility(),
    select: { locale: true, firstPublishedAt: true, revisedAt: true, post: { select: { slug: true } } },
    orderBy: [{ firstPublishedAt: "desc" }, { postId: "desc" }],
  });
}

export async function listPublishedBlogFeedEntries(lang: Locale) {
  await connection();
  return prisma.blogPublication.findMany({
    where: publicBlogVisibility(lang),
    select: publicationListSelect,
    orderBy: [{ firstPublishedAt: "desc" }, { postId: "desc" }],
    take: 50,
  });
}
