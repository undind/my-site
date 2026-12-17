import Link from "next/link";

import { Flex, Heading, Text } from "@radix-ui/themes";

import { ProjectCover } from "@/app/[lang]/(home)/_components/projects/ProjectCover";
import { Tag } from "@/app/[lang]/(home)/_components/ui/tag";
import type { Locale } from "@/app/[lang]/locales";
import type { PublicProjectCard } from "@/lib/queries/public-projects";

type Props = {
  project: PublicProjectCard;
  lang: Locale;
  number: number;
  reversed: boolean;
  headingAs?: "h2" | "h3";
  missingCoverLabel: string;
};

export function ProjectCard({ project, lang, number, reversed, headingAs = "h2", missingCoverLabel }: Props) {
  const translation = project.translations.find((item) => item.locale === lang);
  return (
    <Link
      href={`/${lang}/projects/${project.slug}`}
      className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold) focus-visible:ring-offset-4 focus-visible:ring-offset-(--background)"
    >
      <Flex py="7" gap="8" align="center" direction={{ initial: "column-reverse", md: reversed ? "row-reverse" : "row" }} className="border-b last:border-b-0 border-(--color-dark)">
        <ProjectCover coverImage={project.coverImage} alt="" missingLabel={missingCoverLabel} className="max-w-[800px] min-[1024px]:w-[calc(50%-1rem)]" />

        <Flex direction="column" className="w-full min-[1024px]:w-[calc(50%-1rem)]" lang={translation?.locale ?? project.sourceLocale ?? "en"}>
          <Text className="font-(family-name:--font-geist-mono) text-[14px] text-(--color-gold)" as="div" mb="2">
            {String(number).padStart(2, "0")}
          </Text>
          <Heading as={headingAs} size="7" mb="5" className="group-hover:text-(--color-gold-light)">
            {translation?.title ?? project.title}
          </Heading>
          <Text className="text-[16px] text-(--color-secondary)" as="p" mb="5">
            {translation?.shortDescription ?? project.shortDescription}
          </Text>
          <Flex wrap="wrap" gap="2">
            {project.tags.map((tag) => (
              <Tag key={tag.id}>{tag.name}</Tag>
            ))}
          </Flex>
        </Flex>
      </Flex>
    </Link>
  );
}
