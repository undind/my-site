import Link from "next/link";

import { ExternalLinkIcon, EyeOpenIcon, Pencil1Icon } from "@radix-ui/react-icons";
import { Button, Flex, IconButton, Table, Text } from "@radix-ui/themes";

import type { Prisma } from "@/generated/prisma/client";
import { adminBlogLocalePreference, isBlankBlogEdition, pickBlogEdition } from "@/lib/blog-edition";

export type AdminBlogListItem = Prisma.BlogPostGetPayload<{ include: { drafts: true; publications: true } }>;
const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "Europe/Moscow" });
const editionLocales = ["en", "ru"] as const;

type EditionStatus = "live" | "withdrawn" | "draft" | "empty";
const statusLabels: Record<EditionStatus, string> = { live: "Live", withdrawn: "Withdrawn", draft: "Draft", empty: "Empty" };

function editionState(item: AdminBlogListItem, locale: (typeof editionLocales)[number]) {
  const draft = item.drafts.find((entry) => entry.locale === locale);
  const publication = item.publications.find((entry) => entry.locale === locale);
  const live = !!publication && !publication.withdrawnAt && !item.archivedAt;
  const status: EditionStatus = live ? "live" : publication ? "withdrawn" : draft && !isBlankBlogEdition(draft) ? "draft" : "empty";
  return { draft, publication, live, status, changed: !!draft && !!publication && draft.version > publication.sourceDraftVersion };
}

function articleView(item: AdminBlogListItem) {
  const primary = pickBlogEdition(item.drafts, adminBlogLocalePreference);
  const latest = item.drafts.length ? Math.max(...item.drafts.map((draft) => draft.updatedAt.getTime())) : item.createdAt.getTime();
  return {
    title: primary?.title || item.slug,
    previewHref: `/admin/blog/preview/${item.id}${primary ? `?lang=${primary.locale}` : ""}`,
    updated: dateFormatter.format(latest),
    live: item.publications.filter((publication) => !publication.withdrawnAt && !item.archivedAt),
  };
}

function EditionBadges({ item, locale }: { item: AdminBlogListItem; locale: (typeof editionLocales)[number] }) {
  const { live, status, changed } = editionState(item, locale);
  return (
    <>
      <Text color={live ? "green" : "gray"}>{statusLabels[status]}</Text>
      {changed && (
        <Text as="div" size="1" color="amber">
          Unpublished changes
        </Text>
      )}
    </>
  );
}

export function BlogTable({ items }: { items: AdminBlogListItem[] }) {
  if (!items.length) {
    return (
      <Text as="p" align="center" color="gray" className="py-6">
        No articles found
      </Text>
    );
  }

  return (
    <>
      <div className="hidden lg:block">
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
              const view = articleView(item);
              return (
                <Table.Row key={item.id}>
                  <Table.RowHeaderCell className="break-words">
                    <Text as="div">{view.title}</Text>
                    <Text as="div" size="1" color="gray" className="break-all">
                      {item.slug}
                      {item.archivedAt ? " · Archived" : ""}
                    </Text>
                  </Table.RowHeaderCell>
                  {editionLocales.map((locale) => (
                    <Table.Cell key={locale}>
                      <EditionBadges item={item} locale={locale} />
                    </Table.Cell>
                  ))}
                  <Table.Cell>{view.updated}</Table.Cell>
                  <Table.Cell>
                    <Flex gap="2">
                      {view.live.map((publication) => (
                        <IconButton asChild key={publication.locale} variant="soft" size="1" aria-label={`View ${publication.locale.toUpperCase()} ${view.title}`}>
                          <Link href={`/${publication.locale}/blog/${item.slug}`} target="_blank">
                            <ExternalLinkIcon />
                          </Link>
                        </IconButton>
                      ))}
                      <IconButton asChild variant="soft" size="1" aria-label={`Preview ${view.title}`}>
                        <Link href={view.previewHref}>
                          <EyeOpenIcon />
                        </Link>
                      </IconButton>
                      <IconButton asChild variant="soft" size="1" aria-label={`Edit ${view.title}`}>
                        <Link href={`/admin/blog/edit/${item.id}`}>
                          <Pencil1Icon />
                        </Link>
                      </IconButton>
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </div>

      <ul className="flex list-none flex-col gap-3 p-0 lg:hidden" aria-label="Articles">
        {items.map((item) => {
          const view = articleView(item);
          return (
            <li key={item.id} className="min-w-0 rounded-md border border-(--gray-6) p-3">
              <Text as="div" weight="medium" className="min-w-0 break-words">
                <Link href={`/admin/blog/edit/${item.id}`}>{view.title}</Link>
              </Text>
              <Flex align="center" gap="3" wrap="wrap" mt="2">
                {editionLocales.map((locale) => {
                  const { live, status, changed } = editionState(item, locale);
                  return (
                    <Text key={locale} size="1" color={live ? "green" : "gray"}>
                      {`${locale.toUpperCase()} ${statusLabels[status]}${changed ? " · Unpublished changes" : ""}`}
                    </Text>
                  );
                })}
                <Text size="1" color="gray">
                  {`${view.updated}${item.archivedAt ? " · Archived" : ""}`}
                </Text>
              </Flex>
              <Flex gap="2" wrap="wrap" mt="3">
                {view.live.map((publication) => (
                  <Button asChild key={publication.locale} size="1" variant="soft" aria-label={`View ${publication.locale.toUpperCase()} ${view.title}`}>
                    <Link href={`/${publication.locale}/blog/${item.slug}`} target="_blank">
                      {publication.locale.toUpperCase()}
                    </Link>
                  </Button>
                ))}
                <Button asChild size="1" variant="soft" aria-label={`Preview ${view.title}`}>
                  <Link href={view.previewHref}>Preview</Link>
                </Button>
                <Button asChild size="1" variant="surface" aria-label={`Edit ${view.title}`}>
                  <Link href={`/admin/blog/edit/${item.id}`}>Edit</Link>
                </Button>
              </Flex>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-(--gray-11)">Details</summary>
                <Text as="p" size="1" color="gray" className="mt-1 break-all">
                  {item.slug}
                </Text>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
