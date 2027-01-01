import { useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { Calendar, Clock, EyeOff } from "lucide-react";
import { PageFooter } from "../../components/PageFooter";
import { getPosts } from "../../lib/blog";
import type { GetServerSideProps } from "next";

interface BlogPost {
  slug: string;
  title: string;
  description: string;
  content: string;
  published: boolean;
  coverImage?: string;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
}

export default function BlogIndex({ posts: initialPosts }: { posts?: BlogPost[] }) {
  const prefersReducedMotion = useReducedMotion();
  const [posts, setPosts] = useState<BlogPost[]>(initialPosts || []);
  const [loading, setLoading] = useState(!initialPosts);
  const [loadError, setLoadError] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState("All");

  useEffect(() => {
    // 1. Check admin status to know if we can see drafts
    fetch("/api/auth/status")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.authenticated) {
          setIsAdmin(true);
          // Admin can see drafts, fetch from API
          fetch("/api/blog")
            .then((res) => res.json())
            .then((d) => {
              if (d.success) setPosts(d.posts);
            });
        }
      })
      .catch(() => {});

    // 2. Fetch posts if static props are empty
    if (!initialPosts || initialPosts.length === 0) {
      fetch("/api/blog")
        .then((res) => {
          if (!res.ok) throw new Error(`Blog request failed: ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (!data.success) throw new Error("Blog response was unsuccessful");
          setPosts(data.posts);
          setLoading(false);
          setLoadError(false);
        })
        .catch((err) => {
          console.error("Failed to load blog posts:", err);
          setLoadError(true);
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [initialPosts]);

  // Get unique list of tags across posts
  const tagsList = ["All", ...Array.from(new Set(posts.flatMap((p) => p.tags || [])))];

  // Filter posts
  const filteredPosts = posts.filter((post) => {
    const matchesTag = selectedTag === "All" || post.tags?.includes(selectedTag);
    const searchLower = searchQuery.toLowerCase();
    const matchesSearch =
      post.title.toLowerCase().includes(searchLower) ||
      post.description.toLowerCase().includes(searchLower) ||
      (post.tags && post.tags.some((t) => t.toLowerCase().includes(searchLower)));
    return matchesTag && matchesSearch;
  });

  const getReadingTime = (content: string) => {
    const wordCount = content.split(/\s+/).length;
    const time = Math.max(1, Math.round(wordCount / 200));
    return `${time} min read`;
  };

  return (
    <>
      <Head>
        <title>Writing | Abyan</title>
        <meta name="description" content="Notes on software engineering, security, and everyday life." />
      </Head>

      <motion.main
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.28 }}
        className="blog-index-page relative min-h-screen pb-16"
      >
        <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6 lg:px-8">
          <div className="mb-10 space-y-3">
            <h1 className="font-display text-4xl font-black tracking-tight text-[var(--text-primary)] sm:text-5xl">
              Writing
            </h1>
            <p className="max-w-xl text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              Notes on software engineering, security, and everyday life.
            </p>
          </div>

          <div className="mb-8 space-y-3">
            <label
              htmlFor="post-search"
              className="mb-2 block text-sm font-medium text-[var(--text-primary)]"
            >
              Search posts
            </label>
            <input
              id="post-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Title, excerpt, or tag"
              className="min-h-11 w-full border-b border-[var(--card-border)] bg-transparent px-1 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)]"
            />
            {tagsList.length > 1 && (
              <div className="scrollbar-none flex flex-wrap gap-1.5 pt-1">
                {tagsList.map((tag) => {
                  const active = selectedTag === tag;
                  return (
                    <button
                      key={tag}
                      onClick={() => setSelectedTag(tag)}
                      aria-pressed={active}
                      className={`min-h-11 px-3 text-xs font-semibold transition-colors ${
                        active
                          ? "text-[var(--accent)] underline underline-offset-4"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Posts List */}
          {loading ? (
            <div
              className="divide-y divide-[var(--card-border)] border-y border-[var(--card-border)]"
              role="status"
              aria-label="Loading posts"
            >
              <span className="sr-only">Loading posts</span>
              {[1, 2, 3].map((n) => (
                <div key={n} className="animate-pulse space-y-3 py-6">
                  <div className="h-3 w-24 rounded bg-white/10" />
                  <div className="h-6 w-3/4 rounded bg-white/10" />
                  <div className="h-4 w-5/6 rounded bg-white/10" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div
              className="border-y border-[var(--card-border)] py-6 text-sm text-[var(--text-secondary)]"
              role="alert"
            >
              <p>Blog posts could not be loaded.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-2 min-h-11 text-[var(--accent)] underline underline-offset-4 hover:text-[var(--text-primary)]"
              >
                Reload posts
              </button>
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="border-y border-[var(--card-border)] py-6 text-sm text-[var(--text-secondary)]">
              {posts.length ? "No posts match those filters." : "No posts published yet."}
            </div>
          ) : (
            <div className="divide-y divide-[var(--card-border)] border-y border-[var(--card-border)]">
              {filteredPosts.map((post) => {
                const date = new Date(post.createdAt).toLocaleDateString(undefined, {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                });

                return (
                  <article
                    key={post.slug}
                    className="group relative grid gap-5 py-6 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-start"
                  >
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                        <time
                          className="flex items-center gap-1"
                          dateTime={new Date(post.createdAt).toISOString()}
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          {date}
                        </time>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {getReadingTime(post.content)}
                        </span>
                        {!post.published && (
                          <span className="flex items-center gap-1 text-amber-400">
                            <EyeOff className="h-3.5 w-3.5" /> Draft
                          </span>
                        )}
                      </div>

                      <h2 className="font-display text-xl font-bold leading-snug text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent)] sm:text-2xl">
                        <Link href={`/blog/${post.slug}`}>
                          <span className="absolute inset-0" aria-hidden="true" />
                          {post.title}
                        </Link>
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
                        {post.description}
                      </p>
                      {post.tags && post.tags.length > 0 && (
                        <div className="relative z-20 mt-2 flex flex-wrap gap-1">
                          {post.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setSelectedTag(tag)}
                              aria-pressed={selectedTag === tag}
                              className={`min-h-11 px-2 text-xs transition-colors ${
                                selectedTag === tag
                                  ? "text-[var(--accent)]"
                                  : "text-[var(--text-secondary)] hover:text-[var(--accent)]"
                              }`}
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {post.coverImage && (
                      <img
                        src={post.coverImage}
                        alt=""
                        width={160}
                        height={112}
                        className="pointer-events-none relative z-10 aspect-[10/7] w-full object-cover sm:mt-1"
                        loading="lazy"
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="mx-auto max-w-3xl px-4 mt-12 sm:px-6 lg:px-8">
          <PageFooter />
        </div>
      </motion.main>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  const posts = await getPosts();
  const published = posts.filter((post) => post.published);
  return {
    props: {
      posts: published,
    },
  };
};
