"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Flex, Text } from "@radix-ui/themes";
import { cn } from "cn";

import { useBlogLanguages } from "@/app/[lang]/(home)/_components/blog/language-context";
import { type Locale, locales } from "@/app/[lang]/locales";

const labels: Record<Locale, string> = { en: "EN", ru: "RU" };

export default function LanguageSwitcher({ lang, unavailableLabel }: { lang: Locale; unavailableLabel: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const blogLanguages = useBlogLanguages();
  const isArchive = /^\/(en|ru)\/blog\/?$/.test(pathname);
  const queryParams = new URLSearchParams(searchParams);
  if (isArchive) queryParams.delete("page");
  const query = queryParams.toString();
  const isRegisteredArticle = blogLanguages?.pathname === pathname;

  return (
    <Flex align="center" gap="2" className="text-[14px] text-(--color-grey)">
      {locales.map((locale, index) => {
        const segments = pathname.split("/");
        segments[1] = locale;
        const href = `${segments.join("/") || "/"}${query ? `?${query}` : ""}`;
        const isActive = locale === lang;
        const unavailable = isRegisteredArticle && !blogLanguages.locales.includes(locale);

        return (
          <Flex key={locale} align="center" gap="2">
            {unavailable ? (
              <Text as="span" aria-disabled="true" title={unavailableLabel} className="cursor-not-allowed opacity-45">
                {labels[locale]}
              </Text>
            ) : (
              <Link href={href} aria-current={isActive ? "true" : undefined} className={cn("hover:text-(--navbar-accent)", { "text-(--navbar-accent-strong)": isActive })}>
                {labels[locale]}
              </Link>
            )}
            {index < locales.length - 1 && <Text as="div">/</Text>}
          </Flex>
        );
      })}
    </Flex>
  );
}
