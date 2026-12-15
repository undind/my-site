import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Container, Flex, Heading, Text } from "@radix-ui/themes";

import type { Locale } from "@/app/[lang]/locales";
import { BlogForm } from "@/app/admin/_components/blog/form";
import { BlogPreviewLink } from "@/app/admin/_components/blog/preview-link";
import type { BlogDocument } from "@/lib/blog-content";
import { getBlogAssetOptions } from "@/lib/blog-media";
import { getBlogPost } from "@/lib/queries/blog";
import type { SaveBlogInput } from "@/lib/validations/admin/blog";

export const metadata: Metadata = { title: "Admin - Edit article", robots: { index: false, follow: false } };

export default async function EditBlogPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await getBlogPost(id);
  if (!post) notFound();
  const initialValues: SaveBlogInput = {
    slug: post.slug,
    editions: Object.fromEntries(
      (["en", "ru"] as const).map((locale) => {
        const draft = post.drafts.find((item) => item.locale === locale)!;
        return [
          locale,
          {
            title: draft.title,
            summary: draft.summary,
            body: draft.body as unknown as BlogDocument,
            coverKey: draft.coverKey ?? "",
            coverAlt: draft.coverAlt,
            seoTitle: draft.seoTitle,
            seoDescription: draft.seoDescription,
            topics: draft.topics as SaveBlogInput["editions"][Locale]["topics"],
          },
        ];
      }),
    ) as SaveBlogInput["editions"],
  };
  const title = post.drafts.find((draft) => draft.locale === "en")?.title || post.drafts.find((draft) => draft.locale === "ru")?.title || post.slug;

  return (
    <Container size="3" px="4" py="4">
      <Flex align="center" gap="3" mb="3" wrap="wrap">
        <Heading size="5">Edit «{title}»</Heading>
        <BlogPreviewLink postId={post.id} />
      </Flex>
      {post.archivedAt && (
        <Text as="p" color="red" mb="4">
          Archived. Publishing an edition explicitly restores that edition.
        </Text>
      )}
      <BlogForm
        mode="edit"
        postId={post.id}
        initialValues={initialValues}
        initialVersions={Object.fromEntries(post.drafts.map((draft) => [draft.locale, draft.version])) as Record<Locale, number>}
        publications={post.publications}
        slugLocked={post.publishedAt !== null}
        archived={post.archivedAt !== null}
        assetOptions={getBlogAssetOptions()}
      />
    </Container>
  );
}
