import type { Locale } from "@/app/[lang]/locales";
import { hasBlogBodyContent } from "@/lib/blog-edition";
import { type BlogEditionInput, emptyBlogEdition, type SaveBlogInput } from "@/lib/validations/admin/blog";

export type BlogEditionField = keyof BlogEditionInput;

export type BlogRecoveryDirty = {
  slug: boolean;
  editions: Record<Locale, BlogEditionField[]>;
};

const editionLocales = ["en", "ru"] as const;
const editionFields: readonly BlogEditionField[] = ["title", "summary", "body", "coverKey", "coverAlt", "seoTitle", "seoDescription", "topics"];

/** True only when a React Hook Form `dirtyFields` subtree contains a `true` leaf. */
export function hasDirtyValue(value: unknown): boolean {
  if (value === true) return true;
  if (!value || typeof value !== "object") return false;
  return Object.values(value).some(hasDirtyValue);
}

/** Extracts a plain, immutable summary of which blog fields were locally modified. */
export function extractDirtyBlogFields(dirtyFields: unknown): BlogRecoveryDirty {
  const record = (dirtyFields && typeof dirtyFields === "object" ? dirtyFields : {}) as {
    slug?: unknown;
    editions?: Partial<Record<Locale, Record<string, unknown>>>;
  };
  return {
    slug: hasDirtyValue(record.slug),
    editions: {
      en: editionFields.filter((field) => hasDirtyValue(record.editions?.en?.[field])),
      ru: editionFields.filter((field) => hasDirtyValue(record.editions?.ru?.[field])),
    },
  };
}

/** Structural equality that ignores object key order, so rich-text documents compare by content. */
function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => sameValue(item, right[index]));
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const leftKeys = Object.keys(leftRecord);
    return leftKeys.length === Object.keys(rightRecord).length && leftKeys.every((key) => Object.prototype.hasOwnProperty.call(rightRecord, key) && sameValue(leftRecord[key], rightRecord[key]));
  }
  return false;
}

/**
 * True when one edition field differs from its saved value. Blank bodies compare equal so deleting
 * the last paragraph does not count as an edit.
 */
function fieldDiffers(field: BlogEditionField, value: unknown, saved: unknown): boolean {
  if (field === "body" && !hasBlogBodyContent(value) && !hasBlogBodyContent(saved)) return false;
  return !sameValue(value, saved);
}

/**
 * Lists every field that differs between the current editor values and the last saved baseline.
 * Rich-text documents and topic lists count as complete values, cleared fields stay modified and
 * fields reverted to their saved content are excluded.
 */
export function diffBlogFields(values: SaveBlogInput, baseline: SaveBlogInput): BlogRecoveryDirty {
  const changed = (locale: Locale, field: BlogEditionField) => fieldDiffers(field, values.editions[locale][field], baseline.editions[locale][field]);
  return {
    slug: values.slug !== baseline.slug,
    editions: {
      en: editionFields.filter((field) => changed("en", field)),
      ru: editionFields.filter((field) => changed("ru", field)),
    },
  };
}

/** True when `diffBlogFields` found anything worth offering as a recovery copy. */
export function hasBlogRecoveryDirty(dirty: BlogRecoveryDirty): boolean {
  return dirty.slug || dirty.editions.en.length > 0 || dirty.editions.ru.length > 0;
}

export type BlogPublicationSnapshot = {
  locale: string;
  sourceDraftVersion: number;
  withdrawnAt: Date | null;
};

export type BlogEditorState = {
  values: SaveBlogInput;
  versions: Record<Locale, number>;
  slugLocked: boolean;
  archived: boolean;
  publications: BlogPublicationSnapshot[];
};

type BlogEditorPost = {
  slug: string;
  publishedAt: Date | null;
  archivedAt: Date | null;
  drafts: {
    locale: Locale;
    title: string;
    summary: string;
    body: unknown;
    coverKey: string | null;
    coverAlt: string;
    seoTitle: string;
    seoDescription: string;
    topics: string[];
    version: number;
  }[];
  publications: { locale: string; sourceDraftVersion: number; withdrawnAt: Date | null }[];
};

/**
 * The editor state both the server page and the recovery refresh action build from a stored article,
 * so a restored recovery copy always merges onto the same fresh baseline the page renders.
 */
export function blogEditorState(post: BlogEditorPost): BlogEditorState {
  const drafts = new Map(post.drafts.map((draft) => [draft.locale, draft]));
  const editions = Object.fromEntries(
    editionLocales.map((locale) => {
      const draft = drafts.get(locale);
      return [
        locale,
        draft
          ? {
              title: draft.title,
              summary: draft.summary,
              body: draft.body as unknown as BlogEditionInput["body"],
              coverKey: draft.coverKey ?? "",
              coverAlt: draft.coverAlt,
              seoTitle: draft.seoTitle,
              seoDescription: draft.seoDescription,
              topics: draft.topics as BlogEditionInput["topics"],
            }
          : emptyBlogEdition(),
      ];
    }),
  ) as SaveBlogInput["editions"];
  return {
    values: { slug: post.slug, editions },
    versions: Object.fromEntries(editionLocales.map((locale) => [locale, drafts.get(locale)?.version ?? 1])) as Record<Locale, number>,
    slugLocked: post.publishedAt !== null,
    archived: post.archivedAt !== null,
    publications: post.publications.map(({ locale, sourceDraftVersion, withdrawnAt }) => ({ locale, sourceDraftVersion, withdrawnAt })),
  };
}

/** True when an error is a Next.js redirect sentinel (`NEXT_REDIRECT;...`). */
export function isNextRedirect(error: unknown): boolean {
  return !!error && typeof error === "object" && "digest" in error && typeof error.digest === "string" && error.digest.startsWith("NEXT_REDIRECT;");
}

/**
 * True only when a Next.js server-action redirect error points to the newly created article's
 * edit route. Auth redirects (`/admin`) and ordinary validation or network errors return false.
 */
export function isCreatedArticleRedirect(error: unknown): boolean {
  if (!isNextRedirect(error)) return false;
  const parts = (error as { digest: string }).digest.split(";");
  const destination = parts.slice(2, -2).join(";");
  return /^\/admin\/blog\/edit\/[^/?#]+/.test(destination);
}

type RecoveryBaseline = {
  values: SaveBlogInput;
  versions: Record<Locale, number>;
  expectedSlug: string;
  slugLocked?: boolean;
};

type RecoverySnapshot = {
  values: SaveBlogInput;
  dirty?: BlogRecoveryDirty;
  versions?: Record<Locale, number>;
  expectedSlug?: string;
};

/**
 * Merges only locally modified fields from a recovery snapshot onto the latest server baseline.
 * Untouched translations keep both their server text and server version, preventing false conflicts
 * when another tab saved a different language while the author was away. When the fresh baseline is
 * already published the slug is locked, so the published slug and expected slug stay unchanged and
 * the skipped local rename is reported.
 */
export function mergeBlogRecovery(baseline: RecoveryBaseline, snapshot: RecoverySnapshot): RecoveryBaseline & { slugDirty: boolean; slugRenameSkipped: boolean } {
  const dirty = snapshot.dirty;
  if (!dirty) {
    const actionable = !!snapshot.values.slug && snapshot.values.slug !== baseline.values.slug;
    if (baseline.slugLocked) {
      return {
        values: { ...snapshot.values, slug: baseline.values.slug },
        versions: snapshot.versions ?? baseline.versions,
        expectedSlug: baseline.values.slug,
        slugDirty: false,
        slugRenameSkipped: actionable,
      };
    }
    return {
      values: snapshot.values,
      versions: snapshot.versions ?? baseline.versions,
      expectedSlug: snapshot.expectedSlug ?? baseline.expectedSlug,
      slugDirty: actionable,
      slugRenameSkipped: false,
    };
  }

  const editions = { ...baseline.values.editions };
  const versions = { ...baseline.versions };

  for (const locale of editionLocales) {
    const fields = dirty.editions[locale];
    if (!fields.length) continue;
    const hasRecoveredChange = fields.some((field) => fieldDiffers(field, snapshot.values.editions[locale][field], baseline.values.editions[locale][field]));
    if (!hasRecoveredChange) {
      // The recovered edition already matches the fresh server content (for example two tabs typed
      // the same text), so there is no local change to protect: keep the newer server version.
      continue;
    }
    const merged: Record<string, unknown> = { ...baseline.values.editions[locale] };
    for (const field of fields) {
      merged[field] = snapshot.values.editions[locale][field];
    }
    editions[locale] = merged as BlogEditionInput;
    if (snapshot.versions?.[locale] !== undefined) versions[locale] = snapshot.versions[locale];
  }

  const renameSkipped = dirty.slug && !!baseline.slugLocked;
  const slug = dirty.slug && !baseline.slugLocked ? snapshot.values.slug : baseline.values.slug;
  const slugDirty = !renameSkipped && slug !== baseline.values.slug;
  return {
    values: { slug, editions },
    versions,
    expectedSlug: slugDirty ? (snapshot.expectedSlug ?? baseline.expectedSlug) : baseline.values.slug,
    slugDirty,
    slugRenameSkipped: renameSkipped,
  };
}
