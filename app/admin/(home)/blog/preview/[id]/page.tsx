import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BlogArticle } from "@/app/[lang]/(home)/_components/blog/blog-article";
import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale, locales } from "@/app/[lang]/locales";
import { requireAuth } from "@/lib/auth-server";
import { getPublicBlogAuthor } from "@/lib/blog-author";
import { type BlogDocument, getBlogReadingTime } from "@/lib/blog-content";
import { adminBlogLocalePreference, pickBlogEdition } from "@/lib/blog-edition";
import { getBlogPost } from "@/lib/queries/blog";

export const metadata: Metadata = { title: "Admin - Article preview", robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default async function BlogPreviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string }> }) {
  await requireAuth();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const post = await getBlogPost(id);
  if (!post) notFound();
  const requested = query.lang;
  // An explicit language always wins, even when that translation is still empty. Without one the
  // preview opens the same translation the admin table shows a headline for.
  const lang = requested && hasLocale(requested) ? requested : (pickBlogEdition(post.drafts, adminBlogLocalePreference)?.locale ?? locales[0]);
  const draft = post.drafts.find((item) => item.locale === lang);
  if (!draft) notFound();
  const publication = post.publications.find((item) => item.locale === lang);
  const dict = await getDictionary(lang);
  const body = draft.body as unknown as BlogDocument;
  const changed = !publication || publication.sourceDraftVersion !== draft.version || !!publication.withdrawnAt || !!post.archivedAt;

  return (
    <>
      <nav aria-label="Preview language" className="flex gap-4 p-4">
        {locales.map((locale) => (
          <Link key={locale} href={`?lang=${locale}`} aria-current={lang === locale ? "page" : undefined} className="underline">
            {locale.toUpperCase()}
          </Link>
        ))}
      </nav>
      <BlogArticle
        preview
        lang={lang}
        labels={{ ...dict.blog, back: "Back to editor" }}
        topicLabels={dict.blog.topics}
        hasUnpublishedChanges={changed}
        backHref={`/admin/blog/edit/${post.id}`}
        post={{
          slug: post.slug,
          title: draft.title || "Untitled draft",
          summary: draft.summary,
          body,
          coverKey: draft.coverKey,
          coverAlt: draft.coverAlt,
          topics: draft.topics,
          readingTime: getBlogReadingTime(body),
          firstPublishedAt: publication?.firstPublishedAt ?? draft.savedAt,
          revisedAt: publication?.revisedAt,
          author: getPublicBlogAuthor(lang),
        }}
      />
    </>
  );
}
