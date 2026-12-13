import { type Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button, Container, Flex, Heading } from "@radix-ui/themes";

import Form from "@/app/admin/_components/projects/form";
import { editorContent } from "@/lib/project-content";
import { getProjectCoverOptions } from "@/lib/project-media/catalog";
import { getProject } from "@/lib/queries/projects";
import { getTags } from "@/lib/queries/tag";
import type { CreateProjectInput } from "@/lib/validations/admin/project/create";

type Props = {
  params: Promise<{ id: string }>;
};

export const metadata: Metadata = {
  title: "Admin - Projects edit",
  description: "Admin - Projects edit",
};

export default async function Projects({ params }: Props) {
  const { id } = await params;
  const [project, tags] = await Promise.all([getProject(id), getTags()]);

  if (!project || !id) {
    notFound();
  }

  const initialValues: CreateProjectInput & { updatedAt: string } = {
    content: { en: editorContent(project, "en"), ru: editorContent(project, "ru") },
    slug: project.slug,
    coverImage: project.coverImage ?? "",
    demoUrl: project.demoUrl ?? "",
    repositoryUrl: project.repositoryUrl ?? "",
    status: project.status ?? "DRAFT",
    featuredPosition: project.featuredPosition,
    sourceLocale: project.sourceLocale === "ru" ? "ru" : "en",
    updatedAt: project.updatedAt.toISOString(),
    tags: project.tags.map((tag) => tag.id),
  };

  return (
    <Container size="4" px="4" py="4">
      <Flex align="center" gap="3" mb="3">
        <Heading size="5">Edit project «{project.title}»</Heading>
        <Button asChild variant="surface">
          <Link href={`/admin/projects/preview/${project.id}`}>Preview</Link>
        </Button>
      </Flex>

      <Form mode="edit" projectId={project.id} initialValues={initialValues} tags={tags} coverOptions={getProjectCoverOptions()} slugLocked={project.publishedAt !== null} />
    </Container>
  );
}
