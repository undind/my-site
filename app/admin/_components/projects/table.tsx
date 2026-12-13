import Image from "next/image";
import Link from "next/link";

import { ExternalLinkIcon, EyeOpenIcon, Pencil1Icon } from "@radix-ui/react-icons";
import { Flex, IconButton, Table, Text } from "@radix-ui/themes";

import { DeleteProjectButton } from "@/app/admin/_components/projects/delete-project-button";
import { getRouteByKey } from "@/app/admin/constants/routes";
import { type Project } from "@/generated/prisma/client";
import { resolveProjectCover } from "@/lib/project-media/resolve";

type Props = {
  items: Project[];
};

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default function ProjectsTable({ items }: Props) {
  return (
    <Table.Root variant="surface">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeaderCell>Cover</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Title</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Featured</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Status</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Published</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Updated</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell width="1%" />
        </Table.Row>
      </Table.Header>

      <Table.Body>
        {items.map((item) => {
          const cover = resolveProjectCover(item.coverImage);
          return (
            <Table.Row key={item.id}>
              <Table.Cell width="112">
                {cover ? (
                  <Image src={cover.image} width={96} height={60} alt="" className="rounded-md border border-(--gray-6) object-contain" />
                ) : (
                  <Flex width="96px" height="60px" align="center" justify="center" className="rounded-md border border-dashed border-(--gray-6)">
                    <Text size="1" color="gray">
                      None
                    </Text>
                  </Flex>
                )}
              </Table.Cell>
              <Table.RowHeaderCell>{item.title}</Table.RowHeaderCell>
              <Table.Cell>{item.status === "PUBLISHED" && item.featuredPosition ? item.featuredPosition : "—"}</Table.Cell>
              <Table.Cell>{item.status}</Table.Cell>
              <Table.Cell>{item.publishedAt ? dateFormatter.format(item.publishedAt) : "—"}</Table.Cell>
              <Table.Cell>{dateFormatter.format(item.updatedAt)}</Table.Cell>
              <Table.Cell width="1%">
                <Flex align="center" gap="2">
                  {item.status === "PUBLISHED" && (
                    <IconButton asChild variant="soft" size="1" aria-label={`View published ${item.title}`}>
                      <Link href={`/${item.sourceLocale === "ru" ? "ru" : "en"}/projects/${item.slug}`} target="_blank">
                        <ExternalLinkIcon />
                      </Link>
                    </IconButton>
                  )}
                  <IconButton asChild variant="soft" size="1" aria-label={`Preview ${item.title}`}>
                    <Link href={`/admin/projects/preview/${item.id}`}>
                      <EyeOpenIcon />
                    </Link>
                  </IconButton>
                  <IconButton asChild variant="soft" size="1" aria-label={`Edit ${item.title}`}>
                    <Link href={getRouteByKey("projects.edit")!.href?.replace(/\[.*?\]/g, item.id)}>
                      <Pencil1Icon />
                    </Link>
                  </IconButton>
                  <DeleteProjectButton projectId={item.id} projectTitle={item.title} />
                </Flex>
              </Table.Cell>
            </Table.Row>
          );
        })}
        {!items.length && (
          <Table.Row>
            <Table.Cell colSpan={7} align="center">
              Empty result
            </Table.Cell>
          </Table.Row>
        )}
      </Table.Body>
    </Table.Root>
  );
}
