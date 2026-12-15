import Link from "next/link";

import { ExternalLinkIcon, EyeOpenIcon, Pencil1Icon } from "@radix-ui/react-icons";
import { Flex, IconButton, Table, Text } from "@radix-ui/themes";

import type { Prisma } from "@/generated/prisma/client";

export type AdminBlogListItem = Prisma.BlogPostGetPayload<{ include: { drafts: true; publications: true } }>;
const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "Europe/Moscow" });

export function BlogTable({ items }: { items: AdminBlogListItem[] }) {
  return (
    <Table.Root variant="surface">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeaderCell>Article</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>EN</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>RU</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Updated</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell width="1%" />
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {items.map((item) => {
          const title = item.drafts.find((draft) => draft.locale === "en")?.title || item.drafts.find((draft) => draft.locale === "ru")?.title || item.slug;
          const latest = item.drafts.length ? Math.max(...item.drafts.map((draft) => draft.updatedAt.getTime())) : item.createdAt.getTime();
          return (
            <Table.Row key={item.id}>
              <Table.RowHeaderCell>
                <Text as="div">{title}</Text>
                <Text as="div" size="1" color="gray">
                  {item.slug}
                  {item.archivedAt ? " · Archived" : ""}
                </Text>
              </Table.RowHeaderCell>
              {(["en", "ru"] as const).map((locale) => {
                const draft = item.drafts.find((entry) => entry.locale === locale);
                const publication = item.publications.find((entry) => entry.locale === locale);
                const live = publication && !publication.withdrawnAt && !item.archivedAt;
                const changed = draft && publication && draft.version > publication.sourceDraftVersion;
                return (
                  <Table.Cell key={locale}>
                    <Text color={live ? "green" : "gray"}>{live ? "Live" : publication ? "Withdrawn" : "Draft"}</Text>
                    {changed && (
                      <Text as="div" size="1" color="amber">
                        Unpublished changes
                      </Text>
                    )}
                  </Table.Cell>
                );
              })}
              <Table.Cell>{dateFormatter.format(latest)}</Table.Cell>
              <Table.Cell>
                <Flex gap="2">
                  {item.publications
                    .filter((publication) => !publication.withdrawnAt && !item.archivedAt)
                    .map((publication) => (
                      <IconButton asChild key={publication.locale} variant="soft" size="1" aria-label={`View ${publication.locale.toUpperCase()} ${title}`}>
                        <Link href={`/${publication.locale}/blog/${item.slug}`} target="_blank">
                          <ExternalLinkIcon />
                        </Link>
                      </IconButton>
                    ))}
                  <IconButton asChild variant="soft" size="1" aria-label={`Preview ${title}`}>
                    <Link href={`/admin/blog/preview/${item.id}`}>
                      <EyeOpenIcon />
                    </Link>
                  </IconButton>
                  <IconButton asChild variant="soft" size="1" aria-label={`Edit ${title}`}>
                    <Link href={`/admin/blog/edit/${item.id}`}>
                      <Pencil1Icon />
                    </Link>
                  </IconButton>
                </Flex>
              </Table.Cell>
            </Table.Row>
          );
        })}
        {!items.length && (
          <Table.Row>
            <Table.Cell colSpan={5} align="center">
              No articles found
            </Table.Cell>
          </Table.Row>
        )}
      </Table.Body>
    </Table.Root>
  );
}
