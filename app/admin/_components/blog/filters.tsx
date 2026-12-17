"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Box, Button, CheckboxGroup, Flex, Popover, Select, Text, TextField } from "@radix-ui/themes";

import { type BlogFilters, getAdminBlogHref } from "@/lib/validations/admin/blog-filters";

const statuses = ["draft", "empty", "published", "archived", "changes", "withdrawn"] as const;
const languages = ["en", "ru"] as const;
const pageSizes = [10, 20, 50, 100] as const;

/** Everything that is not the search box, counted for the mobile "Filters" button. */
function activeCount(filters: Pick<BlogFilters, "status" | "language" | "limit">) {
  return filters.status.length + filters.language.length + (filters.limit === 10 ? 0 : 1);
}

/** The choices the popover edits until Apply commits them to the URL. */
function appliedChoices(filters: BlogFilters) {
  return { status: filters.status, language: filters.language, limit: String(filters.limit) };
}

export function BlogFiltersForm({ filters }: { filters: BlogFilters }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(() => appliedChoices(filters));
  const [isPending, startTransition] = useTransition();
  // The badge counts the filters applied in the URL, never the choices still waiting in the popover.
  const active = activeCount(filters);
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
    startTransition(() => router.push(getAdminBlogHref({ search, status: pending.status, language: pending.language, limit: Number(pending.limit), page: 1 }), { scroll: false }));
  }

  function reset() {
    setSearch("");
    setOpen(false);
    setPending(appliedChoices({ ...filters, status: [], language: [], limit: 10 }));
    startTransition(() => router.push("/admin/blog", { scroll: false }));
  }

  return (
    <form onSubmit={apply}>
      <Flex align="end" gap="2" wrap="wrap" mb="4">
        <Box flexGrow="1" minWidth="160px">
          <label htmlFor="blog-search">
            <Text size="2" weight="medium" as="div" mb="1">
              Search
            </Text>
          </label>
          <TextField.Root id="blog-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Article title" maxLength={100} />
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
                  onValueChange={(values) => setPending((current) => ({ ...current, status: statuses.filter((item) => values.includes(item)) }))}
                >
                  {statuses.map((item) => (
                    <CheckboxGroup.Item key={item} value={item}>
                      {item}
                    </CheckboxGroup.Item>
                  ))}
                </CheckboxGroup.Root>
              </Box>
              <Box>
                <Text size="2" weight="medium" as="div" mb="1">
                  Language
                </Text>
                <CheckboxGroup.Root
                  aria-label="Language"
                  value={pending.language}
                  onValueChange={(values) => setPending((current) => ({ ...current, language: languages.filter((item) => values.includes(item)) }))}
                >
                  {languages.map((item) => (
                    <CheckboxGroup.Item key={item} value={item}>
                      {item.toUpperCase()}
                    </CheckboxGroup.Item>
                  ))}
                </CheckboxGroup.Root>
              </Box>
              <Box>
                <label htmlFor="blog-limit">
                  <Text size="2" weight="medium" as="div" mb="1">
                    Per page
                  </Text>
                </label>
                <Select.Root value={pending.limit} onValueChange={(value) => setPending((current) => ({ ...current, limit: value }))}>
                  <Select.Trigger id="blog-limit" />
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
