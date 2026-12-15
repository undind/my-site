"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Box, Button, CheckboxGroup, Flex, Popover, Select, Text, TextField } from "@radix-ui/themes";

import { type BlogFilters, getAdminBlogHref } from "@/lib/validations/admin/blog-filters";

const statuses = ["draft", "published", "archived", "changes", "withdrawn"] as const;
const languages = ["en", "ru"] as const;

export function BlogFiltersForm({ filters }: { filters: BlogFilters }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search);
  const [status, setStatus] = useState(filters.status);
  const [language, setLanguage] = useState(filters.language);
  const [limit, setLimit] = useState(String(filters.limit));
  const [isPending, startTransition] = useTransition();

  function apply(event: FormEvent) {
    event.preventDefault();
    startTransition(() => router.push(getAdminBlogHref({ search, status, language, limit: Number(limit), page: 1 }), { scroll: false }));
  }

  return (
    <form onSubmit={apply}>
      <Flex align="end" gap="3" wrap="wrap" mb="4">
        <Box minWidth="220px" flexGrow="1">
          <label htmlFor="blog-search">
            <Text size="2" weight="medium" as="div" mb="1">
              Search
            </Text>
          </label>
          <TextField.Root id="blog-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Article title" maxLength={100} />
        </Box>
        <Popover.Root>
          <Popover.Trigger>
            <Button type="button" variant="surface">
              {status.length ? status.join(", ") : "All statuses"}
            </Button>
          </Popover.Trigger>
          <Popover.Content size="1">
            <CheckboxGroup.Root aria-label="Status" value={status} onValueChange={(values) => setStatus(statuses.filter((item) => values.includes(item)))}>
              {statuses.map((item) => (
                <CheckboxGroup.Item key={item} value={item}>
                  {item}
                </CheckboxGroup.Item>
              ))}
            </CheckboxGroup.Root>
          </Popover.Content>
        </Popover.Root>
        <Popover.Root>
          <Popover.Trigger>
            <Button type="button" variant="surface">
              {language.length ? language.join(", ").toUpperCase() : "All languages"}
            </Button>
          </Popover.Trigger>
          <Popover.Content size="1">
            <CheckboxGroup.Root aria-label="Language" value={language} onValueChange={(values) => setLanguage(languages.filter((item) => values.includes(item)))}>
              {languages.map((item) => (
                <CheckboxGroup.Item key={item} value={item}>
                  {item.toUpperCase()}
                </CheckboxGroup.Item>
              ))}
            </CheckboxGroup.Root>
          </Popover.Content>
        </Popover.Root>
        <Box>
          <label htmlFor="blog-limit">
            <Text size="2" weight="medium" as="div" mb="1">
              Per page
            </Text>
          </label>
          <Select.Root value={limit} onValueChange={setLimit}>
            <Select.Trigger id="blog-limit" />
            <Select.Content>
              {[10, 20, 50, 100].map((size) => (
                <Select.Item key={size} value={String(size)}>
                  {size}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </Box>
        <Button type="submit" loading={isPending}>
          Apply
        </Button>
        <Button type="button" variant="surface" color="gray" onClick={() => router.push("/admin/blog")}>
          Reset
        </Button>
      </Flex>
    </form>
  );
}
