import { Button, Flex, Text } from "@radix-ui/themes";

type Props = {
  title: string;
  description?: string;
  retryHref?: string;
  retryLabel?: string;
};

export function ProjectState({ title, description, retryHref, retryLabel }: Props) {
  return (
    <Flex direction="column" align="center" justify="center" gap="4" className="min-h-48 rounded-2xl border border-dashed border-(--color-dark-light) px-6 py-12 text-center">
      <Text as="p" size="5" weight="medium">
        {title}
      </Text>
      {description && <Text className="text-(--color-secondary)">{description}</Text>}
      {retryHref && retryLabel && (
        <Button asChild variant="surface">
          <a href={retryHref}>{retryLabel}</a>
        </Button>
      )}
    </Flex>
  );
}
