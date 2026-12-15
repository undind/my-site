import { type BlogDocument } from "@/lib/blog-content";

import { completeEdition, emptyDraftBody } from "./documents";
import { AUTHOR_ID } from "./state";

export type EditionFields = {
  title: string;
  summary: string;
  body: BlogDocument;
  coverKey: string | null;
  coverAlt: string;
  seoTitle: string;
  seoDescription: string;
  topics: string[];
};

export type DraftRow = EditionFields & {
  postId: string;
  locale: "en" | "ru";
  version: number;
  savedAt: Date;
  updatedAt: Date;
};

export type PublicationRow = EditionFields & {
  postId: string;
  locale: "en" | "ru";
  readingTime: number;
  sourceDraftVersion: number;
  firstPublishedAt: Date;
  revisedAt: Date | null;
  withdrawnAt: Date | null;
};

const BASE_TIME = new Date("2026-03-05T10:00:00Z");

export const draftRow = (overrides: Partial<DraftRow> = {}): DraftRow => ({
  postId: "post-1",
  locale: "en",
  title: "",
  summary: "",
  body: emptyDraftBody(),
  coverKey: null,
  coverAlt: "",
  seoTitle: "",
  seoDescription: "",
  topics: [],
  version: 1,
  savedAt: BASE_TIME,
  updatedAt: BASE_TIME,
  ...overrides,
});

export const completeDraft = (overrides: Partial<DraftRow> = {}): DraftRow => {
  const edition = completeEdition();
  return draftRow({
    title: edition.title,
    summary: edition.summary,
    body: edition.body,
    topics: ["react"],
    ...overrides,
  });
};

export const publicationRow = (overrides: Partial<PublicationRow> = {}): PublicationRow => {
  const edition = completeEdition();
  return {
    postId: "post-1",
    locale: "en",
    title: edition.title,
    summary: edition.summary,
    body: edition.body,
    coverKey: null,
    coverAlt: "",
    seoTitle: "",
    seoDescription: "",
    topics: ["react"],
    readingTime: 1,
    sourceDraftVersion: 1,
    firstPublishedAt: BASE_TIME,
    revisedAt: null,
    withdrawnAt: null,
    ...overrides,
  };
};

export const postRow = (overrides: Record<string, unknown> = {}) => ({
  id: "post-1",
  slug: "stable-slug",
  authorId: AUTHOR_ID,
  publishedAt: null,
  archivedAt: null,
  createdAt: BASE_TIME,
  drafts: [completeDraft(), completeDraft({ locale: "ru", title: "Русский заголовок" })],
  publications: [] as PublicationRow[],
  ...overrides,
});
