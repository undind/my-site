import Image from "next/image";
import Link from "next/link";

import { Flex, Text } from "@radix-ui/themes";

import type { Locale } from "@/app/[lang]/locales";
import type { BlogTopic } from "@/lib/blog-content";
import { formatBlogDate, localizeReadingTime } from "@/lib/blog-format";
import { getBlogAsset } from "@/lib/blog-media";
import type { PublicBlogCard } from "@/lib/queries/public-blog";
import { getBlogArchiveHref } from "@/lib/validations/public/blog";

import styles from "@/app/[lang]/(home)/blog/archive.module.css";

export function BlogList({ items, lang, readingTimeLabel, topicLabels }: { items: PublicBlogCard[]; lang: Locale; readingTimeLabel: string; topicLabels: Record<BlogTopic, string> }) {
  return (
    <div className={styles.list}>
      {items.map((item) => {
        const cover = getBlogAsset(item.coverKey ?? "");
        return (
          <article key={item.postId} lang={lang} className={styles.item}>
            <div className={styles.meta}>
              <Text as="div">
                <time dateTime={item.firstPublishedAt.toISOString()}>{formatBlogDate(item.firstPublishedAt, lang)}</time>
              </Text>
              <Text as="div">{localizeReadingTime(readingTimeLabel, item.readingTime)}</Text>
            </div>
            <div className={styles.content}>
              {/* The headline below is the only link to the article, so the thumbnail stays a plain image. */}
              {cover && <Image src={cover.image} alt={item.coverAlt ?? ""} sizes="(max-width: 1023px) 100vw, 620px" loading="lazy" decoding="async" className={styles.cover} />}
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
        );
      })}
    </div>
  );
}
