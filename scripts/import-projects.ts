import "dotenv/config";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { generateSlug } from "@/lib/utils/slug";

const portfolio = [
  {
    legacySlug: "1",
    slug: "perfect-panel",
    title: "Perfect Panel: SaaS Platform",
    shortDescription:
      "Full-scale SaaS product suite including administration panels and a website-building platform. Developing complex interfaces with React and Vue, integrating REST APIs and WebSocket-based real-time chat systems.",
    description:
      "Perfect Panel is a full-scale SaaS product suite that brings administration tools and a website-building platform into one coherent workspace. The product combines complex editing workflows with responsive, data-rich interfaces.\n\nI developed interfaces in React and Vue, integrated REST APIs, and implemented WebSocket-based real-time chat. The work focused on reusable components, predictable state management, and clear editing interactions across the platform.",
    coverImage: "bundled/perfect-panel",
    coverAlt: "Labeled site-builder mockup with an editing panel, live website preview, and reusable content sections.",
    tags: ["React", "Vue 2 & 3", "WebSocket", "Playwright"],
    featuredPosition: 1,
  },
  {
    legacySlug: "2",
    slug: "pampadu",
    title: "Pampadu: Insurance Back Office",
    shortDescription:
      "Internal back-office platform for managing insurance business processes. Built Vue 3 interfaces for tariffs, agents and clients, analytical dashboards with Chart.js, and optimized rendering for large datasets.",
    description:
      "Pampadu is an internal back-office platform for managing insurance products, agents, clients, and reporting workflows. Its dashboard brings key business metrics and tariff analysis into a single operational view.\n\nI built Vue 3 interfaces with Vuetify and Pinia, developed analytical views with Chart.js, and optimized rendering for large datasets. Reusable filters and data-dense components helped keep complex workflows consistent and efficient.",
    coverImage: "bundled/pampadu",
    coverAlt: "Labeled insurance-dashboard mockup with policy metrics, a tariff performance chart, and filters.",
    tags: ["Vue 3", "Vuetify", "Pinia", "Chart.js"],
    featuredPosition: 2,
  },
  {
    legacySlug: "3",
    slug: "mission-crm",
    title: "Mission-CRM: Customer Platform",
    shortDescription:
      "CRM platform for centralizing customer information and business processes. Developed management workflows, complex data tables with filtering and search, and reusable UI components with Ant Design.",
    description:
      "Mission-CRM centralizes customer records and day-to-day business processes in a single management platform. Customer lists, segment filters, search, and detail panels support common administrative workflows without losing context.\n\nI developed Vue 2 interfaces with Ant Design and Pinia, built complex data tables, and created reusable UI components backed by REST API integrations. The implementation emphasizes clear state, efficient filtering, and consistent management patterns.",
    coverImage: "bundled/mission-crm",
    coverAlt: "Labeled CRM mockup with a filterable customer list, statuses, and a customer detail panel.",
    tags: ["Vue 2", "Ant Design", "Pinia", "REST API"],
    featuredPosition: 3,
  },
] as const;

type ImportEvent = Record<string, unknown>;

async function importPortfolio(tx: Prisma.TransactionClient, apply: boolean, publish: boolean) {
  const created: { id: string; slug: string }[] = [];
  const events: ImportEvent[] = [];

  for (const entry of portfolio) {
    const matches = await tx.project.findMany({ where: { slug: { in: [entry.slug, entry.legacySlug] } } });

    if (matches.length > 1) {
      throw new Error(`Both legacy and canonical slugs exist for ${entry.slug}; resolve this collision before importing.`);
    }

    if (matches.length === 1) {
      const existing = matches[0];
      const discrepancies = [
        existing.title !== entry.title ? "title" : null,
        existing.shortDescription !== entry.shortDescription ? "shortDescription" : null,
        existing.description !== entry.description ? "description" : null,
        existing.coverImage !== entry.coverImage ? "coverImage" : null,
        existing.slug !== entry.slug ? "slug" : null,
      ].filter(Boolean);
      events.push({ action: "skipped", id: existing.id, slug: existing.slug, discrepancies });
      continue;
    }

    if (!apply) {
      events.push({ action: "would-create", slug: entry.slug, legacySlug: entry.legacySlug });
      continue;
    }

    const tagIds: string[] = [];
    for (const name of entry.tags) {
      const slug = generateSlug(name);
      if (!slug) throw new Error(`Could not generate a slug for tag "${name}".`);

      const existingTag = await tx.tag.findUnique({ where: { slug }, select: { id: true } });
      if (existingTag) {
        tagIds.push(existingTag.id);
        continue;
      }

      const tagWithSameName = await tx.tag.findUnique({ where: { name }, select: { slug: true } });
      if (tagWithSameName) {
        throw new Error(`Tag "${name}" already exists with slug "${tagWithSameName.slug}" instead of "${slug}".`);
      }

      const tag = await tx.tag.create({ data: { name, slug }, select: { id: true } });
      tagIds.push(tag.id);
    }

    const project = await tx.project.create({
      data: {
        title: entry.title,
        slug: entry.slug,
        shortDescription: entry.shortDescription,
        description: entry.description,
        coverImage: entry.coverImage,
        coverAlt: entry.coverAlt,
        sourceLocale: "en",
        status: publish ? "PUBLISHED" : "DRAFT",
        featuredPosition: publish ? entry.featuredPosition : null,
        publishedAt: publish ? new Date() : null,
        tags: { connect: tagIds.map((id) => ({ id })) },
      },
      select: { id: true, slug: true },
    });
    created.push(project);
    events.push({ action: "created", ...project });
  }

  return { created, events };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const publish = process.argv.includes("--publish");
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", newRecordStatus: publish ? "PUBLISHED" : "DRAFT" }));

  const result = apply ? await prisma.$transaction((tx) => importPortfolio(tx, true, publish)) : await importPortfolio(prisma, false, publish);

  for (const event of result.events) console.log(JSON.stringify(event));
  console.log(JSON.stringify({ createdCount: result.created.length, created: result.created }));
}

main()
  .catch((error) => {
    console.error("Project import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
