import Link from "next/link";

import { Button, Flex, Text } from "@radix-ui/themes";

import { getBlogArchiveHref } from "@/lib/validations/public/blog";

export function BlogPagination({
  lang,
  page,
  totalPages,
  topic,
  previousLabel,
  nextLabel,
  pageLabel,
}: {
  lang: string;
  page: number;
  totalPages: number;
  topic?: string;
  previousLabel: string;
  nextLabel: string;
  pageLabel: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <Flex align="center" justify="center" gap="4" mt="8" wrap="wrap">
      {page > 1 ? (
        <Button asChild variant="surface">
          <Link href={getBlogArchiveHref(lang, page - 1, topic)} rel="prev">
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
          <Link href={getBlogArchiveHref(lang, page + 1, topic)} rel="next">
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
