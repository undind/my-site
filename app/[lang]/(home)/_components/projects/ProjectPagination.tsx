import Link from "next/link";

import { Button, Flex, Text } from "@radix-ui/themes";

type Props = {
  lang: string;
  page: number;
  totalPages: number;
  previousLabel: string;
  nextLabel: string;
  pageLabel: string;
};

function getHref(lang: string, page: number) {
  return page > 1 ? `/${lang}/projects?page=${page}` : `/${lang}/projects`;
}

export function ProjectPagination({ lang, page, totalPages, previousLabel, nextLabel, pageLabel }: Props) {
  if (totalPages <= 1) return null;

  return (
    <Flex align="center" justify="center" gap="4" mt="8">
      {page > 1 ? (
        <Button asChild variant="surface">
          <Link href={getHref(lang, page - 1)} rel="prev">
            {previousLabel}
          </Link>
        </Button>
      ) : (
        <Button variant="surface" disabled>
          {previousLabel}
        </Button>
      )}
      <Text className="font-(family-name:--font-geist-mono) text-[14px] text-(--color-secondary)">{pageLabel.replace("{page}", String(page)).replace("{total}", String(totalPages))}</Text>
      {page < totalPages ? (
        <Button asChild variant="surface">
          <Link href={getHref(lang, page + 1)} rel="next">
            {nextLabel}
          </Link>
        </Button>
      ) : (
        <Button variant="surface" disabled>
          {nextLabel}
        </Button>
      )}
    </Flex>
  );
}
