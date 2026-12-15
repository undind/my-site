"use client";

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";

import type { Locale } from "@/app/[lang]/locales";

type BlogLanguages = { pathname: string; locales: Locale[] } | null;
const BlogLanguageContext = createContext<{ value: BlogLanguages; setValue: (value: BlogLanguages) => void } | null>(null);

export function BlogLanguageProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<BlogLanguages>(null);
  const context = useMemo(() => ({ value, setValue }), [value]);
  return <BlogLanguageContext.Provider value={context}>{children}</BlogLanguageContext.Provider>;
}

export function BlogLanguageRegistration({ pathname, locales }: { pathname: string; locales: Locale[] }) {
  const setValue = useContext(BlogLanguageContext)?.setValue;
  const languageKey = locales.join(",");
  useEffect(() => {
    setValue?.({ pathname, locales: languageKey.split(",") as Locale[] });
    return () => setValue?.(null);
  }, [setValue, pathname, languageKey]);
  return null;
}

export function useBlogLanguages() {
  return useContext(BlogLanguageContext)?.value ?? null;
}
