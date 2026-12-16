import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button, Container, Flex, Heading, Text } from "@radix-ui/themes";

import { BlogList } from "@/app/[lang]/(home)/_components/blog/blog-list";
import { BlogPagination } from "@/app/[lang]/(home)/_components/blog/blog-pagination";
import { ProjectState } from "@/app/[lang]/(home)/_components/projects/ProjectState";
import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale, locales } from "@/app/[lang]/locales";
import { isValidBlogArchivePage } from "@/lib/blog-archive";
import { listPublishedBlogPosts } from "@/lib/queries/public-blog";
import { getAbsoluteUrl } from "@/lib/site-url";
import { getBlogArchiveHref, parsePublicBlogParams } from "@/lib/validations/public/blog";

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/blog">): Promise<Metadata> {
  const [{ lang }, rawSearchParams] = await Promise.all([params, searchParams]);
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const { page, topic } = parsePublicBlogParams(rawSearchParams);
  const canonicalPath = getBlogArchiveHref(lang, page, topic);
  const metadata: Metadata = {
    ...dict.meta.blog,
    title: page > 1 ? `${dict.meta.blog.title} — ${page}` : dict.meta.blog.title,
    alternates: {
      canonical: getAbsoluteUrl(canonicalPath),
      languages: { [lang]: getAbsoluteUrl(canonicalPath) },
      types: { "application/rss+xml": getAbsoluteUrl(`/${lang}/blog/feed.xml`) },
    },
  };

  let result: Awaited<ReturnType<typeof listPublishedBlogPosts>>;
  try {
    result = await listPublishedBlogPosts(lang, page, topic);
  } catch (error) {
    console.error(`Blog archive metadata query failed for ${lang}:`, error instanceof Error ? error.message : "Unknown error");
    return metadata;
  }
  if (!isValidBlogArchivePage(page, result.pagination.totalPages)) notFound();
  const languages: Record<string, string> = { [lang]: getAbsoluteUrl(canonicalPath) };
  await Promise.all(
    locales
      .filter((locale) => locale !== lang)
      .map(async (locale) => {
        try {
          const alternate = await listPublishedBlogPosts(locale, page, topic);
          if (isValidBlogArchivePage(page, alternate.pagination.totalPages)) languages[locale] = getAbsoluteUrl(getBlogArchiveHref(locale, page, topic));
        } catch {
          return;
        }
      }),
  );
  metadata.alternates!.languages = languages;
  return metadata;
}

export default async function BlogPage({ params, searchParams }: PageProps<"/[lang]/blog">) {
  const [{ lang }, rawSearchParams] = await Promise.all([params, searchParams]);
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const { page, topic } = parsePublicBlogParams(rawSearchParams);
  let result: Awaited<ReturnType<typeof listPublishedBlogPosts>> | null = null;

  try {
    result = await listPublishedBlogPosts(lang, page, topic);
  } catch (error) {
    console.error(`Blog archive query failed for ${lang}:`, error instanceof Error ? error.message : "Unknown error");
  }
  if (result && !isValidBlogArchivePage(page, result.pagination.totalPages)) notFound();
  const otherLocale = locales.find((locale) => locale !== lang)!;

  return (
    <Flex direction="column">
      <Container size="4" px="4" className="overflow-hidden">
        <section className="relative pt-12 pb-16 md:py-42">
          <Image src="/hero-bg.svg" alt="" width={600} height={192} className="slide-from-top absolute top-20 left-[60%] z-[-1]" />
          <Flex align="baseline" gap="4" wrap="wrap" mb="4">
            <Heading as="h1" size="9">
              {dict.blog.page_heading}
            </Heading>
            <Link href={`/${lang}/blog/feed.xml`} className="font-(family-name:--font-geist-mono) text-sm text-(--color-blog-label) underline underline-offset-4">
              {dict.blog.feed}
            </Link>
          </Flex>
          {topic && (
            <Flex align="center" gap="3" wrap="wrap" mt="5">
              <Text as="span" className="rounded-sm border border-(--color-dark) bg-(--color-gold-dark) px-2.5 py-1 font-(family-name:--font-geist-mono) text-[12px] text-(--color-blog-label)">
                {dict.blog.topics[topic]}
              </Text>
              <Link href={getBlogArchiveHref(lang)} className="font-(family-name:--font-geist-mono) text-sm text-(--color-blog-label) underline underline-offset-4">
                {dict.blog.all_topics}
              </Link>
            </Flex>
          )}

          {result ? (
            result.items.length ? (
              <>
                <BlogList items={result.items} lang={lang} readingTimeLabel={dict.blog.reading_time} topicLabels={dict.blog.topics} />
                <BlogPagination
                  lang={lang}
                  page={page}
                  totalPages={result.pagination.totalPages}
                  topic={topic}
                  previousLabel={dict.blog.previous}
                  nextLabel={dict.blog.next}
                  pageLabel={dict.blog.page}
                />
              </>
            ) : (
              <div className="mt-10">
                <ProjectState title={topic ? dict.blog.empty_topic : dict.blog.empty} description={dict.blog.empty_description} />
                <Flex justify="center" mt="4">
                  <Button asChild variant="surface">
                    <Link href={`/${otherLocale}/blog`}>{dict.blog.other_archive}</Link>
                  </Button>
                </Flex>
              </div>
            )
          ) : (
            <div className="mt-10">
              <ProjectState title={dict.blog.unavailable} description={dict.blog.unavailable_description} retryHref={getBlogArchiveHref(lang, page, topic)} retryLabel={dict.blog.retry} />
            </div>
          )}
        </section>
      </Container>
    </Flex>
  );
}
