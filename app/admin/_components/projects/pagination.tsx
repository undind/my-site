import Link from "next/link";

import { Button, Flex, Text } from "@radix-ui/themes";

import { getProjectsHref } from "@/app/admin/(home)/projects/_utils/search-params";
import { type ProjectPagination } from "@/lib/queries/types";
import { type ProjectFilters } from "@/lib/validations/admin/project/filters";

type Props = {
  filters: ProjectFilters;
  pagination: ProjectPagination;
};

function getVisiblePages(currentPage: number, totalPages: number) {
  const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);

  return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index);
}

export function ProjectsPagination({ filters, pagination }: Props) {
  const { page, limit, total, totalPages, hasNextPage, hasPreviousPage } = pagination;
  const firstItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const lastItem = Math.min(page * limit, total);
  const visiblePages = getVisiblePages(page, totalPages);

  return (
    <Flex align="center" justify="between" direction={{ initial: "column", sm: "row" }} gap="3" mt="4">
      <Text size="2" color="gray">
        {total === 0 ? "No projects found" : `Showing ${firstItem}–${lastItem} of ${total}`}
      </Text>

      {totalPages > 1 && (
        <Flex align="center" gap="2" wrap="wrap">
          {hasPreviousPage ? (
            <Button asChild variant="surface" color="gray">
              <Link href={getProjectsHref(filters, page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="surface" color="gray" disabled>
              Previous
            </Button>
          )}

          {visiblePages.map((visiblePage) => {
            const isCurrent = visiblePage === page;

            return (
              <Button key={visiblePage} asChild variant={isCurrent ? "solid" : "surface"} color={isCurrent ? undefined : "gray"}>
                <Link href={getProjectsHref(filters, visiblePage)} aria-current={isCurrent ? "page" : undefined}>
                  {visiblePage}
                </Link>
              </Button>
            );
          })}

          {hasNextPage ? (
            <Button asChild variant="surface" color="gray">
              <Link href={getProjectsHref(filters, page + 1)}>Next</Link>
            </Button>
          ) : (
            <Button variant="surface" color="gray" disabled>
              Next
            </Button>
          )}
        </Flex>
      )}
    </Flex>
  );
}
