import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Container, Flex, Heading, Text } from "@radix-ui/themes";

import { locales } from "@/app/[lang]/locales";
import { BlogForm } from "@/app/admin/_components/blog/form";
import { adminBlogLocale, adminBlogLocalePreference, pickBlogEdition } from "@/lib/blog-edition";
import { getBlogAssetOptions } from "@/lib/blog-media";
import { blogEditorState } from "@/lib/blog-recovery";
import { getBlogPost } from "@/lib/queries/blog";

export const metadata: Metadata = { title: "Admin - Edit article", robots: { index: false, follow: false } };

export default async function EditBlogPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const post = await getBlogPost(id);
  if (!post) notFound();
  const editor = blogEditorState(post);
  const drafts = new Map(post.drafts.map((draft) => [draft.locale, draft]));
  // The link from the table carries the language it shows; a direct link falls back to the same
  // translation the table and the preview pick, while an explicit language is kept even if empty.
  const requested = adminBlogLocale(post.drafts, query.lang);
  const initialLocale = drafts.has(requested) ? requested : (pickBlogEdition(post.drafts, adminBlogLocalePreference)?.locale ?? locales[0]);
  const title = pickBlogEdition(post.drafts, adminBlogLocalePreference)?.title || post.slug;

  return (
    <Container size="3" px="4" py="4">
      <Flex align="center" gap="3" mb="3" wrap="wrap">
        <Heading size="5">Edit «{title}»</Heading>
      </Flex>
      {post.archivedAt && (
        <Text as="p" color="red" mb="4">
          Archived. Publishing an edition explicitly restores that edition.
        </Text>
      )}
      <BlogForm
        mode="edit"
        postId={post.id}
        initialLocale={initialLocale}
        initialValues={editor.values}
        initialVersions={editor.versions}
        publications={editor.publications}
        slugLocked={editor.slugLocked}
        archived={editor.archived}
        assetOptions={getBlogAssetOptions()}
      />
    </Container>
  );
}
