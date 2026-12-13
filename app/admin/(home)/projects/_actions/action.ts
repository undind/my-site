"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { locales } from "@/app/[lang]/locales";
import { requireAuth } from "@/lib/auth-server";
import { AppError } from "@/lib/db/errors";
import { cleanDescription } from "@/lib/project-content";
import { createProject, deleteProject, getProject, updateProject } from "@/lib/queries/projects";
import { createProjectSchema, getUpdateProjectSchema } from "@/lib/validations/admin/project/create";

export type ProjectActionResult = {
  success: boolean;
  message?: string;
  errors?: Record<string, string[]>;
};

function getProjectFormValues(formData: FormData) {
  const position = formData.get("featuredPosition");

  const content = Object.fromEntries(
    locales.map((locale) => {
      const read = (key: string) => formData.get("content." + locale + "." + key);
      const html = read("description");
      return [
        locale,
        {
          title: read("title"),
          shortDescription: read("shortDescription"),
          coverAlt: read("coverAlt"),
          seoTitle: read("seoTitle"),
          seoDescription: read("seoDescription"),
          description: typeof html === "string" ? cleanDescription(html) : html,
        },
      ];
    }),
  );
  return {
    content,
    slug: formData.get("slug"),
    ...(formData.has("coverImage") && { coverImage: formData.get("coverImage") }),
    demoUrl: formData.get("demoUrl") ?? "",
    repositoryUrl: formData.get("repositoryUrl") ?? "",
    tags: formData.getAll("tags"),
    status: formData.get("status"),
    featuredPosition: typeof position === "string" && position ? Number(position) : null,
    sourceLocale: formData.get("sourceLocale"),
    updatedAt: formData.get("updatedAt"),
  };
}

function revalidateProjectPaths(...slugs: (string | undefined)[]) {
  revalidatePath("/admin/projects");
  revalidatePath("/admin/dashboard");
  revalidatePath("/sitemap.xml");

  for (const lang of locales) {
    revalidatePath(`/${lang}`);
    revalidatePath(`/${lang}/projects`);
    for (const slug of new Set(slugs.filter(Boolean))) {
      revalidatePath(`/${lang}/projects/${slug}`);
    }
  }
}

function getActionError(error: AppError, fallback: string): ProjectActionResult {
  if (error.code === "CONFLICT") {
    if (error.field === "slug") {
      return { success: false, errors: { slug: ["A project with this slug already exists."] } };
    }
    if (error.field === "featuredPosition") {
      return { success: false, errors: { featuredPosition: ["Another project already occupies this featured position."] } };
    }
  }

  if (error.code === "INVALID_REFERENCE") {
    return {
      success: false,
      errors: error.field ? { [error.field]: [error.message] } : undefined,
      message: error.field ? undefined : error.message,
    };
  }

  if (error.code === "NOT_FOUND") return { success: false, message: "Project not found." };
  if (error.code === "STALE_EDIT") return { success: false, message: error.message };
  return { success: false, message: fallback };
}

export async function createProjectAction(_prevState: ProjectActionResult, formData: FormData): Promise<ProjectActionResult> {
  await requireAuth();

  const parsed = createProjectSchema.safeParse(getProjectFormValues(formData));
  if (!parsed.success) {
    return {
      success: false,
      message: "Check that the form has been filled out.",
      errors: Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), [issue.message]])),
    };
  }

  let project;
  try {
    project = await createProject(parsed.data);
  } catch (error) {
    if (error instanceof AppError) return getActionError(error, "Failed to create project. Please try again later.");
    console.error("createProjectAction error:", error);
    return { success: false, message: "Failed to create project. Please try again later." };
  }

  revalidateProjectPaths(project.slug);
  revalidatePath(`/admin/projects/edit/${project.id}`);
  redirect("/admin/projects");
}

export async function updateProjectAction(id: string, formData: FormData): Promise<ProjectActionResult> {
  await requireAuth();

  if (typeof id !== "string" || !id || id.length > 100) {
    return { success: false, message: "Invalid project identifier." };
  }

  let project;
  let previousSlug: string | undefined;
  try {
    const previousProject = await getProject(id);
    if (!previousProject) throw new AppError("NOT_FOUND", "Project not found.");
    previousSlug = previousProject.slug;

    const parsed = getUpdateProjectSchema(previousProject.slug).safeParse(getProjectFormValues(formData));
    if (!parsed.success) {
      return {
        success: false,
        message: "Check that the form has been filled out.",
        errors: Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), [issue.message]])),
      };
    }

    project = await updateProject(id, parsed.data);
  } catch (error) {
    if (error instanceof AppError) return getActionError(error, "Failed to save the project. Please try again later.");
    console.error("updateProjectAction failed:", error);
    return { success: false, message: "Failed to save the project. Please try again later." };
  }

  revalidateProjectPaths(previousSlug, project.slug);
  revalidatePath(`/admin/projects/edit/${id}`);
  redirect("/admin/projects");
}

export async function deleteProjectAction(id: string): Promise<ProjectActionResult> {
  await requireAuth();

  if (typeof id !== "string" || !id || id.length > 100) {
    return { success: false, message: "Invalid project ID." };
  }

  let project;
  try {
    project = await deleteProject(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") {
      return { success: false, message: "Project not found." };
    }
    console.error("deleteProjectAction failed:", error);
    return { success: false, message: "Failed to delete the project. Please try again later." };
  }

  revalidateProjectPaths(project.slug);
  revalidatePath(`/admin/projects/edit/${id}`);
  return { success: true };
}
