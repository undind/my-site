CREATE TYPE "BlogLocale" AS ENUM ('en', 'ru');

CREATE TABLE "BlogPost" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "BlogPost_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "BlogDraft" (
    "postId" TEXT NOT NULL,
    "locale" "BlogLocale" NOT NULL,
    "title" VARCHAR(150) NOT NULL DEFAULT '',
    "summary" VARCHAR(300) NOT NULL DEFAULT '',
    "body" JSONB NOT NULL DEFAULT '{"formatVersion":1,"document":{"type":"doc","content":[]}}',
    "coverKey" TEXT,
    "coverAlt" VARCHAR(300) NOT NULL DEFAULT '',
    "seoTitle" VARCHAR(70) NOT NULL DEFAULT '',
    "seoDescription" VARCHAR(170) NOT NULL DEFAULT '',
    "topics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlogDraft_pkey" PRIMARY KEY ("postId", "locale"),
    CONSTRAINT "BlogDraft_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "BlogPublication" (
    "postId" TEXT NOT NULL,
    "locale" "BlogLocale" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "body" JSONB NOT NULL,
    "readingTime" INTEGER NOT NULL,
    "coverKey" TEXT,
    "coverAlt" VARCHAR(300) NOT NULL,
    "seoTitle" VARCHAR(70) NOT NULL,
    "seoDescription" VARCHAR(170) NOT NULL,
    "topics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "sourceDraftVersion" INTEGER NOT NULL,
    "firstPublishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revisedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "BlogPublication_pkey" PRIMARY KEY ("postId", "locale"),
    CONSTRAINT "BlogPublication_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BlogPublication_readingTime_check" CHECK ("readingTime" > 0)
);

CREATE UNIQUE INDEX "BlogPost_slug_key" ON "BlogPost"("slug");
CREATE INDEX "BlogPost_authorId_createdAt_idx" ON "BlogPost"("authorId", "createdAt" DESC);
CREATE INDEX "BlogPost_archivedAt_publishedAt_idx" ON "BlogPost"("archivedAt", "publishedAt" DESC);
CREATE INDEX "BlogDraft_locale_updatedAt_idx" ON "BlogDraft"("locale", "updatedAt" DESC);
CREATE INDEX "BlogPublication_locale_withdrawnAt_firstPublishedAt_postId_idx" ON "BlogPublication"("locale", "withdrawnAt", "firstPublishedAt" DESC, "postId" DESC);
