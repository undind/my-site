import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button, Container, Flex, Heading } from "@radix-ui/themes";

import { BlogFiltersForm } from "@/app/admin/_components/blog/filters";
import { BlogPagination } from "@/app/admin/_components/blog/pagination";
import { BlogTable } from "@/app/admin/_components/blog/table";
import { getBlogPosts } from "@/lib/queries/blog";
import { getAdminBlogHref, parseBlogFilters } from "@/lib/validations/admin/blog-filters";

export const metadata: Metadata = { title: "Admin - Blog", description: "Manage blog drafts and publications" };

export default async function AdminBlogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseBlogFilters(await searchParams);
  const result = await getBlogPosts(filters);
  const lastPage = Math.max(result.pagination.totalPages, 1);
  if (filters.page > lastPage) redirect(getAdminBlogHref(filters, lastPage));

  return (
    <Container size="4" px="4">
      <Flex align="center" gap="3" mb="3">
        <Heading size="5">Blog</Heading>
        <Button asChild>
          <Link href="/admin/blog/create">Create article</Link>
        </Button>
      </Flex>
      <BlogFiltersForm key={getAdminBlogHref(filters)} filters={filters} />
      <BlogTable items={result.items} />
      <BlogPagination filters={filters} pagination={result.pagination} />
    </Container>
  );
}
