import { kv } from "./kv";

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  content: string; // Markdown text
  coverImage?: string;
  published: boolean;
  tags?: string[];
  translations?: BlogTranslations;
  createdAt: number;
  updatedAt: number;
}

export interface BlogTranslation {
  title?: string;
  description?: string;
  content?: string;
}

export interface BlogTranslations {
  id?: BlogTranslation;
}

export function normalizeBlogTranslations(value: unknown): BlogTranslations | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Translations must be an object.");
  }

  const indonesian = (value as Record<string, unknown>).id;
  if (indonesian === undefined) return {};
  if (!indonesian || typeof indonesian !== "object" || Array.isArray(indonesian)) {
    throw new Error("Indonesian translation must be an object.");
  }

  const fields: (keyof BlogTranslation)[] = ["title", "description", "content"];
  const translation: BlogTranslation = {};
  for (const field of fields) {
    const text = (indonesian as Record<string, unknown>)[field];
    if (text !== undefined && typeof text !== "string") {
      throw new Error(`Indonesian ${field} must be text.`);
    }
    if (typeof text === "string" && text.trim()) translation[field] = text.trim();
  }
  return { id: translation };
}

export interface BlogMetadata {
  slug: string;
  title: string;
  description: string;
  coverImage?: string;
  published: boolean;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface BlogComment {
  id: string;
  username: string;
  content: string;
  createdAt: number;
  ownerId?: string;
  authorIp?: string | null;
}

// Helper to filter metadata from a BlogPost
function getMetadata(post: BlogPost): BlogMetadata {
  return {
    slug: post.slug,
    title: post.title,
    description: post.description,
    coverImage: post.coverImage,
    published: post.published,
    tags: post.tags || [],
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   POSTS MANAGEMENT (CRUD)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export async function getPosts(): Promise<BlogPost[]> {
  const index = (await kv.get<BlogMetadata[]>("blog:posts")) || [];
  const posts = await Promise.all(index.map(({ slug }) => getPostBySlug(slug)));
  return posts.filter((post): post is BlogPost => post !== null)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getPostBySlug(slug: string): Promise<BlogPost | null> {
  return await kv.get<BlogPost>(`blog:post:${slug}`);
}

export async function savePost(post: BlogPost): Promise<void> {
  await kv.set(`blog:post:${post.slug}`, post);
  await kv.update<BlogMetadata[]>(
    "blog:posts",
    (index) => {
      const metadata = getMetadata(post);
      const existingIndex = index.findIndex((item) => item.slug === post.slug);
      return existingIndex > -1
        ? index.map((item, position) => position === existingIndex ? metadata : item)
        : [...index, metadata];
    },
    []
  );
}

export async function deletePost(slug: string): Promise<void> {
  await kv.del([`blog:post:${slug}`, `blog:likes:${slug}`]);
  await kv.update<BlogMetadata[]>(
    "blog:posts",
    (index) => index.filter((post) => post.slug !== slug),
    []
  );
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   LIKES MANAGEMENT
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export async function getLikes(slug: string): Promise<string[]> {
  return (await kv.get<string[]>(`blog:likes:${slug}`)) || [];
}

export async function toggleLike(slug: string, username: string): Promise<string[]> {
  return kv.update<string[]>(
    `blog:likes:${slug}`,
    (likes) =>
      likes.includes(username)
        ? likes.filter((likedBy) => likedBy !== username)
        : [...likes, username],
    []
  );
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   COMMENTS MANAGEMENT
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export async function getComments(slug: string): Promise<BlogComment[]> {
  return (await kv.get<BlogComment[]>(`blog:comments:${slug}`)) || [];
}

export async function addComment(
  slug: string,
  username: string,
  content: string,
  ownerId?: string,
  authorIp?: string | null
): Promise<BlogComment | null> {
  const newComment: BlogComment = {
    id: crypto.randomUUID(),
    username,
    content: content.trim(),
    createdAt: Date.now(),
    ownerId,
    authorIp,
  };

  const comments = await kv.update<BlogComment[]>(
    `blog:comments:${slug}`,
    (comments) => comments.length >= 500 ? comments : [...comments, newComment],
    []
  );

  return comments.some((comment) => comment.id === newComment.id)
    ? newComment
    : null;
}

export async function deleteComment(slug: string, commentId: string): Promise<void> {
  await kv.update<BlogComment[]>(
    `blog:comments:${slug}`,
    (comments) => comments.filter((comment) => comment.id !== commentId),
    []
  );
}

export async function updateComment(
  slug: string,
  commentId: string,
  content: string
): Promise<BlogComment | null> {
  let updatedComment: BlogComment | null = null;
  await kv.update<BlogComment[]>(
    `blog:comments:${slug}`,
    (comments) => {
      updatedComment = null;
      return comments.map((comment) => {
        if (comment.id !== commentId) return comment;
        updatedComment = { ...comment, content: content.trim() };
        return updatedComment;
      });
    },
    []
  );
  return updatedComment;
}
