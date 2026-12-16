"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Box, Button, CheckboxGroup, Flex, Popover, Select, Text, TextField } from "@radix-ui/themes";

import { type ProjectTagOption, ProjectTagsSelect } from "@/app/admin/_components/projects/project-tags-select";
import { getProjectsHref } from "@/app/admin/(home)/projects/_utils/search-params";
import { ProjectStatus } from "@/generated/prisma/enums";
import { type ProjectFilters } from "@/lib/validations/admin/project/filters";

const PAGE_SIZES = [10, 20, 50, 100] as const;

const statuses = Object.values(ProjectStatus);

type Props = {
  filters: ProjectFilters;
  tags: ProjectTagOption[];
};

export function ProjectsFilters({ filters, tags }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.search);
  const [status, setStatus] = useState(filters.status);
  const [selectedTags, setSelectedTags] = useState(() =>
    filters.tags.flatMap((slug) => {
      const tag = tags.find((item) => item.slug === slug);
      return tag ? [tag.id] : [];
    }),
  );
  const [limit, setLimit] = useState(String(filters.limit));

  const pageSizes = Array.from(new Set([...PAGE_SIZES, filters.limit])).sort((a, b) => a - b);
  const selectedIds = selectedTags.filter((id) => tags.some((tag) => tag.id === id));

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextFilters: ProjectFilters = {
      page: 1,
      limit: Number(limit),
      search: search.trim(),
      status,
      tags: selectedTags.flatMap((id) => {
        const tag = tags.find((item) => item.id === id);
        return tag ? [tag.slug] : [];
      }),
    };

    startTransition(() => {
      router.push(getProjectsHref(nextFilters), { scroll: false });
    });
  }

  function resetFilters() {
    setSearch("");
    setStatus([]);
    setSelectedTags([]);
    setLimit("10");

    startTransition(() => {
      router.push("/admin/projects", { scroll: false });
    });
  }

  return (
    <form onSubmit={applyFilters}>
      <Flex align="end" gap="3" wrap="wrap" mb="4">
        <Box minWidth="220px" flexGrow="1">
          <label htmlFor="projects-search">
            <Text size="2" weight="medium" as="div" mb="1">
              Search
            </Text>
          </label>
          <TextField.Root id="projects-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Project title" maxLength={100} disabled={isPending} />
        </Box>

        <Box minWidth="160px">
          <label htmlFor="projects-status">
            <Text size="2" weight="medium" as="div" mb="1">
              Status
            </Text>
          </label>
          <Popover.Root>
            <Popover.Trigger>
              <Button id="projects-status" type="button" variant="surface" disabled={isPending}>
                {status.length ? status.join(", ") : "All statuses"}
              </Button>
            </Popover.Trigger>
            <Popover.Content size="1" align="start">
              <CheckboxGroup.Root aria-label="Status" value={status} onValueChange={(values) => setStatus(statuses.filter((item) => values.includes(item)))}>
                {statuses.map((item) => (
                  <CheckboxGroup.Item key={item} value={item}>
                    {item}
                  </CheckboxGroup.Item>
                ))}
              </CheckboxGroup.Root>
            </Popover.Content>
          </Popover.Root>
        </Box>

        <Box minWidth="160px">
          <Text size="2" weight="medium" as="div" mb="1">
            Tags
          </Text>
          <ProjectTagsSelect tags={tags} value={selectedIds} onChange={setSelectedTags} disabled={isPending} />
        </Box>

        <Box minWidth="120px">
          <label htmlFor="projects-limit">
            <Text size="2" weight="medium" as="div" mb="1">
              Per page
            </Text>
          </label>
          <Select.Root value={limit} onValueChange={setLimit} disabled={isPending}>
            <Select.Trigger id="projects-limit" className="w-full" />
            <Select.Content>
              {pageSizes.map((size) => (
                <Select.Item key={size} value={String(size)}>
                  {size}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </Box>

        <Button type="submit" disabled={isPending} loading={isPending}>
          Apply
        </Button>
        <Button type="button" variant="surface" color="gray" disabled={isPending} onClick={resetFilters}>
          Reset
        </Button>
      </Flex>
    </form>
  );
}
