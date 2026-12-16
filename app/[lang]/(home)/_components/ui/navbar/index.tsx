"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Box, Button, Container, Flex, Text } from "@radix-ui/themes";

import LanguageSwitcher from "@/app/[lang]/(home)/_components/ui/switchers/language";
import ThemeSwitcher from "@/app/[lang]/(home)/_components/ui/switchers/theme";
import { routes } from "@/app/[lang]/(home)/constants/routes";
import type { Locale } from "@/app/[lang]/locales";
import { type NavDict } from "@/app/[lang]/types";

import "@/app/[lang]/(home)/_components/ui/navbar/styles.css";

export default function NavBar({ lang, dict }: { lang: Locale; dict: NavDict }) {
  const currentPath = usePathname();

  const [openPath, setOpenPath] = useState<string | null>(null);
  const show = openPath === currentPath;
  const closeMenu = () => setOpenPath(null);

  return (
    <>
      <Box className="sticky inset-0 z-20">
        <Container size="4" px="4" className="border-b border-b-(--navbar-bb-color) bg-(--navbar-bg) backdrop-blur-xl">
          <div className="max-h-(--navbar-height) py-(--navbar-py)">
            <Flex align="center" justify="between" gap="3">
              <Link onNavigate={closeMenu} href={`/${lang}`} className="min-w-0">
                <Text as="div" weight="bold" className="truncate text-[18px]" title="const antonov_dev = { }">
                  <span className="hidden text-(--navbar-accent) sm:inline">const </span>
                  antonov_dev
                  <span className="hidden sm:inline">
                    {" = "}
                    <span className="text-(--navbar-accent-strong)">{"{ }"}</span>
                  </span>
                </Text>
              </Link>

              <Flex align="center" gap="6" display={{ initial: "none", md: "flex" }}>
                {routes?.map((route) => {
                  const href = `/${lang}${route.href}`;
                  return (
                    <Link
                      onNavigate={closeMenu}
                      href={href}
                      key={route.href}
                      className={`text-[14px] hover:text-(--navbar-accent) ${currentPath?.includes(href) ? "text-(--navbar-accent-strong)" : ""}`}
                    >
                      {"//"} {dict[route.key]}
                    </Link>
                  );
                })}
              </Flex>

              <Flex align="center" gap="5">
                <Flex display={{ initial: "none", md: "flex" }}>
                  <ThemeSwitcher dict={dict} />
                </Flex>

                <Suspense fallback={null}>
                  <LanguageSwitcher lang={lang} unavailableLabel={dict.translation_unavailable} />
                </Suspense>

                <Flex display={{ initial: "flex", md: "none" }}>
                  <Button color="gray" variant="outline" className="shrink-0 overflow-hidden" aria-label="Menu" aria-expanded={show} onClick={() => setOpenPath(show ? null : currentPath)}>
                    <div className={`hamburger ${show ? "show" : ""}`}>
                      <span />
                      <span />
                      <span />
                    </div>
                  </Button>
                </Flex>
              </Flex>
            </Flex>
          </div>
        </Container>
      </Box>

      <Box inert={!show} display={{ initial: "block", md: "none" }} className={`mobile-menu z-19 bg-(--navbar-bg) backdrop-blur-xl ${show ? "show" : ""}`}>
        <Container size="4" px="4">
          <Flex align="center" justify="center" direction="column" gap="6" mt="5">
            <ThemeSwitcher dict={dict} />

            <Flex align="start" justify="center" direction="column" gap="6">
              {routes?.map((route) => {
                const href = `/${lang}${route.href}`;
                return (
                  <Link onNavigate={closeMenu} href={href} key={route.href} className={`text-[14px] hover:text-(--navbar-accent) ${currentPath == href ? "text-(--navbar-accent-strong)" : ""}`}>
                    {"//"} {dict[route.key]}
                  </Link>
                );
              })}
            </Flex>
          </Flex>
        </Container>
      </Box>
    </>
  );
}
