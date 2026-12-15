import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { getAbsoluteUrl, getSiteOrigin } from "@/lib/site-url";

describe("Site origins", () => {
  test("site origin validation normalizes origins and rejects unsafe or malformed SITE_URL values", () => {
    const previous = process.env.SITE_URL;
    const env: NodeJS.ProcessEnv & Record<string, string | undefined> = process.env;
    const mode = env["NODE_ENV"];
    try {
      delete process.env.SITE_URL;
      Object.assign(env, { NODE_ENV: "production" });
      assert.throws(getSiteOrigin, /SITE_URL must be configured/);
      Object.assign(env, { NODE_ENV: "development" });
      assert.equal(getSiteOrigin(), "http://localhost:3000");
      assert.equal(getAbsoluteUrl("/en/blog"), "http://localhost:3000/en/blog");

      process.env.SITE_URL = "https://example.com/some/path/";
      assert.equal(getSiteOrigin(), "https://example.com");
      assert.equal(getAbsoluteUrl("/ru/blog/slug"), "https://example.com/ru/blog/slug");

      for (const value of ["ftp://example.com", "https://user:pass@example.com", "https://example.com/?q=1", "https://example.com/#hash"]) {
        process.env.SITE_URL = value;
        assert.throws(() => getSiteOrigin(), /SITE_URL must be an HTTP\(S\) origin/, value);
      }

      process.env.SITE_URL = "not a url";
      assert.throws(() => getSiteOrigin(), /SITE_URL must be a valid absolute HTTP\(S\) URL/);
    } finally {
      if (mode === undefined) Reflect.deleteProperty(env, "NODE_ENV");
      else Object.assign(env, { NODE_ENV: mode });
      if (previous === undefined) delete process.env.SITE_URL;
      else process.env.SITE_URL = previous;
    }
  });
});
