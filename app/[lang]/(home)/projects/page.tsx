import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";

import { Container, Flex, Heading } from "@radix-ui/themes";

import { ProjectList } from "@/app/[lang]/(home)/_components/projects/ProjectList";
import { ProjectPagination } from "@/app/[lang]/(home)/_components/projects/ProjectPagination";
import { ProjectState } from "@/app/[lang]/(home)/_components/projects/ProjectState";
import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale, locales } from "@/app/[lang]/locales";
import { listPublishedProjects } from "@/lib/queries/public-projects";
import { getAbsoluteUrl } from "@/lib/site-url";
import { parsePublicProjectPage } from "@/lib/validations/public/projects";

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/projects">): Promise<Metadata> {
  const [{ lang }, rawSearchParams] = await Promise.all([params, searchParams]);
  if (!hasLocale(lang)) notFound();

  const dict = await getDictionary(lang);
  const metadata: Metadata = {
    ...dict.meta.projects,
    alternates: {
      canonical: getAbsoluteUrl(`/${lang}/projects`),
      languages: Object.fromEntries(locales.map((locale) => [locale, getAbsoluteUrl(`/${locale}/projects`)])),
    },
  };
  const page = parsePublicProjectPage(rawSearchParams);
  let result: Awaited<ReturnType<typeof listPublishedProjects>>;

  try {
    result = await listPublishedProjects(page);
  } catch {
    return metadata;
  }

  if (result.pagination.total > 0 && page > result.pagination.totalPages) notFound();
  return metadata;
}

export default async function ProjectsPage({ params, searchParams }: PageProps<"/[lang]/projects">) {
  const [{ lang }, rawSearchParams] = await Promise.all([params, searchParams]);
  if (!hasLocale(lang)) notFound();

  const dict = await getDictionary(lang);
  const page = parsePublicProjectPage(rawSearchParams);
  let result: Awaited<ReturnType<typeof listPublishedProjects>> | null = null;

  try {
    result = await listPublishedProjects(page);
  } catch {
    result = null;
  }

  if (result && result.pagination.total > 0 && page > result.pagination.totalPages) notFound();

  return (
    <Flex direction="column">
      <Container size="4" px="4" className="overflow-hidden">
        <section className="relative py-32 md:py-42">
          <Heading as="h1" size="9" mb="5">
            {dict.projects.page_heading}
          </Heading>
          <Image src="/hero-bg.svg" alt="" width={600} height={192} className="slide-from-top absolute top-20 left-[60%] z-[-1]" />

          {result ? (
            result.items.length ? (
              <>
                <ProjectList projects={result.items} lang={lang} firstNumber={(page - 1) * result.pagination.limit + 1} missingCoverLabel={dict.projects.missing_cover} />
                <ProjectPagination
                  lang={lang}
                  page={page}
                  totalPages={result.pagination.totalPages}
                  previousLabel={dict.projects.previous}
                  nextLabel={dict.projects.next}
                  pageLabel={dict.projects.page}
                />
              </>
            ) : (
              <ProjectState title={dict.projects.empty} description={dict.projects.empty_description} />
            )
          ) : (
            <ProjectState
              title={dict.projects.unavailable}
              description={dict.projects.unavailable_description}
              retryHref={page > 1 ? `/${lang}/projects?page=${page}` : `/${lang}/projects`}
              retryLabel={dict.projects.retry}
            />
          )}
        </section>
      </Container>
    </Flex>
  );
}
