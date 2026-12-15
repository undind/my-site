import { z } from "zod";

import { type BlogDocument, blogTopics, cloneEmptyBlogDocument, hasBlogContent, isBlogAssetKey, validateBlogDocument } from "@/lib/blog-content";
import { hasXmlForbiddenCharacters } from "@/lib/utils/xml";

const documentSchema = z
  .custom<BlogDocument>(() => true)
  .superRefine((value, context) => {
    for (const message of validateBlogDocument(value)) {
      context.addIssue({ code: "custom", message });
    }
  });

export const blogEditionSchema = z
  .object({
    title: z.string().trim().max(150, "The title must be 150 characters or fewer."),
    summary: z.string().trim().max(300, "The summary must be 300 characters or fewer."),
    body: documentSchema,
    coverKey: z
      .string()
      .trim()
      .max(150)
      .refine((value) => !value || isBlogAssetKey(value), "Select a registered blog cover."),
    coverAlt: z.string().trim().max(300, "Cover alt text must be 300 characters or fewer."),
    seoTitle: z.string().trim().max(70, "The SEO title must be 70 characters or fewer."),
    seoDescription: z.string().trim().max(170, "The SEO description must be 170 characters or fewer."),
    topics: z.array(z.enum(blogTopics)).max(6, "Select no more than six topics."),
  })
  .superRefine((edition, context) => {
    if (edition.coverKey && !edition.coverAlt) {
      context.addIssue({ code: "custom", path: ["coverAlt"], message: "Add localized alt text for the selected cover." });
    }
  });

export const publishBlogEditionSchema = blogEditionSchema.superRefine((edition, context) => {
  if (edition.title.length < 3) context.addIssue({ code: "custom", path: ["title"], message: "Add a meaningful title of at least three characters." });
  if (edition.summary.length < 20) context.addIssue({ code: "custom", path: ["summary"], message: "Add a summary of at least 20 characters." });
  if (hasXmlForbiddenCharacters(edition.title)) context.addIssue({ code: "custom", path: ["title"], message: "Remove unsupported control characters from the title." });
  if (hasXmlForbiddenCharacters(edition.summary)) context.addIssue({ code: "custom", path: ["summary"], message: "Remove unsupported control characters from the summary." });
  if (!validateBlogDocument(edition.body).length && !hasBlogContent(edition.body)) {
    context.addIssue({ code: "custom", path: ["body"], message: "Add at least 20 characters of article text before publishing." });
  }
});

export const saveBlogSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, "Add a slug.")
    .max(100, "The slug must be 100 characters or fewer.")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase Latin letters, numbers, and single hyphens."),
  editions: z.strictObject({ en: blogEditionSchema, ru: blogEditionSchema }),
});

export const blogIdSchema = z.string().min(1).max(100);
export const blogVersionSchema = z.coerce.number().int().min(1);
export const blogVersionsSchema = z.object({ en: blogVersionSchema, ru: blogVersionSchema });
export const blogLocaleSchema = z.enum(["en", "ru"]);

export type BlogEditionInput = z.infer<typeof blogEditionSchema>;
export type SaveBlogInput = z.infer<typeof saveBlogSchema>;

export function emptyBlogEdition(): BlogEditionInput {
  return {
    title: "",
    summary: "",
    body: cloneEmptyBlogDocument(),
    coverKey: "",
    coverAlt: "",
    seoTitle: "",
    seoDescription: "",
    topics: [],
  };
}
