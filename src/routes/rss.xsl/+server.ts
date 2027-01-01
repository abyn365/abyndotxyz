import type { RequestHandler } from "./$types";

export const GET: RequestHandler = () => new Response(`<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="html" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="//channel/title"/> · Feed</title>
        <style>
          body { max-width: 720px; margin: 4rem auto; padding: 0 1.25rem; background: #10100f; color: #e7e5df; font: 15px/1.6 system-ui, sans-serif; }
          h1, h2 { font-weight: 500; } a { color: #e8ad7b; } article { padding: 1.25rem 0; border-top: 1px solid #30302d; }
          time, .tag { margin-right: .75rem; color: #99978f; font-size: .8rem; }
        </style>
      </head>
      <body>
        <header><h1><xsl:value-of select="//channel/title"/></h1><p><xsl:value-of select="//channel/description"/></p>
          <p>This is an RSS feed. Subscribe with a news reader to follow new posts. <a href="https://diri.pp.ua">Back to the site</a></p>
        </header>
        <main><xsl:for-each select="//item"><article>
          <h2><a><xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute><xsl:value-of select="title"/></a></h2>
          <time><xsl:value-of select="pubDate"/></time>
          <xsl:for-each select="category"><span class="tag"><xsl:value-of select="."/></span></xsl:for-each>
          <p><xsl:value-of select="description"/></p>
        </article></xsl:for-each></main>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>`, {
  headers: { "Content-Type": "text/xsl; charset=utf-8" },
});
