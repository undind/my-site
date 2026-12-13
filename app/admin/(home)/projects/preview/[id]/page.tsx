import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProjectDetails } from "@/app/[lang]/(home)/_components/projects/ProjectDetails";
import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale } from "@/app/[lang]/locales";
import { requireAuth } from "@/lib/auth-server";
import { localizedDetail, projectLanguages } from "@/lib/project-content";
import { getProject } from "@/lib/queries/projects";

export const metadata: Metadata = {
  title: "Admin - Project preview",
  robots: { index: false, follow: false },
};

export default async function ProjectPreviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string }> }) {
  await requireAuth();
  const { id } = await params;
  const project = await getProject(id);
  if (!project) notFound();

  const requested = (await searchParams).lang;
  const lang = requested && hasLocale(requested) ? requested : projectLanguages(project)[0];
  const labels = (await getDictionary(lang)).projects;
  return (
    <>
      <nav aria-label="Preview language" className="flex gap-4 p-4">
        {projectLanguages(project).map((locale) => (
          <Link key={locale} aria-current={lang === locale ? "page" : undefined} className="underline" href={`?lang=${locale}`}>
            {locale.toUpperCase()}
          </Link>
        ))}
      </nav>
      <ProjectDetails
        project={localizedDetail(project, lang)}
        lang={lang}
        backHref={`/admin/projects/edit/${project.id}`}
        backLabel="Back to editor"
        demoLabel={labels.demo}
        repositoryLabel={labels.repository}
        missingCoverLabel={labels.missing_cover}
      />
    </>
  );
}
