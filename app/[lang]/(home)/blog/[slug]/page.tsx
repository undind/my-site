import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Container } from "@radix-ui/themes";

import { BlogArticle } from "@/app/[lang]/(home)/_components/blog/blog-article";
import { BlogLanguageRegistration } from "@/app/[lang]/(home)/_components/blog/language-context";
import { ProjectState } from "@/app/[lang]/(home)/_components/projects/ProjectState";
import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale } from "@/app/[lang]/locales";
import { getPublicBlogAuthor } from "@/lib/blog-author";
import type { BlogDocument } from "@/lib/blog-content";
import { getBlogAsset } from "@/lib/blog-media";
import { getNextPublishedBlogPost, getPublishedBlogPost } from "@/lib/queries/public-blog";
import { getAbsoluteUrl } from "@/lib/site-url";

export async function generateMetadata({ params }: PageProps<"/[lang]/blog/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  let result: Awaited<ReturnType<typeof getPublishedBlogPost>>;
  try {
    result = await getPublishedBlogPost(slug, lang);
  } catch (error) {
    console.error(`Blog metadata query failed for ${lang}/${slug}:`, error instanceof Error ? error.message : "Unknown error");
    return dict.meta.blog;
  }
  if (!result) notFound();
  if (!result.edition) redirect(`/${result.availableLocales[0]}/blog/${slug}`);
  const { edition } = result;
  const canonical = getAbsoluteUrl(`/${lang}/blog/${slug}`);
  const cover = getBlogAsset(edition.coverKey ?? "");
  const title = edition.seoTitle || edition.title;
  const description = edition.seoDescription || edition.summary;
  return {
    title,
    description,
    alternates: {
      canonical,
      languages: Object.fromEntries(result.availableLocales.map((locale) => [locale, getAbsoluteUrl(`/${locale}/blog/${slug}`)])),
    },
    openGraph: {
      type: "article",
      url: canonical,
      title,
      description,
      locale: lang,
      publishedTime: edition.firstPublishedAt.toISOString(),
      modifiedTime: (edition.revisedAt ?? edition.firstPublishedAt).toISOString(),
      authors: [getPublicBlogAuthor(lang)],
      images: cover ? [{ url: getAbsoluteUrl(cover.image.src), width: cover.image.width, height: cover.image.height, alt: edition.coverAlt }] : undefined,
    },
    twitter: {
      card: cover ? "summary_large_image" : "summary",
      title,
      description,
      images: cover ? [getAbsoluteUrl(cover.image.src)] : undefined,
    },
  };
}

export default async function BlogDetailPage({ params }: PageProps<"/[lang]/blog/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  let result: Awaited<ReturnType<typeof getPublishedBlogPost>>;

  try {
    result = await getPublishedBlogPost(slug, lang);
  } catch (error) {
    console.error(`Blog detail query failed for ${lang}/${slug}:`, error instanceof Error ? error.message : "Unknown error");
    return (
      <Container size="4" px="4">
        <section className="py-32 md:py-42">
          <ProjectState title={dict.blog.unavailable} description={dict.blog.unavailable_description} retryHref={`/${lang}/blog/${slug}`} retryLabel={dict.blog.retry} />
        </section>
      </Container>
    );
  }

  if (!result) notFound();
  if (!result.edition) redirect(`/${result.availableLocales[0]}/blog/${slug}`);
  const { edition } = result;
  let nextPost = null;
  try {
    nextPost = await getNextPublishedBlogPost(edition, lang);
  } catch (error) {
    console.error(`Related blog query failed for ${lang}/${slug}:`, error instanceof Error ? error.message : "Unknown error");
  }
  const canonical = getAbsoluteUrl(`/${lang}/blog/${slug}`);
  const cover = getBlogAsset(edition.coverKey ?? "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: edition.title,
    description: edition.summary,
    datePublished: edition.firstPublishedAt.toISOString(),
    dateModified: (edition.revisedAt ?? edition.firstPublishedAt).toISOString(),
    inLanguage: lang,
    mainEntityOfPage: canonical,
    url: canonical,
    author: { "@type": "Person", name: getPublicBlogAuthor(lang) },
    image: cover ? getAbsoluteUrl(cover.image.src) : undefined,
    keywords: edition.topics.map((topic) => dict.blog.topics[topic as keyof typeof dict.blog.topics] ?? topic).join(", "),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <BlogLanguageRegistration pathname={`/${lang}/blog/${slug}`} locales={result.availableLocales} />
      <BlogArticle
        lang={lang}
        labels={dict.blog}
        topicLabels={dict.blog.topics}
        post={{
          slug,
          title: edition.title,
          summary: edition.summary,
          body: edition.body as unknown as BlogDocument,
          coverKey: edition.coverKey,
          coverAlt: edition.coverAlt,
          topics: edition.topics,
          readingTime: edition.readingTime,
          firstPublishedAt: edition.firstPublishedAt,
          revisedAt: edition.revisedAt,
          author: getPublicBlogAuthor(lang),
        }}
        nextPost={nextPost ? { slug: nextPost.post.slug, title: nextPost.title } : null}
      />
    </>
  );
}
