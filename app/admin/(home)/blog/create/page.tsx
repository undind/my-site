import type { Metadata } from "next";

import { Container, Heading } from "@radix-ui/themes";

import { BlogForm } from "@/app/admin/_components/blog/form";
import { getBlogAssetOptions } from "@/lib/blog-media";

export const metadata: Metadata = { title: "Admin - Create article", robots: { index: false, follow: false } };

export default function CreateBlogPage() {
  return (
    <Container size="3" px="4" py="4">
      <Heading size="5" mb="4">
        Create article
      </Heading>
      <BlogForm mode="create" assetOptions={getBlogAssetOptions()} />
    </Container>
  );
}
