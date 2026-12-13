import Link from "next/link";

import { Button, Container, Heading, Text } from "@radix-ui/themes";

import { ProjectList } from "@/app/[lang]/(home)/_components/projects/ProjectList";
import { ProjectState } from "@/app/[lang]/(home)/_components/projects/ProjectState";
import { getRouteByKey } from "@/app/[lang]/(home)/constants/routes";
import { getDictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/app/[lang]/locales";
import type { PublicProjectCard } from "@/lib/queries/public-projects";
import { getFeaturedProjects } from "@/lib/queries/public-projects";

export default async function Projects({ lang }: { lang: Locale }) {
  const dict = await getDictionary(lang);
  let projects: PublicProjectCard[] | null = null;

  try {
    projects = await getFeaturedProjects();
  } catch {
    projects = null;
  }

  if (projects?.length === 0) return null;

  return (
    <Container size="4" px="4">
      <section className="py-20 md:py-30">
        <Text className="font-(family-name:--font-geist-mono) text-[14px] text-(--color-gold)" mb="4" as="div">
          {"//"} {dict.projects.eyebrow}
        </Text>
        <Heading as="h2" size="8" mb="5">
          {dict.projects.heading}
        </Heading>

        {projects ? (
          <>
            <ProjectList projects={projects} lang={lang} headingAs="h3" missingCoverLabel={dict.projects.missing_cover} />
            <Button size="4" className="bg-(--color-gold)" variant="solid" mt="5" asChild>
              <Link href={{ pathname: `/${lang}${getRouteByKey("projects")?.href}` }}>
                <span className="font-(family-name:--font-geist-mono) text-[15px] font-bold text-background">{dict.projects.button}</span>
              </Link>
            </Button>
          </>
        ) : (
          <ProjectState title={dict.projects.unavailable} description={dict.projects.unavailable_description} retryHref={`/${lang}`} retryLabel={dict.projects.retry} />
        )}
      </section>
    </Container>
  );
}
