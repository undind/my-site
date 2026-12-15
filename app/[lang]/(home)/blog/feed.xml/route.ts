import { getDictionary } from "@/app/[lang]/dictionaries";
import { hasLocale } from "@/app/[lang]/locales";
import { listPublishedBlogFeedEntries } from "@/lib/queries/public-blog";
import { getAbsoluteUrl } from "@/lib/site-url";
import { sanitizeXmlText } from "@/lib/utils/xml";

function escapeXml(value: string) {
  return sanitizeXmlText(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!);
}

export async function GET(_request: Request, context: RouteContext<"/[lang]/blog/feed.xml">) {
  const { lang } = await context.params;
  if (!hasLocale(lang)) return new Response("Not found", { status: 404 });
  const dict = await getDictionary(lang);

  try {
    const items = await listPublishedBlogFeedEntries(lang);
    const archiveUrl = getAbsoluteUrl(`/${lang}/blog`);
    const feedUrl = getAbsoluteUrl(`/${lang}/blog/feed.xml`);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(dict.meta.blog.title)}</title>
    <link>${escapeXml(archiveUrl)}</link>
    <description>${escapeXml(dict.meta.blog.description)}</description>
    <language>${lang}</language>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    ${items
      .map((item) => {
        const url = getAbsoluteUrl(`/${lang}/blog/${item.post.slug}`);
        return `<item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${item.firstPublishedAt.toUTCString()}</pubDate>
      <description>${escapeXml(item.summary)}</description>
    </item>`;
      })
      .join("\n")}
  </channel>
</rss>`;
    return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    console.error(`Blog RSS query failed for ${lang}:`, error instanceof Error ? error.message : "Unknown error");
    return new Response("Feed temporarily unavailable", { status: 503, headers: { "Retry-After": "300" } });
  }
}
