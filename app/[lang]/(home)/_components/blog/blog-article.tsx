import Image from "next/image";
import Link from "next/link";

import { Container, Flex, Heading, Text } from "@radix-ui/themes";

import { BlogArticleContent } from "@/app/[lang]/(home)/_components/blog/article-content";
import type { Locale } from "@/app/[lang]/locales";
import { type BlogDocument, type BlogTopic, getBlogHeadings } from "@/lib/blog-content";
import { formatBlogDate, formatBlogDateTime, localizeReadingTime } from "@/lib/blog-format";
import { getBlogAsset } from "@/lib/blog-media";
import { getBlogArchiveHref } from "@/lib/validations/public/blog";

import styles from "@/app/[lang]/(home)/blog/article.module.css";

export type BlogArticleLabels = {
  back: string;
  author: string;
  published: string;
  revised: string;
  reading_time: string;
  contents: string;
  next_article: string;
  copy_code: string;
  copied: string;
  preview: string;
  preview_live: string;
  preview_changes: string;
};

export type BlogArticleData = {
  slug: string;
  title: string;
  summary: string;
  body: BlogDocument;
  coverKey?: string | null;
  coverAlt?: string;
  topics: string[];
  readingTime: number;
  firstPublishedAt: Date;
  revisedAt?: Date | null;
  author: string;
};

type Props = {
  lang: Locale;
  post: BlogArticleData;
  labels: BlogArticleLabels;
  topicLabels: Record<BlogTopic, string>;
  nextPost?: { slug: string; title: string } | null;
  preview?: boolean;
  hasUnpublishedChanges?: boolean;
  backHref?: string;
};

export function BlogArticle({ lang, post, labels, topicLabels, nextPost, preview = false, hasUnpublishedChanges = false, backHref }: Props) {
  const headings = getBlogHeadings(post.body).filter((heading) => heading.level === 2);
  const showToc = headings.length >= 4;
  const cover = getBlogAsset(post.coverKey ?? "");
  const readingTime = localizeReadingTime(labels.reading_time, post.readingTime);

  return (
    <Container size="4" px="4">
      {preview && (
        <Flex align="center" justify="between" wrap="wrap" gap="3" mt="5" p="3" className="rounded-md border border-(--gray-6)">
          <Text size="2">
            {labels.preview}: {lang.toUpperCase()} · {hasUnpublishedChanges ? labels.preview_changes : labels.preview_live}
          </Text>
          <Link href={backHref ?? `/admin/blog`} className="underline">
            {labels.back}
          </Link>
        </Flex>
      )}
      <article lang={lang} className={`${styles.article} pt-12 pb-16 md:py-42`}>
        <div className={`${styles.layout} ${showToc ? styles.layoutWithToc : ""}`}>
          <div className={styles.header}>
            {!preview && (
              <Link className={styles.backLink} href={getBlogArchiveHref(lang)}>
                ← {labels.back}
              </Link>
            )}
            <Heading as="h1" size={{ initial: "7", md: "9" }} mt="5">
              {post.title}
            </Heading>
            <Text as="p" className={styles.summary}>
              {post.summary}
            </Text>
            <div className={styles.meta}>
              <span>
                {labels.author} {post.author}
              </span>
              <span>
                {labels.published} <time dateTime={post.firstPublishedAt.toISOString()}>{formatBlogDate(post.firstPublishedAt, lang)}</time>
              </span>
              {post.revisedAt && post.revisedAt.getTime() > post.firstPublishedAt.getTime() && (
                <span>
                  {labels.revised} <time dateTime={post.revisedAt.toISOString()}>{formatBlogDateTime(post.revisedAt, lang)}</time>
                </span>
              )}
              <span>{readingTime}</span>
            </div>
            {!!post.topics.length && (
              <div className={styles.topics}>
                {post.topics.map((topic) => (
                  <Link
                    key={topic}
                    href={getBlogArchiveHref(lang, 1, topic)}
                    className="rounded-sm border border-(--color-dark) bg-(--color-gold-dark) px-2.5 py-1 font-(family-name:--font-geist-mono) text-[12px] text-(--color-blog-label) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--color-blog-label)"
                  >
                    {topicLabels[topic as BlogTopic] ?? topic}
                  </Link>
                ))}
              </div>
            )}
            {cover && <Image src={cover.image} alt={post.coverAlt ?? ""} sizes="(max-width: 768px) 100vw, 68ch" className={styles.cover} />}
          </div>
          {showToc && (
            <nav className={styles.toc} aria-labelledby="article-contents">
              <Text as="div" id="article-contents" className={styles.tocTitle}>
                {labels.contents}
              </Text>
              <ol>
                {headings.map((heading) => (
                  <li key={heading.id}>
                    <a href={`#${heading.id}`}>{heading.text}</a>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <div className={styles.articleBody}>
            <BlogArticleContent body={post.body} copyLabel={labels.copy_code} copiedLabel={labels.copied} />
          </div>
          <footer className={styles.footer}>
            <Link className={styles.backLink} href={preview ? (backHref ?? "/admin/blog") : getBlogArchiveHref(lang)}>
              {labels.back}
            </Link>
            {!preview && nextPost && (
              <Link className={styles.nextLink} href={`/${lang}/blog/${nextPost.slug}`}>
                {labels.next_article}: {nextPost.title} →
              </Link>
            )}
          </footer>
        </div>
      </article>
    </Container>
  );
}
