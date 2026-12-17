import "../blog/setup/pages";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { ProjectsFilters } from "@/app/admin/_components/projects/filters";
import { countProjectFilters, getProjectsHref, parseProjectFilters, projectStatusOptions } from "@/lib/validations/admin/project/filters";

import { element, render } from "../blog/helpers/rendering";

describe("Project filter URLs", () => {
  test("admin project filters reset invalid input, bound limits and keep URL state round-trippable", () => {
    assert.deepEqual(parseProjectFilters({}), { page: 1, limit: 10, search: "", status: [], tags: [] });
    assert.deepEqual(parseProjectFilters({ page: "3", limit: "50", search: "  site ", status: ["DRAFT", "bogus", "PUBLISHED"], tags: [" react ", "typescript"] }), {
      page: 3,
      limit: 50,
      search: "site",
      status: ["DRAFT", "PUBLISHED"],
      tags: ["react", "typescript"],
    });
    assert.deepEqual(parseProjectFilters({ status: "DRAFT", tags: "react" }), { page: 1, limit: 10, search: "", status: ["DRAFT"], tags: ["react"] }, "scalar parameters are accepted");
    for (const page of ["0", "-1", "1.5", "abc", ""]) assert.equal(parseProjectFilters({ page }).page, 1, page);
    assert.equal(parseProjectFilters({ limit: "101" }).limit, 10);
    assert.equal(parseProjectFilters({ limit: "100" }).limit, 100);
    assert.equal(parseProjectFilters({ search: "x".repeat(101) }).search, "");
    assert.deepEqual(projectStatusOptions, ["DRAFT", "PUBLISHED", "ARCHIVED"], "the popover lists every status in a stable order");

    const filters = parseProjectFilters({ search: "site", status: ["PUBLISHED", "DRAFT"], tags: ["react"], limit: "20", page: "3" });
    assert.equal(getProjectsHref(filters), "/admin/projects?search=site&status=PUBLISHED&status=DRAFT&tags=react&limit=20&page=3");
    const roundTripParams = new URL(getProjectsHref(filters), "http://x").searchParams;
    assert.deepEqual(parseProjectFilters({ ...Object.fromEntries(roundTripParams), status: roundTripParams.getAll("status"), tags: roundTripParams.getAll("tags") }), filters);
    assert.equal(getProjectsHref(parseProjectFilters({})), "/admin/projects");
    assert.equal(getProjectsHref(parseProjectFilters({ limit: "20" }), 1), "/admin/projects?limit=20");
    assert.equal(getProjectsHref(filters, 1), "/admin/projects?search=site&status=PUBLISHED&status=DRAFT&tags=react&limit=20");
    assert.equal(getProjectsHref({ ...filters, page: 5 }, 4), "/admin/projects?search=site&status=PUBLISHED&status=DRAFT&tags=react&limit=20&page=4");
  });

  test("the filter count covers statuses, tags and a custom page size but not the search box", () => {
    assert.equal(countProjectFilters(parseProjectFilters({})), 0);
    assert.equal(countProjectFilters(parseProjectFilters({ search: "site" })), 0);
    assert.equal(countProjectFilters(parseProjectFilters({ status: "PUBLISHED" })), 1);
    assert.equal(countProjectFilters(parseProjectFilters({ status: "PUBLISHED", tags: ["react", "ui"], limit: "20" })), 4);
  });
});

describe("Projects filter badge", () => {
  const tags = [{ id: "tag-1", name: "React", slug: "react" }];

  test("the badge counts the filters applied in the URL", () => {
    const applied = render(element(ProjectsFilters, { filters: parseProjectFilters({ status: "PUBLISHED", tags: ["react"] }), tags }));
    assert.match(applied, /aria-label="Filters, 2 active"/);
    assert.match(applied, /Filters \(2\)/);

    const none = render(element(ProjectsFilters, { filters: parseProjectFilters({}), tags }));
    assert.match(none, /aria-label="Filters"/);
    assert.doesNotMatch(none, /Filters \(/);
  });
});
