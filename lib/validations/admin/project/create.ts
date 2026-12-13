import { z } from "zod";

const optionalUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (!value) return true;

    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "Please enter a correct HTTP(S) URL");

const statusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
const featuredPositionSchema = z.number().int().min(1).max(3).nullable();

export const emptyContent = { title: "", shortDescription: "", description: "", coverAlt: "", seoTitle: "", seoDescription: "" };
export type ProjectContent = typeof emptyContent;
const contentSchema = z.object({
  title: z.string().trim().max(150),
  shortDescription: z.string().trim().max(300),
  description: z.string().trim().max(100000),
  coverAlt: z.string().trim().max(300),
  seoTitle: z.string().trim().max(70),
  seoDescription: z.string().trim().max(170),
});
export function hasDescription(html: string) {
  return Boolean(html.replace(/<[^>]*>|&nbsp;|&#160;|[\u200b-\u200d\ufeff]/gi, "").trim());
}
const projectSlugSchema = z
  .string()
  .trim()
  .min(1, "Enter slug")
  .max(150)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Incorrect slug");

const projectSchema = z
  .object({
    content: z.object({ en: contentSchema, ru: contentSchema }),
    slug: projectSlugSchema,
    coverImage: z.string().trim().max(500).optional(),
    demoUrl: optionalUrl,
    repositoryUrl: optionalUrl,
    tags: z.array(z.string().min(1).max(100)).max(20),
    status: statusSchema,
    featuredPosition: featuredPositionSchema,
    sourceLocale: z.enum(["en", "ru"]),
  })
  .superRefine(({ content, sourceLocale }, ctx) => {
    for (const locale of ["en", "ru"] as const) {
      const c = content[locale];
      if (locale !== sourceLocale && !Object.values(c).some(Boolean)) continue;
      for (const field of ["title", "shortDescription", "description"] as const) {
        if (field === "description" ? !hasDescription(c[field]) : !c[field]) ctx.addIssue({ code: "custom", path: ["content", locale, field], message: "Required for " + locale.toUpperCase() });
      }
    }
  });

const legacySlugs = new Set(["1", "2", "3"]);

function editableProjectSlugSchema(originalSlug?: string) {
  return projectSlugSchema.refine((value) => !legacySlugs.has(value) || value === originalSlug, "This legacy slug is reserved");
}

export const createProjectSchema = projectSchema.safeExtend({
  slug: editableProjectSlugSchema(),
});

export function getUpdateProjectFormSchema(originalSlug: string) {
  return projectSchema.safeExtend({ slug: editableProjectSlugSchema(originalSlug) });
}

const updateProjectSchema = projectSchema.safeExtend({
  updatedAt: z.string().datetime(),
});

export function getUpdateProjectSchema(originalSlug: string) {
  return updateProjectSchema.safeExtend({ slug: editableProjectSlugSchema(originalSlug) });
}

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
