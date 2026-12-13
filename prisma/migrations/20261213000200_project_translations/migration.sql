CREATE TABLE "ProjectTranslation" (
    "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "locale" VARCHAR(2) NOT NULL CHECK ("locale" IN ('ru', 'en')),
    "title" TEXT NOT NULL,
    "shortDescription" VARCHAR(300) NOT NULL,
    "description" TEXT NOT NULL,
    "coverAlt" VARCHAR(300) NOT NULL,
    "seoTitle" VARCHAR(70) NOT NULL,
    "seoDescription" VARCHAR(170) NOT NULL,
    PRIMARY KEY ("projectId", "locale")
);
