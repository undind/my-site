import "dotenv/config";

import { prisma } from "@/lib/prisma";

async function main() {
  const [projects, tags, sourceLocaleColumn] = await Promise.all([
    prisma.project.findMany({
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        publishedAt: true,
        coverImage: true,
        updatedAt: true,
        tags: { select: { name: true, slug: true } },
      },
      orderBy: { id: "asc" },
    }),
    prisma.tag.findMany({ select: { id: true, name: true, slug: true }, orderBy: { id: "asc" } }),
    prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'Project'
          AND column_name = 'sourceLocale'
      ) AS "exists"
    `,
  ]);

  const sourceLocaleAvailable = sourceLocaleColumn[0]?.exists ?? false;
  const sourceLocales = sourceLocaleAvailable ? await prisma.$queryRaw<{ id: string; sourceLocale: string | null }[]>`SELECT "id", "sourceLocale" FROM "Project"` : [];
  const sourceLocaleById = new Map(sourceLocales.map((project) => [project.id, project.sourceLocale]));
  const projectReport = projects.map((project) => ({ ...project, sourceLocale: sourceLocaleById.get(project.id) ?? null }));

  const legacySlugs = projects.filter((project) => ["1", "2", "3"].includes(project.slug)).map((project) => project.slug);
  const canonicalSlugs = projects.filter((project) => ["perfect-panel", "pampadu", "mission-crm"].includes(project.slug)).map((project) => project.slug);
  const tagGroups = new Map<string, string[]>();
  for (const tag of tags) {
    const keys = [`name:${tag.name.trim().toLowerCase()}`, `slug:${tag.slug.toLowerCase()}`];
    for (const key of keys) tagGroups.set(key, [...(tagGroups.get(key) ?? []), tag.id]);
  }

  console.log(
    JSON.stringify(
      {
        count: projects.length,
        projects: projectReport,
        sourceLocaleAvailable,
        nullPublicationDates: projects.filter((project) => project.status === "PUBLISHED" && !project.publishedAt).map((project) => project.id),
        legacySlugs,
        canonicalSlugs,
        tagConflicts: [...tagGroups.entries()].filter(([, ids]) => new Set(ids).size > 1),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error("Project inventory failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
