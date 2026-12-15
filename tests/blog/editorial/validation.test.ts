import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { isValidBlogArchivePage } from "@/lib/blog-archive";
import { getAdminBlogHref, parseBlogFilters } from "@/lib/validations/admin/blog-filters";
import { parsePublicBlogParams } from "@/lib/validations/public/blog";

describe("Filter URLs", () => {
  test("admin filters reset invalid input, bound limits and keep URL state round-trippable", () => {
    assert.deepEqual(parseBlogFilters({}), { page: 1, limit: 10, search: "", status: [], language: [] });
    assert.deepEqual(parseBlogFilters({ page: "2", limit: "50", search: "  react  ", status: ["draft", "bogus", "archived"], language: ["ru", "de"] }), {
      page: 2,
      limit: 50,
      search: "react",
      status: ["draft", "archived"],
      language: ["ru"],
    });
    for (const page of ["0", "-1", "1.5", "abc", ""]) assert.equal(parseBlogFilters({ page }).page, 1, page);
    assert.equal(parseBlogFilters({ limit: "101" }).limit, 10);
    assert.equal(parseBlogFilters({ limit: "100" }).limit, 100);
    assert.equal(parseBlogFilters({ search: "x".repeat(101) }).search, "");

    const filters = parseBlogFilters({ search: "react", status: ["published", "changes"], language: ["en"], limit: "20", page: "3" });
    assert.equal(getAdminBlogHref(filters), "/admin/blog?search=react&status=published&status=changes&language=en&limit=20&page=3");
    const roundTripParams = new URL(getAdminBlogHref(filters), "http://x").searchParams;
    assert.deepEqual(parseBlogFilters({ ...Object.fromEntries(roundTripParams), status: roundTripParams.getAll("status"), language: roundTripParams.getAll("language") }), filters);
    assert.equal(getAdminBlogHref(parseBlogFilters({})), "/admin/blog");
    assert.equal(getAdminBlogHref(parseBlogFilters({ limit: "20" }), 1), "/admin/blog?limit=20");
    assert.equal(getAdminBlogHref(filters, 1), "/admin/blog?search=react&status=published&status=changes&language=en&limit=20");
    assert.equal(getAdminBlogHref({ ...filters, page: 5 }, 4), "/admin/blog?search=react&status=published&status=changes&language=en&limit=20&page=4");
  });
});

describe("Invalid parameters", () => {
  test("parser helpers accept scalar or array parameters and reset invalid values", () => {
    assert.deepEqual(parseBlogFilters({ page: "2", limit: "20", search: "  react  ", status: "draft", language: "ru" }), {
      page: 2,
      limit: 20,
      search: "react",
      status: ["draft"],
      language: ["ru"],
    });
    assert.deepEqual(parseBlogFilters({ search: "   ", status: "bogus", language: "de" }), { page: 1, limit: 10, search: "", status: [], language: [] });
    assert.deepEqual(parseBlogFilters({ status: ["draft", "draft"], language: ["en", "en"] }).status, ["draft", "draft"]);

    assert.deepEqual(parsePublicBlogParams({ topic: "React" }), { page: 1, topic: undefined });
    assert.deepEqual(parsePublicBlogParams({ page: "0002" }), { page: 2, topic: undefined });
    assert.deepEqual(parsePublicBlogParams({ page: "10001" }), { page: 1, topic: undefined });
    assert.equal(isValidBlogArchivePage(-1, 3), false);
    assert.equal(isValidBlogArchivePage(0, 3), false);
    assert.equal(isValidBlogArchivePage(1, 5), true);
    assert.equal(isValidBlogArchivePage(5, 5), true);
    assert.equal(isValidBlogArchivePage(6, 5), false);
  });
});
