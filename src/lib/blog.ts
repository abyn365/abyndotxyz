import { kv } from "./kv";

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  content: string; // Markdown text
  coverImage?: string;
  published: boolean;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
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
  // Get all existing posts
  const posts = await getPosts();
  const existingIndex = posts.findIndex((p) => p.slug === post.slug);
  
  if (existingIndex > -1) {
    posts[existingIndex] = post;
  } else {
    posts.push(post);
  }

  // Re-build metadata index
  const index = posts.map(getMetadata);

  await kv.set(`blog:post:${post.slug}`, post);
  await kv.set("blog:posts", index);
}

export async function deletePost(slug: string): Promise<void> {
  const posts = await getPosts();
  const filteredPosts = posts.filter((p) => p.slug !== slug);
  const index = filteredPosts.map(getMetadata);

  await kv.del([`blog:post:${slug}`, `blog:comments:${slug}`, `blog:likes:${slug}`]);
  await kv.set("blog:posts", index);
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   LIKES MANAGEMENT
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export async function getLikes(slug: string): Promise<string[]> {
  return (await kv.get<string[]>(`blog:likes:${slug}`)) || [];
}

export async function toggleLike(slug: string, username: string): Promise<string[]> {
  const likes = await getLikes(slug);
  const index = likes.indexOf(username);
  
  if (index > -1) {
    likes.splice(index, 1); // Unlike
  } else {
    likes.push(username); // Like
  }

  await kv.set(`blog:likes:${slug}`, likes);

  return likes;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   COMMENTS MANAGEMENT
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export async function getComments(slug: string): Promise<BlogComment[]> {
  return (await kv.get<BlogComment[]>(`blog:comments:${slug}`)) || [];
}

export async function addComment(slug: string, username: string, content: string): Promise<BlogComment> {
  const comments = await getComments(slug);
  const newComment: BlogComment = {
    id: crypto.randomUUID(),
    username,
    content: content.trim(),
    createdAt: Date.now(),
  };

  comments.push(newComment);

  // Keep up to 500 comments to prevent performance issues
  if (comments.length > 500) {
    comments.shift();
  }

  await kv.set(`blog:comments:${slug}`, comments);

  return newComment;
}

export async function deleteComment(slug: string, commentId: string): Promise<void> {
  const comments = await getComments(slug);
  const filtered = comments.filter((c) => c.id !== commentId);

  await kv.set(`blog:comments:${slug}`, filtered);
}
