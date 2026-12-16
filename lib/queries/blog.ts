import "server-only";

import type { Locale } from "@/app/[lang]/locales";
import type { Prisma } from "@/generated/prisma/client";
import { requireAuth } from "@/lib/auth-server";
import { type BlogDocument, cloneEmptyBlogDocument, getBlogReadingTime, validateBlogDocument } from "@/lib/blog-content";
import { hasBlogBodyContent } from "@/lib/blog-edition";
import { isRegisteredBlogAsset } from "@/lib/blog-media";
import { AppError, handlePrismaError } from "@/lib/db/errors";
import { prisma } from "@/lib/prisma";
import { type BlogEditionInput, publishBlogEditionSchema, type SaveBlogInput } from "@/lib/validations/admin/blog";
import type { BlogFilters } from "@/lib/validations/admin/blog-filters";

const blogInclude = {
  drafts: true,
  publications: { orderBy: { locale: "asc" as const } },
} satisfies Prisma.BlogPostInclude;

function validateAssets(edition: BlogEditionInput, fieldPrefix = "") {
  if (edition.coverKey && !isRegisteredBlogAsset(edition.coverKey)) {
    throw new AppError("INVALID_REFERENCE", "Select a registered blog cover.", `${fieldPrefix}coverKey`);
  }
  const errors = validateBlogDocument(edition.body, { isAssetRegistered: isRegisteredBlogAsset });
  if (errors.length) throw new AppError("INVALID_REFERENCE", errors[0], `${fieldPrefix}body`);
}

function editionData(edition: BlogEditionInput) {
  const body = hasBlogBodyContent(edition.body) ? edition.body : cloneEmptyBlogDocument();
  return {
    ...edition,
    body: body as unknown as Prisma.InputJsonValue,
    coverKey: edition.coverKey || null,
    topics: [...edition.topics],
  };
}

// Match isBlankBlogEdition even for older documents saved with empty Tiptap paragraphs.
async function blankPostIds(authorId: string, locale?: Locale) {
  const posts = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p."id" FROM "BlogPost" p
    WHERE p."authorId" = ${authorId}
      AND NOT EXISTS (
        SELECT 1 FROM "BlogDraft" d
        WHERE d."postId" = p."id"
          AND (${locale ?? null}::text IS NULL OR d."locale"::text = ${locale ?? null})
          AND (
            d."title" ~ '[^[:space:]]' OR d."summary" ~ '[^[:space:]]'
            OR d."body" @? 'strict $.document.content.** ? (
              @.type == "image" || @.type == "horizontalRule" ||
              (@.type == "text" && @.text like_regex "[^[:space:]]")
            )'
          )
      )
  `;
  return posts.map((post) => post.id);
}

function startedDraftWhere(emptyIds: string[]): Prisma.BlogPostWhereInput {
  return { archivedAt: null, publications: { none: {} }, id: { notIn: emptyIds } };
}

function statusConditions(status: BlogFilters["status"], changedIds: string[], emptyIds: string[]): Prisma.BlogPostWhereInput[] {
  const live = { some: { withdrawnAt: null } } satisfies Prisma.BlogPublicationListRelationFilter;
  const neverPublished = { none: {} } satisfies Prisma.BlogPublicationListRelationFilter;
  return status.map((value) => {
    switch (value) {
      case "published":
        return { archivedAt: null, publications: live };
      case "draft":
        return startedDraftWhere(emptyIds);
      case "empty":
        return { archivedAt: null, publications: neverPublished, id: { in: emptyIds } };
      case "archived":
        return { archivedAt: { not: null } };
      case "changes":
        return { id: { in: changedIds } };
      case "withdrawn":
        return { publications: { some: { withdrawnAt: { not: null } } } };
    }
  });
}

export async function getBlogPosts(filters: BlogFilters) {
  const session = await requireAuth();
  const { page, limit, search, status, language } = filters;
  const changedIds = status.includes("changes")
    ? (
        await prisma.$queryRaw<{ id: string }[]>`
        SELECT "BlogPost"."id"
        FROM "BlogPost"
        WHERE "BlogPost"."authorId" = ${session.user.id}
          AND EXISTS (
            SELECT 1 FROM "BlogDraft"
            JOIN "BlogPublication"
              ON "BlogPublication"."postId" = "BlogDraft"."postId"
              AND "BlogPublication"."locale" = "BlogDraft"."locale"
            WHERE "BlogDraft"."postId" = "BlogPost"."id"
              AND "BlogDraft"."version" > "BlogPublication"."sourceDraftVersion"
          )
      `
      ).map((row) => row.id)
    : [];
  const needsEmptyIds = status.includes("empty") || status.includes("draft");
  const selectedLocale = language.length === 1 ? language[0] : undefined;
  const emptyIds = needsEmptyIds || (language.length && !selectedLocale) ? await blankPostIds(session.user.id) : [];
  const untranslatedIds = selectedLocale ? await blankPostIds(session.user.id, selectedLocale) : emptyIds;
  const conditions = statusConditions(status, changedIds, emptyIds);
  const groups: Prisma.BlogPostWhereInput[] = [
    ...(conditions.length ? [{ OR: conditions }] : []),
    ...(language.length ? [{ OR: [{ id: { notIn: untranslatedIds } }, { publications: { some: { locale: { in: language } } } }] }] : []),
    ...(search
      ? [{ OR: [{ drafts: { some: { title: { contains: search, mode: "insensitive" as const } } } }, { publications: { some: { title: { contains: search, mode: "insensitive" as const } } } }] }]
      : []),
  ];
  const where: Prisma.BlogPostWhereInput = { authorId: session.user.id, ...(groups.length && { AND: groups }) };

  try {
    const [items, total] = await Promise.all([
      prisma.blogPost.findMany({
        where,
        include: blogInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.blogPost.count({ where }),
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total, hasPreviousPage: page > 1 } };
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function getBlogPost(id: string) {
  const session = await requireAuth();
  try {
    return await prisma.blogPost.findFirst({ where: { id, authorId: session.user.id }, include: blogInclude });
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function createBlogPost(input: SaveBlogInput) {
  const session = await requireAuth();
  (["en", "ru"] as const).forEach((locale) => validateAssets(input.editions[locale], `editions.${locale}.`));
  try {
    return await prisma.blogPost.create({
      data: {
        slug: input.slug,
        authorId: session.user.id,
        drafts: { create: (["en", "ru"] as const).map((locale) => ({ locale, ...editionData(input.editions[locale]) })) },
      },
      include: blogInclude,
    });
  } catch (error) {
    handlePrismaError(error);
  }
}

async function lockBlogPost(tx: Prisma.TransactionClient, id: string, authorId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "BlogPost"
    WHERE "id" = ${id} AND "authorId" = ${authorId}
    FOR UPDATE
  `;
  if (!rows.length) throw new AppError("NOT_FOUND", "Article not found.");
}

export async function saveBlogPost(id: string, input: SaveBlogInput, expectedSlug: string, versions: Record<Locale, number>, editedLocales: Locale[] = ["en", "ru"], slugDirty = true) {
  const session = await requireAuth();
  editedLocales.forEach((locale) => validateAssets(input.editions[locale], `editions.${locale}.`));
  try {
    return await prisma.$transaction(async (tx) => {
      await lockBlogPost(tx, id, session.user.id);
      const current = await tx.blogPost.findUnique({ where: { id }, include: { drafts: true } });
      if (!current) throw new AppError("NOT_FOUND", "Article not found.");

      for (const locale of editedLocales) {
        const draft = current.drafts.find((item) => item.locale === locale);
        if (!draft || draft.version !== versions[locale]) {
          throw new AppError("STALE_EDIT", "This article was saved in another tab. Copy your current text, then reload the latest version.", `editions.${locale}`);
        }
      }

      if (slugDirty) {
        const result = await tx.blogPost.updateMany({
          where: { id, authorId: session.user.id, publishedAt: null, slug: expectedSlug },
          data: { slug: input.slug },
        });
        if (!result.count) throw new AppError("STALE_EDIT", "The slug changed or the article was published in another tab. Copy your current text, then reload the latest version.", "slug");
      }
      for (const locale of editedLocales) {
        const result = await tx.blogDraft.updateMany({
          where: { postId: id, locale, version: versions[locale] },
          data: { ...editionData(input.editions[locale]), version: { increment: 1 }, savedAt: new Date() },
        });
        if (!result.count) throw new AppError("STALE_EDIT", "This article was saved in another tab. Copy your current text, then reload the latest version.", `editions.${locale}`);
      }
      return tx.blogPost.findUniqueOrThrow({ where: { id }, include: blogInclude });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    handlePrismaError(error);
  }
}

function snapshotsEqual(
  publication: { title: string; summary: string; body: unknown; coverKey: string | null; coverAlt: string; seoTitle: string; seoDescription: string; topics: string[] },
  edition: ReturnType<typeof editionData>,
) {
  return (
    JSON.stringify({
      title: publication.title,
      summary: publication.summary,
      body: publication.body,
      coverKey: publication.coverKey,
      coverAlt: publication.coverAlt,
      seoTitle: publication.seoTitle,
      seoDescription: publication.seoDescription,
      topics: publication.topics,
    }) === JSON.stringify(edition)
  );
}

export async function publishBlogPost(id: string, locale: Locale, version: number, expectedSlug: string) {
  const session = await requireAuth();
  try {
    return await prisma.$transaction(async (tx) => {
      await lockBlogPost(tx, id, session.user.id);
      const post = await tx.blogPost.findUnique({ where: { id }, include: { drafts: true, publications: true } });
      if (!post) throw new AppError("NOT_FOUND", "Article not found.");
      const draft = post.drafts.find((item) => item.locale === locale);
      if (!draft) throw new AppError("NOT_FOUND", "Draft not found.");
      if (post.slug !== expectedSlug) {
        throw new AppError("STALE_EDIT", "The slug changed in another tab. Reload the latest version before publishing.", "slug");
      }
      if (draft.version !== version) throw new AppError("STALE_EDIT", "Save or reload the latest draft before publishing.", `editions.${locale}`);

      const candidate = { ...draft, body: draft.body as unknown as BlogDocument, coverKey: draft.coverKey ?? "" };
      const parsed = publishBlogEditionSchema.safeParse(candidate);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new AppError("INVALID_REFERENCE", issue.message, `editions.${locale}.${issue.path.join(".")}`);
      }
      validateAssets(parsed.data, `editions.${locale}.`);
      const snapshot = { ...editionData(parsed.data), readingTime: getBlogReadingTime(parsed.data.body), sourceDraftVersion: draft.version };
      const existing = post.publications.find((item) => item.locale === locale) ?? null;
      const now = new Date();
      const changed = !existing || !snapshotsEqual(existing, editionData(parsed.data));

      if (existing && existing.sourceDraftVersion === draft.version && !existing.withdrawnAt && !post.archivedAt) return post;
      await tx.blogPublication.upsert({
        where: { postId_locale: { postId: id, locale } },
        create: { postId: id, locale, ...snapshot, firstPublishedAt: existing?.firstPublishedAt ?? now, revisedAt: null },
        update: { ...snapshot, withdrawnAt: null, revisedAt: changed && existing ? now : existing?.revisedAt },
      });
      await tx.blogPost.update({ where: { id }, data: { publishedAt: post.publishedAt ?? now, archivedAt: null } });
      return tx.blogPost.findUniqueOrThrow({ where: { id }, include: blogInclude });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    handlePrismaError(error);
  }
}

export async function withdrawBlogEdition(id: string, locale: Locale) {
  const session = await requireAuth();
  try {
    await prisma.$transaction(async (tx) => {
      await lockBlogPost(tx, id, session.user.id);
      await tx.blogPublication.update({ where: { postId_locale: { postId: id, locale } }, data: { withdrawnAt: new Date() } });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    handlePrismaError(error);
  }
}

export async function archiveBlogPost(id: string) {
  const session = await requireAuth();
  try {
    await prisma.$transaction(async (tx) => {
      await lockBlogPost(tx, id, session.user.id);
      const now = new Date();
      await tx.blogPost.update({ where: { id }, data: { archivedAt: now } });
      await tx.blogPublication.updateMany({ where: { postId: id, withdrawnAt: null }, data: { withdrawnAt: now } });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    handlePrismaError(error);
  }
}

export async function getBlogCounts() {
  const session = await requireAuth();
  const owner = { authorId: session.user.id };
  const [total, published, draft, archived] = await Promise.all([
    prisma.blogPost.count({ where: owner }),
    prisma.blogPost.count({ where: { ...owner, archivedAt: null, publications: { some: { withdrawnAt: null } } } }),
    blankPostIds(owner.authorId).then((ids) => prisma.blogPost.count({ where: { ...owner, ...startedDraftWhere(ids) } })),
    prisma.blogPost.count({ where: { ...owner, archivedAt: { not: null } } }),
  ]);
  return { total, published, draft, archived };
}
