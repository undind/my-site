import { ProjectCard } from "@/app/[lang]/(home)/_components/projects/ProjectCard";
import type { Locale } from "@/app/[lang]/locales";
import type { PublicProjectCard } from "@/lib/queries/public-projects";

type Props = {
  projects: PublicProjectCard[];
  lang: Locale;
  firstNumber?: number;
  headingAs?: "h2" | "h3";
  missingCoverLabel: string;
};

export function ProjectList({ projects, lang, firstNumber = 1, headingAs = "h2", missingCoverLabel }: Props) {
  return projects.map((project, index) => (
    <ProjectCard key={project.id} project={project} lang={lang} number={firstNumber + index} reversed={(firstNumber + index) % 2 === 0} headingAs={headingAs} missingCoverLabel={missingCoverLabel} />
  ));
}
