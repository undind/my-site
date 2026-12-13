import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Container } from "@radix-ui/themes";

import { ProjectDetails } from "@/app/[lang]/(home)/_components/projects/ProjectDetails";
import { ProjectState } from "@/app/[lang]/(home)/_components/projects/ProjectState";
import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale } from "@/app/[lang]/locales";
import { resolveProjectCover } from "@/lib/project-media/resolve";
import { getPublishedProject, legacyProjectSlugs } from "@/lib/queries/public-projects";
import { getAbsoluteUrl } from "@/lib/site-url";

export async function generateMetadata({ params }: PageProps<"/[lang]/projects/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = await getDictionary(lang);
  let project: Awaited<ReturnType<typeof getPublishedProject>>;

  try {
    project = await getPublishedProject(slug, lang);
  } catch {
    return dict.meta.projects;
  }

  if (!project) notFound();
  if (legacyProjectSlugs[slug] && project.slug !== slug) redirect(`/${lang}/projects/${project.slug}`);

  const canonicalLocale = project.sourceLocale;
  const canonical = getAbsoluteUrl(`/${canonicalLocale}/projects/${project.slug}`);
  const cover = resolveProjectCover(project.coverImage);

  return {
    title: project.seoTitle || project.title,
    description: project.seoDescription || project.shortDescription,
    alternates: { canonical, languages: Object.fromEntries(project.languages.map((locale) => [locale, getAbsoluteUrl(`/${locale}/projects/${project!.slug}`)])) },
    openGraph: {
      type: "article",
      url: canonical,
      title: project.seoTitle || project.title,
      description: project.seoDescription || project.shortDescription,
      locale: canonicalLocale,
      images: cover ? [{ url: getAbsoluteUrl(cover.image.src), width: cover.image.width, height: cover.image.height, alt: project.coverAlt || project.title }] : undefined,
    },
    twitter: {
      card: cover ? "summary_large_image" : "summary",
      title: project.seoTitle || project.title,
      description: project.seoDescription || project.shortDescription,
      images: cover ? [getAbsoluteUrl(cover.image.src)] : undefined,
    },
  };
}

export default async function ProjectPage({ params }: PageProps<"/[lang]/projects/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = await getDictionary(lang);
  let project: Awaited<ReturnType<typeof getPublishedProject>>;

  try {
    project = await getPublishedProject(slug, lang);
  } catch {
    return (
      <Container size="4" px="4">
        <section className="py-32 md:py-42">
          <ProjectState title={dict.projects.unavailable} description={dict.projects.unavailable_description} retryHref={`/${lang}/projects/${slug}`} retryLabel={dict.projects.retry} />
        </section>
      </Container>
    );
  }

  if (!project) notFound();
  if (legacyProjectSlugs[slug] && project.slug !== slug) redirect(`/${lang}/projects/${project.slug}`);

  return (
    <ProjectDetails
      project={project}
      lang={lang}
      demoLabel={dict.projects.demo}
      repositoryLabel={dict.projects.repository}
      missingCoverLabel={dict.projects.missing_cover}
    />
  );
}
