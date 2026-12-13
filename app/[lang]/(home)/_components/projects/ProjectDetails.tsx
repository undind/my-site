import { Box, Button, Container, Flex, Heading, Text } from "@radix-ui/themes";

import { ProjectCover } from "@/app/[lang]/(home)/_components/projects/ProjectCover";
import { Tag } from "@/app/[lang]/(home)/_components/ui/tag";
import type { Locale } from "@/app/[lang]/locales";
import { cleanDescription } from "@/lib/project-content";
import type { PublicProjectDetail } from "@/lib/queries/public-projects";

import styles from "@/app/project-description.module.css";

function safeExternalUrl(value: string | null): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

type Props = {
  project: PublicProjectDetail;
  lang: Locale;
  demoLabel: string;
  repositoryLabel: string;
  missingCoverLabel: string;
};

export function ProjectDetails({ project, lang, demoLabel, repositoryLabel, missingCoverLabel }: Props) {
  const demoUrl = safeExternalUrl(project.demoUrl);
  const repositoryUrl = safeExternalUrl(project.repositoryUrl);

  return (
    <Container size="4" px="4">
      <article lang={lang} className="py-32 md:py-42">
        <Heading lang={project.sourceLocale ?? lang} as="h1" size="9" mb="5">
          {project.title}
        </Heading>
        <Text lang={project.sourceLocale ?? lang} as="p" size="5" mb="6" className="text-(--color-secondary)">
          {project.shortDescription}
        </Text>
        <Flex wrap="wrap" gap="2" mb="8">
          {project.tags.map((tag) => (
            <Tag key={tag.id}>{tag.name}</Tag>
          ))}
        </Flex>
        <Box lang={project.sourceLocale ?? lang} className="max-w-[800px]">
          <ProjectCover coverImage={project.coverImage} alt={project.coverAlt ?? ""} missingLabel={missingCoverLabel} placement="detail" />
        </Box>
        <Flex gap="3" wrap="wrap" mt="8">
          {demoUrl && (
            <Button asChild size="3">
              <a href={demoUrl} target="_blank" rel="noopener noreferrer">
                {demoLabel}
              </a>
            </Button>
          )}
          {repositoryUrl && (
            <Button asChild size="3" variant="surface">
              <a href={repositoryUrl} target="_blank" rel="noopener noreferrer">
                {repositoryLabel}
              </a>
            </Button>
          )}
        </Flex>
        <Box mt="8" className=" text-[17px] leading-8 text-(--color-secondary)">
          <div lang={project.sourceLocale ?? lang} className={styles.content} dangerouslySetInnerHTML={{ __html: cleanDescription(project.description) }} />
        </Box>
      </article>
    </Container>
  );
}
