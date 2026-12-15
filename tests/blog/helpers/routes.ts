export const routeParams = <Params extends Record<string, string>>(params: Params) => ({ params: Promise.resolve(params) });

export const archiveProps = (lang: string, searchParams: Record<string, string> = {}) => ({
  ...routeParams({ lang }),
  searchParams: Promise.resolve(searchParams),
});

export const articleProps = (lang: string, slug = "stable-slug") => ({
  ...routeParams({ lang, slug }),
  searchParams: Promise.resolve({}),
});

export const previewProps = (lang?: string) => ({
  ...routeParams({ id: "post-1" }),
  searchParams: Promise.resolve(lang ? { lang } : {}),
});
