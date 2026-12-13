import { Prisma } from "@/generated/prisma/client";
import { requireAuth } from "@/lib/auth-server";
import { AppError, handlePrismaError } from "@/lib/db/errors";
import { prisma } from "@/lib/prisma";
import { projectWrites } from "@/lib/project-content";
import { isRegisteredProjectCoverKey, projectCoverKeySchema } from "@/lib/project-media/validation";
import { type GetProjectsParams } from "@/lib/queries/types";
import { type CreateProjectInput, type UpdateProjectInput } from "@/lib/validations/admin/project/create";

function validateCoverKey(coverImage: string | undefined) {
  if (coverImage === undefined || coverImage === "") return;

  const parsed = projectCoverKeySchema.safeParse(coverImage);
  if (!parsed.success || !isRegisteredProjectCoverKey(coverImage)) {
    throw new AppError("INVALID_REFERENCE", "Select a registered project cover.", "coverImage");
  }
}

async function validateTags(tagIds: string[]) {
  if (!tagIds.length) return;

  const count = await prisma.tag.count({ where: { id: { in: tagIds } } });
  if (count !== new Set(tagIds).size) {
    throw new AppError("INVALID_REFERENCE", "One or more selected tags could not be found.", "tags");
  }
}

export async function getProjects({ page = 1, limit = 10, search, status, tags }: GetProjectsParams = {}) {
  await requireAuth();

  const where: Prisma.ProjectWhereInput = {
    ...(status && status.length > 0 && { status: { in: status } }),
    ...(search && { OR: [{ title: { contains: search, mode: "insensitive" } }, { translations: { some: { title: { contains: search, mode: "insensitive" } } } }] }),
    ...(tags && tags.length > 0 && { AND: tags.map((slug) => ({ tags: { some: { slug } } })) }),
  };

  try {
    const [items, total] = await Promise.all([
      prisma.project.findMany({
        where,
        include: { tags: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.project.count({ where }),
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
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function createProject(data: CreateProjectInput) {
  const { tags, content, ...shared } = data;
  const { primary, translations } = projectWrites(content, shared.sourceLocale);
  const projectData = { ...shared, ...primary, translations: { create: translations } };
  validateCoverKey(projectData.coverImage);
  await validateTags(tags);

  try {
    return await prisma.project.create({
      data: {
        ...projectData,
        coverImage: projectData.coverImage || null,
        coverAlt: projectData.coverAlt || null,
        demoUrl: projectData.demoUrl || null,
        repositoryUrl: projectData.repositoryUrl || null,
        seoTitle: projectData.seoTitle || null,
        seoDescription: projectData.seoDescription || null,
        featuredPosition: projectData.status === "PUBLISHED" ? projectData.featuredPosition : null,
        publishedAt: projectData.status === "PUBLISHED" ? new Date() : null,
        tags: { connect: tags.map((id) => ({ id })) },
      },
      include: { tags: true },
    });
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function updateProject(id: string, input: UpdateProjectInput) {
  const { tags, updatedAt, content, ...shared } = input;
  const { primary, translations } = projectWrites(content, shared.sourceLocale);
  const fields = { ...shared, ...primary };
  validateCoverKey(fields.coverImage);

  try {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.project.findUnique({ where: { id } });
      if (!current) throw new AppError("NOT_FOUND", "Project not found.");

      if (current.updatedAt.getTime() !== new Date(updatedAt).getTime()) {
        throw new AppError("STALE_EDIT", "This project was changed elsewhere. Reload it before saving your changes.");
      }

      if (tags.length) {
        const tagCount = await tx.tag.count({ where: { id: { in: tags } } });
        if (tagCount !== new Set(tags).size) {
          throw new AppError("INVALID_REFERENCE", "One or more selected tags could not be found.", "tags");
        }
      }

      return tx.project.update({
        where: { id, updatedAt: new Date(updatedAt) },
        data: {
          translations: { deleteMany: {}, create: translations },
          title: fields.title,
          slug: current.publishedAt ? current.slug : fields.slug,
          shortDescription: fields.shortDescription,
          description: fields.description,
          coverAlt: fields.coverAlt || null,
          ...(fields.coverImage !== undefined && { coverImage: fields.coverImage || null }),
          demoUrl: fields.demoUrl || null,
          repositoryUrl: fields.repositoryUrl || null,
          seoTitle: fields.seoTitle || null,
          seoDescription: fields.seoDescription || null,
          sourceLocale: fields.sourceLocale,
          status: fields.status,
          featuredPosition: fields.status === "PUBLISHED" ? fields.featuredPosition : null,
          publishedAt: fields.status === "PUBLISHED" ? (current.publishedAt ?? new Date()) : current.publishedAt,
          tags: { set: tags.map((tagId) => ({ id: tagId })) },
        },
        include: { tags: true },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      const project = await prisma.project.findUnique({ where: { id }, select: { updatedAt: true } });
      if (project && project.updatedAt.getTime() !== new Date(updatedAt).getTime()) {
        throw new AppError("STALE_EDIT", "This project was changed elsewhere. Reload it before saving your changes.");
      }
      if (project && tags.length) {
        throw new AppError("INVALID_REFERENCE", "One or more selected tags could not be found.", "tags");
      }
    }
    handlePrismaError(error);
  }
}

export async function deleteProject(id: string) {
  try {
    return await prisma.project.delete({ where: { id } });
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function getProjectCounts() {
  await requireAuth();

  try {
    const counts = await prisma.project.groupBy({ by: ["status"], _count: { _all: true } });
    const stats = {
      total: counts.reduce((sum, item) => sum + item._count._all, 0),
      draft: 0,
      published: 0,
      archived: 0,
    };

    for (const item of counts) {
      switch (item.status) {
        case "DRAFT":
          stats.draft = item._count._all;
          break;
        case "PUBLISHED":
          stats.published = item._count._all;
          break;
        case "ARCHIVED":
          stats.archived = item._count._all;
          break;
      }
    }

    return stats;
  } catch (error) {
    handlePrismaError(error);
  }
}

export async function getProject(id: string) {
  await requireAuth();

  try {
    return await prisma.project.findUnique({
      where: { id },
      include: { translations: true, tags: { select: { id: true, name: true, slug: true } } },
    });
  } catch (error) {
    handlePrismaError(error);
  }
}
