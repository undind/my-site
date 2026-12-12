import { type Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button, Container, Flex, Heading } from "@radix-ui/themes";

import { ProjectsFilters } from "@/app/admin/_components/projects/filters";
import { ProjectsPagination } from "@/app/admin/_components/projects/pagination";
import ProjectsTable from "@/app/admin/_components/projects/table";
import { ProjectTagsDialog } from "@/app/admin/(home)/projects/_dialogs/project-tags";
import { getProjectsHref } from "@/app/admin/(home)/projects/_utils/search-params";
import { getRouteByKey } from "@/app/admin/constants/routes";
import { getProjects } from "@/lib/queries/projects";
import { getTags } from "@/lib/queries/tag";
import { parseProjectFilters } from "@/lib/validations/admin/project/filters";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = {
  title: "Admin - Projects",
  description: "Admin - Projects",
};

export default async function Projects({ searchParams }: Props) {
  const filters = parseProjectFilters(await searchParams);
  const [result, tags] = await Promise.all([getProjects(filters), getTags()]);
  const lastPage = Math.max(result.pagination.totalPages, 1);

  const validTags = filters.tags.filter((slug) => tags.some((tag) => tag.slug === slug));
  if (validTags.length !== filters.tags.length) {
    redirect(getProjectsHref({ ...filters, tags: validTags }, 1));
  }

  if (filters.page > lastPage) {
    redirect(getProjectsHref(filters, lastPage));
  }

  return (
    <Container size="4" px="4">
      <Flex align="center" gap="3" mb="3">
        <Heading size="5">Projects</Heading>
        <Button asChild>
          <Link href={getRouteByKey("projects.create")!.href}>Create</Link>
        </Button>
        <ProjectTagsDialog tags={tags} />
      </Flex>

      <ProjectsFilters key={getProjectsHref(filters)} filters={filters} tags={tags} />
      <ProjectsTable items={result.items} />
      <ProjectsPagination filters={filters} pagination={result.pagination} />
    </Container>
  );
}
