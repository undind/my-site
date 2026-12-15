import Link from "next/link";

import { Button, Flex, Text } from "@radix-ui/themes";

import { type BlogFilters, getAdminBlogHref } from "@/lib/validations/admin/blog-filters";

export function BlogPagination({ filters, pagination }: { filters: BlogFilters; pagination: { page: number; total: number; totalPages: number; limit: number } }) {
  const { page, total, totalPages, limit } = pagination;
  const first = total ? (page - 1) * limit + 1 : 0;
  const last = Math.min(page * limit, total);
  return (
    <Flex align="center" justify="between" mt="4" gap="3" wrap="wrap">
      <Text size="2" color="gray">
        {total ? `Showing ${first}–${last} of ${total}` : "No articles found"}
      </Text>
      {totalPages > 1 && (
        <Flex gap="2">
          <Button asChild={page > 1} variant="surface" disabled={page <= 1}>
            {page > 1 ? <Link href={getAdminBlogHref(filters, page - 1)}>Previous</Link> : "Previous"}
          </Button>
          <Text size="2" align="center">
            Page {page} of {totalPages}
          </Text>
          <Button asChild={page < totalPages} variant="surface" disabled={page >= totalPages}>
            {page < totalPages ? <Link href={getAdminBlogHref(filters, page + 1)}>Next</Link> : "Next"}
          </Button>
        </Flex>
      )}
    </Flex>
  );
}
