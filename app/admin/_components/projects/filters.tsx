"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Box, Button, CheckboxGroup, Flex, Popover, Select, Text, TextField } from "@radix-ui/themes";

import { type ProjectTagOption } from "@/app/admin/_components/projects/project-tags-select";
import { countProjectFilters, getProjectsHref, type ProjectFilters, projectStatusOptions } from "@/lib/validations/admin/project/filters";

const pageSizes = [10, 20, 50, 100] as const;

type Props = {
  filters: ProjectFilters;
  tags: ProjectTagOption[];
};

/** The choices the popover edits until Apply commits them to the URL. */
function appliedChoices(filters: ProjectFilters) {
  return { status: filters.status, tags: filters.tags, limit: String(filters.limit) };
}

export function ProjectsFilters({ filters, tags }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(() => appliedChoices(filters));
  const [isPending, startTransition] = useTransition();
  // The badge counts the filters applied in the URL, never the choices still waiting in the popover.
  const active = countProjectFilters(filters);
  // A custom page size from the URL stays selectable while it is the applied one.
  const sizes = Array.from(new Set<number>([...pageSizes, filters.limit])).sort((left, right) => left - right);

  function openChange(next: boolean) {
    // Opening starts from the applied filters and closing without Apply discards pending choices.
    setPending(appliedChoices(filters));
    setOpen(next);
  }

  function apply(event?: FormEvent) {
    event?.preventDefault();
    setOpen(false);
    setPending(appliedChoices(filters));
    startTransition(() => router.push(getProjectsHref({ page: 1, limit: Number(pending.limit), search, status: pending.status, tags: pending.tags }), { scroll: false }));
  }

  function reset() {
    setSearch("");
    setOpen(false);
    setPending(appliedChoices({ ...filters, status: [], tags: [], limit: 10 }));
    startTransition(() => router.push("/admin/projects", { scroll: false }));
  }

  return (
    <form onSubmit={apply}>
      <Flex align="end" gap="2" wrap="wrap" mb="4">
        <Box flexGrow="1" minWidth="160px">
          <label htmlFor="projects-search">
            <Text size="2" weight="medium" as="div" mb="1">
              Search
            </Text>
          </label>
          <TextField.Root id="projects-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Project title" maxLength={100} />
        </Box>
        <Button type="submit" loading={isPending}>
          Apply
        </Button>
        {/* Applying or clearing resyncs the pending choices in the same commit as the close, so the
            content's exit animation is disabled to keep that list from flashing while it fades out. */}
        <Popover.Root open={open} onOpenChange={openChange}>
          <Popover.Trigger>
            <Button type="button" variant="surface" aria-label={`Filters${active ? `, ${active} active` : ""}`}>
              {active ? `Filters (${active})` : "Filters"}
            </Button>
          </Popover.Trigger>
          <Popover.Content size="2" className="max-w-[min(22rem,calc(100vw-2rem))] data-[state=closed]:animate-none!">
            <Flex direction="column" gap="3">
              <Box>
                <Text size="2" weight="medium" as="div" mb="1">
                  Status
                </Text>
                <CheckboxGroup.Root
                  aria-label="Status"
                  value={pending.status}
                  onValueChange={(values) => setPending((current) => ({ ...current, status: projectStatusOptions.filter((item) => values.includes(item)) }))}
                >
                  {projectStatusOptions.map((item) => (
                    <CheckboxGroup.Item key={item} value={item}>
                      {item}
                    </CheckboxGroup.Item>
                  ))}
                </CheckboxGroup.Root>
              </Box>
              <Box>
                <Text size="2" weight="medium" as="div" mb="1">
                  Tags
                </Text>
                {tags.length ? (
                  <CheckboxGroup.Root
                    aria-label="Tags"
                    className="max-h-40 overflow-y-auto pr-1"
                    value={pending.tags}
                    onValueChange={(values) => setPending((current) => ({ ...current, tags: tags.filter((tag) => values.includes(tag.slug)).map((tag) => tag.slug) }))}
                  >
                    {tags.map((tag) => (
                      <CheckboxGroup.Item key={tag.id} value={tag.slug}>
                        {tag.name}
                      </CheckboxGroup.Item>
                    ))}
                  </CheckboxGroup.Root>
                ) : (
                  <Text size="1" color="gray" as="p">
                    No tags yet
                  </Text>
                )}
              </Box>
              <Box>
                <label htmlFor="projects-limit">
                  <Text size="2" weight="medium" as="div" mb="1">
                    Per page
                  </Text>
                </label>
                <Select.Root value={pending.limit} onValueChange={(value) => setPending((current) => ({ ...current, limit: value }))}>
                  <Select.Trigger id="projects-limit" />
                  <Select.Content>
                    {sizes.map((size) => (
                      <Select.Item key={size} value={String(size)}>
                        {size}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </Box>
              <Flex gap="2" mt="2" wrap="wrap">
                <Button type="button" onClick={() => apply()}>
                  Apply
                </Button>
                <Button type="button" variant="surface" color="gray" onClick={reset} disabled={!active && !search && !filters.search}>
                  Reset
                </Button>
              </Flex>
            </Flex>
          </Popover.Content>
        </Popover.Root>
      </Flex>
    </form>
  );
}
