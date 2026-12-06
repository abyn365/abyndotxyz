# Blog features and Markdown

This page describes the blog reader and the Markdown syntax supported by its renderer.

## Reader features

- Readers can change article text size from the article controls.
- Posts can display a cover image when `coverImage` is set.
- The copy control copies a post's Markdown source.
- A table of contents links to level-two through level-four headings.
- Visitors can like posts. Signed-in visitors can comment.
- Admins can remove comments, and authors can remove their own comments.
- Comments, guestbook entries, and replies by the configured administrator show an `Admin` label.
- Admins can remove guestbook entries and blog comments from the dashboard.
- The dashboard can review visitor IP logs and manage exact-address IP bans.

## Supported Markdown

The site uses a project-local parser. It supports:

- Headings from level one through level four.
- Bold, italic, strikethrough, inline code, and fenced code blocks.
- Ordered, unordered, and task lists.
- Tables, blockquotes, links, and images.
- Note, tip, important, warning, and caution callouts.

Example:

```markdown
## A section

> [!NOTE]
> Add a short note here.

- A list item
- **An emphasized item**
```

The parser recognizes a limited set of HTML and SVG tags for existing posts. It is not a general-purpose HTML sanitizer, so only trusted authors should publish raw HTML.

For posts and comments stored in D1, see the [authentication and storage guide](./cloudflare-auth-storage.md).
