import Link from "next/link";

import { Flex, Text } from "@radix-ui/themes";

import type { Locale } from "@/app/[lang]/locales";
import type { BlogTopic } from "@/lib/blog-content";
import { formatBlogDate, localizeReadingTime } from "@/lib/blog-format";
import type { PublicBlogCard } from "@/lib/queries/public-blog";
import { getBlogArchiveHref } from "@/lib/validations/public/blog";

import styles from "@/app/[lang]/(home)/blog/archive.module.css";

export function BlogList({ items, lang, readingTimeLabel, topicLabels }: { items: PublicBlogCard[]; lang: Locale; readingTimeLabel: string; topicLabels: Record<BlogTopic, string> }) {
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <article key={item.postId} lang={lang} className={styles.item}>
          <div className={styles.meta}>
            <Text as="div">
              <time dateTime={item.firstPublishedAt.toISOString()}>{formatBlogDate(item.firstPublishedAt, lang)}</time>
            </Text>
            <Text as="div">{localizeReadingTime(readingTimeLabel, item.readingTime)}</Text>
          </div>
          <div className={styles.content}>
            <h2 className={styles.title}>
              <Link href={`/${lang}/blog/${item.post.slug}`}>{item.title}</Link>
            </h2>
            <Text as="p" size="4" className={styles.summary}>
              {item.summary}
            </Text>
            {!!item.topics.length && (
              <Flex wrap="wrap" gap="2" mt="4">
                {item.topics.map((topic) => (
                  <Link key={topic} href={getBlogArchiveHref(lang, 1, topic)} className={styles.topic}>
                    {topicLabels[topic as BlogTopic] ?? topic}
                  </Link>
                ))}
              </Flex>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
