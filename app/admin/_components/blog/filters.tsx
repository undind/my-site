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

export function BlogFiltersForm({ filters }: { filters: BlogFilters }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search);
  const [status, setStatus] = useState(filters.status);
  const [language, setLanguage] = useState(filters.language);
  const [limit, setLimit] = useState(String(filters.limit));
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const active = activeCount({ status, language, limit: Number(limit) });

  function apply(event?: FormEvent) {
    event?.preventDefault();
    setOpen(false);
    startTransition(() => router.push(getAdminBlogHref({ search, status, language, limit: Number(limit), page: 1 }), { scroll: false }));
  }

  function reset() {
    setSearch("");
    setStatus([]);
    setLanguage([]);
    setLimit("10");
    setOpen(false);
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
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger>
            <Button type="button" variant="surface" aria-label={`Filters${active ? `, ${active} active` : ""}`}>
              {active ? `Filters (${active})` : "Filters"}
            </Button>
          </Popover.Trigger>
          <Popover.Content size="2" className="max-w-[min(22rem,calc(100vw-2rem))]">
            <Flex direction="column" gap="3">
              <Box>
                <Text size="2" weight="medium" as="div" mb="1">
                  Status
                </Text>
                <CheckboxGroup.Root aria-label="Status" value={status} onValueChange={(values) => setStatus(statuses.filter((item) => values.includes(item)))}>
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
                <CheckboxGroup.Root aria-label="Language" value={language} onValueChange={(values) => setLanguage(languages.filter((item) => values.includes(item)))}>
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
                <Select.Root value={limit} onValueChange={setLimit}>
                  <Select.Trigger id="blog-limit" />
                  <Select.Content>
                    {pageSizes.map((size) => (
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
                <Button type="button" variant="surface" color="gray" onClick={reset} disabled={!active && !search}>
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
