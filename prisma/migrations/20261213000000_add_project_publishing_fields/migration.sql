ALTER TABLE "Project"
ADD COLUMN "featuredPosition" INTEGER,
ADD COLUMN "coverAlt" VARCHAR(300),
ADD COLUMN "sourceLocale" VARCHAR(2);

UPDATE "Project"
SET "publishedAt" = "updatedAt"
WHERE "status" = 'PUBLISHED' AND "publishedAt" IS NULL;

ALTER TABLE "Project"
ADD CONSTRAINT "Project_featuredPosition_check"
CHECK ("featuredPosition" IS NULL OR "featuredPosition" BETWEEN 1 AND 3);

CREATE UNIQUE INDEX "Project_featuredPosition_key" ON "Project"("featuredPosition");
