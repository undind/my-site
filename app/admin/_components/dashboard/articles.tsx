import { Pencil2Icon } from "@radix-ui/react-icons";
import { Box, Card, Flex, Text } from "@radix-ui/themes";

import { getBlogCounts } from "@/lib/queries/blog";

export default async function DashboardArticles() {
  const counts = await getBlogCounts();
  return (
    <Box>
      <Card variant="classic" size="3" className="h-full">
        <Flex gap="1" align="start" direction="column" justify="between" height="100%">
          <Pencil2Icon />
          <Text as="div" size="7">
            {counts.total}
          </Text>
          <Text as="div" size="2" color="gray">
            Articles · {counts.published} live
          </Text>
          <Text as="div" size="2" color="gray">
            {counts.draft} drafts · {counts.archived} archived
          </Text>
        </Flex>
      </Card>
    </Box>
  );
}
