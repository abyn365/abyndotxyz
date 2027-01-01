import { getPosts } from "#lib/blog";
import { parseMarkdown } from "#lib/markdown";
import type { RequestHandler } from "./$types";

function cdata(value: string): string {
  return `<![CDATA[${value.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

export const GET: RequestHandler = async () => {
  const posts = (await getPosts()).filter((post) => post.published);
  const items = posts.map((post) => `
    <item>
      <title>${cdata(post.title)}</title>
      <link>https://diri.pp.ua/blog/${encodeURIComponent(post.slug)}</link>
      <guid>https://diri.pp.ua/blog/${encodeURIComponent(post.slug)}</guid>
      <description>${cdata(post.description || "")}</description>
      <content:encoded>${cdata(parseMarkdown(post.content || ""))}</content:encoded>
      <pubDate>${new Date(post.createdAt).toUTCString()}</pubDate>
      ${(post.tags || []).map((tag) => `<category>${cdata(tag)}</category>`).join("")}
    </item>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<?xml-stylesheet href="/rss.xsl" type="text/xsl"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>abyn · Blog</title>
    <link>https://diri.pp.ua</link>
    <description>Thoughts, articles, and guides on programming, web development, and design.</description>
    <atom:link href="https://diri.pp.ua/feed.xml" rel="self" type="application/rss+xml" />
    ${items}
  </channel>
</rss>`;
  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
};
