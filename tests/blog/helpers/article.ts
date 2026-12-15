import type { BlogArticle, BlogArticleLabels } from "@/app/[lang]/(home)/_components/blog/blog-article";

import { doc, paragraph } from "./documents";
const FIRST = new Date("2026-03-05T10:00:00Z");
export const labels: BlogArticleLabels = {
  back: "All articles",
  author: "By",
  published: "Published",
  revised: "Updated",
  reading_time: "{minutes} min read",
  contents: "In this article",
  next_article: "Next article",
  copy_code: "Copy code",
  copied: "Code copied",
  preview: "Private preview",
  preview_live: "matches the live edition",
  preview_changes: "contains unpublished changes",
};
export const topicLabels = {
  frontend: "Frontend",
  react: "React",
  vue: "Vue",
  typescript: "TypeScript",
  nextjs: "Next.js",
  performance: "Performance",
  testing: "Testing",
  architecture: "Architecture",
};
export const article = (overrides: ArticleOverrides = {}): ArticleProps => {
  const base: ArticleProps = {
    lang: "en",
    labels,
    topicLabels,
    post: {
      slug: "stable-slug",
      title: "A maintainable frontend",
      summary: "A sufficiently detailed summary of the article.",
      body: doc(paragraph("Enough useful article text to make this edition ready for readers.")),
      topics: ["react"],
      readingTime: 4,
      firstPublishedAt: FIRST,
      author: "Sergey Antonov",
    },
  };
  return {
    ...base,
    ...overrides,
    lang: overrides.lang ?? base.lang,
    labels: overrides.labels ?? base.labels,
    topicLabels: overrides.topicLabels ?? base.topicLabels,
    post: { ...base.post, ...(overrides.post ?? {}) },
  };
};
type ArticleOverrides = Partial<Omit<ArticleProps, "post">> & { post?: Partial<ArticleProps["post"]> };
type ArticleProps = Parameters<typeof BlogArticle>[0];
