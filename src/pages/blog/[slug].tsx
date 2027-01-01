import { useEffect, useState, useRef } from "react";
import Head from "next/head";
import Link from "next/link";
import Script from "next/script";
import type { GetServerSideProps } from "next";
import { useRouter } from "next/router";
import { motion, useReducedMotion } from "framer-motion";
import {
  Calendar,
  Clock,
  ArrowLeft,
  Heart,
  MessageSquare,
  Trash2,
  Copy,
  Check,
} from "lucide-react";
import { PageFooter } from "../../components/PageFooter";
import { AdminBadge } from "../../components/AdminBadge";
import { getComments, getLikes, getPostBySlug } from "../../lib/blog";
import { getSecret } from "../../lib/secrets";
import { matchesAdminUsername } from "../../lib/identity";
import { toPublicCommunityEntry } from "../../lib/community";
import { parseMarkdown } from "../../lib/markdown";

interface BlogPost {
  slug: string;
  title: string;
  description: string;
  content: string;
  coverImage?: string;
  tags?: string[];
  published: boolean;
  createdAt: number;
  updatedAt: number;
}

interface BlogComment {
  id: string;
  username: string;
  content: string;
  createdAt: number;
  isAdmin?: boolean;
  isOwner?: boolean;
}

interface Props {
  post?: BlogPost | null;
  likes?: string[];
  comments?: BlogComment[];
  error?: string;
}

export default function BlogPostPage({
  post: initialPost,
  likes: initialLikes,
  comments: initialComments,
  error: initialError,
}: Props) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { slug } = router.query;

  const [post, setPost] = useState<BlogPost | null>(initialPost || null);
  const [likes, setLikes] = useState<string[]>(initialLikes || []);
  const [comments, setComments] = useState<BlogComment[]>(initialComments || []);
  const [loading, setLoading] = useState(!initialPost && !initialError);
  const [error, setError] = useState(initialError || "");

  // Typography Scalar state (0 = sm, 1 = base, 2 = lg, 3 = xl)
  const [textSizeIndex, setTextSizeIndex] = useState<number>(1);

  // Visitor Auth states
  const [visitor, setVisitor] = useState<{ username: string } | null>(null);
  const [visitorToken, setVisitorToken] = useState("");
  const [showVisitorMenu, setShowVisitorMenu] = useState(false);
  const [visitorTab, setVisitorTab] = useState<"login" | "register">("login");
  const [visitorUsername, setVisitorUsername] = useState("");
  const [visitorPassword, setVisitorPassword] = useState("");
  const [visitorError, setVisitorError] = useState("");
  const [visitorSuccess, setVisitorSuccess] = useState("");
  const [authActionLoading, setAuthActionLoading] = useState(false);

  // Turnstile state for visitor auth
  const visitorTurnstileContainerRef = useRef<HTMLDivElement>(null);
  const [visitorTurnstileToken, setVisitorTurnstileToken] = useState("");

  // Comment submission state
  const [newComment, setNewComment] = useState("");
  const [commentLoading, setCommentLoading] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentContent, setEditingCommentContent] = useState("");
  const [commentActionLoading, setCommentActionLoading] = useState(false);
  const [commentActionError, setCommentActionError] = useState("");
  const [commentActionErrorId, setCommentActionErrorId] = useState<string | null>(null);

  // Admin status check
  const [isAdmin, setIsAdmin] = useState(false);
  const [copied, setCopied] = useState(false);

  const headers = post ? getHeaders(post.content) : [];
  const [activeId, setActiveId] = useState<string>("");

  useEffect(() => {
    if (headers.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        });
      },
      { rootMargin: "-80px 0px -65% 0px" }
    );

    headers.forEach((h) => {
      const el = document.getElementById(h.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [headers]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      const id = window.location.hash.substring(1);
      setActiveId(id);
      requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({
          block: "start",
          behavior: "smooth",
        });
      });
    }
  }, [post]);

  const handleCopyPage = () => {
    if (!post) return;
    navigator.clipboard.writeText(post.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    fetch("/api/visitor/auth/status")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          if (data.authenticated && data.user) setVisitor(data.user);
          if (data.csrfToken) setVisitorToken(data.csrfToken);
        }
      })
      .catch(() => {});

    fetch("/api/auth/status")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.authenticated) {
          setIsAdmin(true);
        }
      })
      .catch(() => {});
  }, []);



  useEffect(() => {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!siteKey) return;

    let checkInterval: NodeJS.Timeout;

    const initVisitorWidget = () => {
      const win = window as any;
      if (win.turnstile && visitorTurnstileContainerRef.current) {
        try {
          visitorTurnstileContainerRef.current.innerHTML = "";
          win.turnstile.render(visitorTurnstileContainerRef.current, {
            sitekey: siteKey,
            callback: (token: string) => {
              setVisitorTurnstileToken(token);
            },
          });
        } catch (e) {
          console.error("Visitor Turnstile render error:", e);
        }
      }
    };

    if (showVisitorMenu && !visitor) {
      const win = window as any;
      if (win.turnstile) {
        initVisitorWidget();
      } else {
        checkInterval = setInterval(() => {
          if (win.turnstile) {
            initVisitorWidget();
            clearInterval(checkInterval);
          }
        }, 500);
      }
    }

    return () => {
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [showVisitorMenu, visitorTab, visitor]);

  useEffect(() => {
    if (!slug) return;

    if (initialPost) {
      fetch(`/api/blog/${slug}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setLikes(data.likes || []);
            setComments(data.comments || []);
          }
        })
        .catch(() => {});
      setLoading(false);
      return;
    }

    fetch(`/api/blog/${slug}`)
      .then((res) => {
        if (!res.ok) throw new Error("Blog post not found");
        return res.json();
      })
      .then((data) => {
        if (data.success) {
          setPost(data.post);
          setLikes(data.likes || []);
          setComments(data.comments || []);
        } else {
          setError(data.error || "Post load error");
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to load blog post");
        setLoading(false);
      });
  }, [slug, initialPost]);

  const handleVisitorAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitorUsername.trim() || !visitorPassword.trim()) {
      setVisitorError("Username and password are required.");
      return;
    }

    if (!visitorTurnstileToken) {
      setVisitorError("Please complete the security challenge.");
      return;
    }

    setAuthActionLoading(true);
    setVisitorError("");
    setVisitorSuccess("");

    const endpoint =
      visitorTab === "login"
        ? "/api/visitor/auth/login"
        : "/api/visitor/auth/register";

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": visitorToken,
        },
        body: JSON.stringify({
          username: visitorUsername,
          password: visitorPassword,
          token: visitorTurnstileToken,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setVisitor(data.user);
        setVisitorSuccess(
          visitorTab === "login" ? "Logged in!" : "Registered & logged in!"
        );
        setVisitorUsername("");
        setVisitorPassword("");
        setVisitorTurnstileToken("");

        const statusRes = await fetch("/api/visitor/auth/status");
        const statusData = await statusRes.json();
        if (statusData.success && statusData.csrfToken) {
          setVisitorToken(statusData.csrfToken);
        }
        const commentsRes = await fetch(`/api/blog/${slug}`);
        const commentsData = await commentsRes.json();
        if (commentsData.success) setComments(commentsData.comments || []);
        setTimeout(() => setShowVisitorMenu(false), 1500);
      } else {
        setVisitorError(data.error || "Auth failed");
        const win = window as any;
        if (win.turnstile) win.turnstile.reset();
        setVisitorTurnstileToken("");
      }
    } catch {
      setVisitorError("Server error");
      const win = window as any;
      if (win.turnstile) win.turnstile.reset();
      setVisitorTurnstileToken("");
    } finally {
      setAuthActionLoading(false);
    }
  };

  const handleVisitorLogout = async () => {
    try {
      await fetch("/api/visitor/auth/logout", {
        method: "POST",
        headers: { "x-csrf-token": visitorToken },
      });
      setVisitor(null);
      setVisitorSuccess("Logged out.");
      const statusRes = await fetch("/api/visitor/auth/status");
      const statusData = await statusRes.json();
      if (statusData.success && statusData.csrfToken) {
        setVisitorToken(statusData.csrfToken);
      }
      const commentsRes = await fetch(`/api/blog/${slug}`);
      const commentsData = await commentsRes.json();
      if (commentsData.success) setComments(commentsData.comments || []);
    } catch (e) {
      console.error("Logout error", e);
    }
  };

  const handleLike = async () => {
    if (!visitor) {
      setVisitorError("Please login to like this post!");
      setShowVisitorMenu(true);
      return;
    }

    try {
      const res = await fetch("/api/blog/like", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": visitorToken,
        },
        body: JSON.stringify({ slug }),
      });
      const data = await res.json();
      if (data.success) {
        setLikes(data.likes);
      }
    } catch (e) {
      console.error("Failed to like post", e);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    setCommentLoading(true);
    setCommentError("");

    try {
      const res = await fetch("/api/blog/comment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": visitorToken,
        },
        body: JSON.stringify({ slug, content: newComment }),
      });
      const data = await res.json();
      if (data.success) {
        setComments([...comments, data.comment]);
        setNewComment("");
      } else {
        setCommentError(data.error || "Failed to post comment");
      }
    } catch {
      setCommentError("Server error posting comment");
    } finally {
      setCommentLoading(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!confirm("Are you sure you want to delete this comment?")) return;

    setCommentActionLoading(true);
    setCommentActionError("");
    setCommentActionErrorId(commentId);
    try {
      const res = await fetch("/api/blog/comment", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": visitorToken,
        },
        body: JSON.stringify({ slug, commentId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setCommentActionError(data.error || "Could not delete this comment.");
        return;
      }
      setComments((current) => current.filter((comment) => comment.id !== commentId));
      setCommentActionErrorId(null);
    } catch {
      setCommentActionError("Server error deleting this comment. Please try again.");
    } finally {
      setCommentActionLoading(false);
    }
  };

  const handleUpdateComment = async (e: React.FormEvent, commentId: string) => {
    e.preventDefault();
    const content = editingCommentContent.trim();
    if (!content) {
      setCommentActionError("Comment cannot be empty.");
      setCommentActionErrorId(commentId);
      return;
    }

    setCommentActionLoading(true);
    setCommentActionError("");
    setCommentActionErrorId(commentId);
    try {
      const res = await fetch("/api/blog/comment", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": visitorToken,
        },
        body: JSON.stringify({ slug, commentId, content }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setCommentActionError(data.error || "Could not update this comment.");
        return;
      }
      setComments((current) =>
        current.map((comment) => comment.id === commentId ? data.comment : comment)
      );
      setEditingCommentId(null);
      setEditingCommentContent("");
      setCommentActionErrorId(null);
    } catch {
      setCommentActionError("Server error updating this comment. Please try again.");
    } finally {
      setCommentActionLoading(false);
    }
  };

  const getReadingTime = (content: string) => {
    const wordCount = content.split(/\s+/).length;
    const time = Math.max(1, Math.round(wordCount / 200));
    return `${time} min read`;
  };

  const isLiked = visitor ? likes.includes(visitor.username) : false;

  if (loading) {
    return (
      <motion.main
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.28 }}
        className="min-h-screen pb-16"
      >
        <div className="mx-auto max-w-3xl px-4 pt-24 space-y-8 animate-pulse">
          {/* Back button skeleton */}
          <div className="h-4 w-20 rounded bg-white/5" />

          <div className="space-y-4">
            {/* Title skeleton */}
            <div className="h-10 w-5/6 rounded bg-white/5" />
            
            {/* Meta row skeleton */}
            <div className="flex items-center gap-3">
              <div className="h-4 w-24 rounded bg-white/5" />
              <div className="h-4 w-20 rounded bg-white/5" />
            </div>
          </div>

          {/* Cover image skeleton */}
          <div className="h-[280px] w-full rounded-2xl bg-white/5" />

          {/* Article content skeleton paragraphs */}
          <div className="space-y-4 pt-4">
            <div className="h-4 w-full rounded bg-white/5" />
            <div className="h-4 w-[95%] rounded bg-white/5" />
            <div className="h-4 w-[98%] rounded bg-white/5" />
            <div className="h-4 w-[90%] rounded bg-white/5" />
            <div className="h-4 w-[85%] rounded bg-white/5" />
          </div>

          <div className="space-y-4 pt-6">
            <div className="h-4 w-full rounded bg-white/5" />
            <div className="h-4 w-[96%] rounded bg-white/5" />
            <div className="h-4 w-[93%] rounded bg-white/5" />
            <div className="h-4 w-2/3 rounded bg-white/5" />
          </div>
        </div>
      </motion.main>
    );
  }

  if (error || !post) {
    return (
      <motion.main
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.28 }}
        className="min-h-screen"
      >
        <div className="mx-auto max-w-3xl px-4 pt-24 text-center">
          <p className="mb-4 text-sm font-semibold text-red-400">
            {error || "Article not found."}
          </p>
          <Link
            href="/blog"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to blog
          </Link>
        </div>
      </motion.main>
    );
  }

  const postDate = new Date(post.createdAt).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  // Base font scalar sizing configurations
  const customFontSizeRem = ["0.875rem", "1rem", "1.125rem", "1.25rem"];

  return (
    <>
      <Head>
        <title>{`${post.title} · abyn`}</title>
        <meta name="description" content={post.description} />
        <meta property="og:title" content={post.title} />
        <meta property="og:description" content={post.description} />
        <meta
          property="og:image"
          content={`https://diri.pp.ua/api/og/${post.slug}`}
        />
        <meta property="og:type" content="article" />
        <meta name="twitter:card" content="summary_large_image" />
      </Head>

      {/* Scoped style injector overrides Tailwind spec parameters cleanly */}
      <style>{`
        .dynamic-prose-container h1,
        .dynamic-prose-container h2,
        .dynamic-prose-container h3,
        .dynamic-prose-container h4 {
          scroll-margin-top: 96px;
        }
        .dynamic-prose-container p,
        .dynamic-prose-container li,
        .dynamic-prose-container table,
        .dynamic-prose-container blockquote {
          font-size: var(--blog-base-size) !important;
          line-height: 1.75 !important;
        }
        .dynamic-prose-container h1 { font-size: calc(var(--blog-base-size) * 2.1) !important; }
        .dynamic-prose-container h2 { font-size: calc(var(--blog-base-size) * 1.65) !important; }
        .dynamic-prose-container h3 { font-size: calc(var(--blog-base-size) * 1.35) !important; }
        .dynamic-prose-container h4 { font-size: calc(var(--blog-base-size) * 1.15) !important; }
        .dynamic-prose-container code { font-size: calc(var(--blog-base-size) * 0.85) !important; }
      `}</style>

      <motion.main
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.28 }}
        className="relative min-h-screen pb-16"
      >
        <div
          className={`mx-auto px-4 pt-8 sm:px-6 lg:px-8 ${
            headers.length > 0
              ? "max-w-5xl lg:grid lg:grid-cols-12 lg:gap-8"
              : "max-w-3xl"
          }`}
        >
          <div className={headers.length > 0 ? "lg:col-span-9" : ""}>
            {/* Back button */}
            <Link
              href="/blog"
              className="mb-8 inline-flex min-h-11 items-center gap-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to blog
            </Link>

            {post.coverImage && (
              <div className="mb-8 h-64 w-full overflow-hidden rounded-2xl border border-[var(--card-border)] bg-black/10 sm:h-80">
                <img
                  src={post.coverImage}
                  alt={post.title}
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            {/* Article Header */}
            <header className="mb-10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)] sm:gap-3 sm:text-xs">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 sm:gap-3">
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> {postDate}
                  </span>
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />{" "}
                    {getReadingTime(post.content)}
                  </span>
                  {!post.published && (
                    <span className="rounded border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-amber-500 whitespace-nowrap">
                      Draft
                    </span>
                  )}
                </div>

                {/* Action Control Panel */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                  {/* Dynamic Text Scalar Slider */}
                  <div className="flex select-none items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--bg-secondary)] px-2 text-xs sm:px-2.5">
                    <span className="text-[8px] text-neutral-500">A</span>
                    <input
                      id="post-text-size"
                      aria-label="Adjust article text size"
                      type="range"
                      min="0"
                      max="3"
                      step="1"
                      value={textSizeIndex}
                      onChange={(e) =>
                        setTextSizeIndex(parseInt(e.target.value, 10))
                      }
                      className="h-11 w-12 cursor-pointer accent-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:w-16"
                      title="Adjust text size"
                      style={{ accentColor: "var(--accent)" }}
                    />
                    <span className="text-[10px] font-semibold text-[var(--text-primary)]">
                      A
                    </span>
                  </div>

                  {/* Copy Module Element */}
                  <button
                    type="button"
                    onClick={handleCopyPage}
                    aria-label={copied ? "Page copied" : "Copy page link"}
                    className="flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-transparent px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-green-400" />
                        <span className="hidden sm:inline">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Copy page</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <h1 className="font-display text-3xl font-black leading-tight tracking-tight text-[var(--text-primary)] sm:text-4xl">
                {post.title}
              </h1>
              {post.tags && post.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1.5 pb-2">
                  {post.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-[var(--bg-secondary)] px-2 py-0.5 text-xs text-[var(--text-secondary)] font-medium"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
              <p className="border-l-2 border-[var(--card-border)] pl-4 text-sm italic leading-relaxed text-[var(--text-secondary)] sm:text-base">
                {post.description}
              </p>
            </header>

            {/* Body Content Box — Binding size variables cleanly to ensure deep overrides function safely */}
            <article
              className="prose prose-neutral dark:prose-invert dynamic-prose-container mb-12 max-w-none border-b border-[var(--card-border)] pb-8"
              style={
                {
                  "--blog-base-size": customFontSizeRem[textSizeIndex],
                } as React.CSSProperties
              }
              dangerouslySetInnerHTML={{ __html: parseMarkdown(post.content) }}
            />

            {/* Interactions (Likes) */}
            <div className="mb-12 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleLike}
                className={`flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 transition-all ${
                  isLiked
                    ? "border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/15"
                    : "border-[var(--card-border)] text-[var(--text-secondary)] hover:border-red-500/30 hover:text-red-500"
                }`}
              >
                <Heart className={`h-4 w-4 ${isLiked ? "fill-red-500" : ""}`} />
                <span className="text-xs font-bold">
                  {likes.length} {likes.length === 1 ? "Like" : "Likes"}
                </span>
              </button>

              {/* Social Share Buttons */}
              <div className="flex gap-2">
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(post.title)}&url=${encodeURIComponent(`https://diri.pp.ua/blog/${post.slug}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card-bg)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-all hover:bg-[var(--card-bg-mix)] hover:text-[var(--text-primary)]"
                >
                  Twitter
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(`https://diri.pp.ua/blog/${post.slug}`)}&text=${encodeURIComponent(post.title)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card-bg)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-all hover:bg-[var(--card-bg-mix)] hover:text-[var(--text-primary)]"
                >
                  Telegram
                </a>
              </div>
            </div>



              {/* Collapsible Auth Dropdown for Likes/Comments */}
              <div className="relative min-w-0 max-w-full shrink-0">
                <button
                  type="button"
                  onClick={() => setShowVisitorMenu(!showVisitorMenu)}
                  aria-expanded={showVisitorMenu}
                  aria-controls={showVisitorMenu ? "visitor-menu" : undefined}
                  className="flex min-h-11 max-w-full flex-wrap items-center gap-1 rounded-lg border border-white/5 bg-black/10 px-2.5 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-neutral-400 transition-colors hover:text-neutral-200"
                >
                  <span>
                    👤{" "}
                    {visitor ? visitor.username : "Login/Register (optional)"}
                  </span>
                  <span>{showVisitorMenu ? "▲" : "▼"}</span>
                </button>

                {showVisitorMenu && (
                  <div id="visitor-menu" className="absolute right-0 top-full z-50 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    {visitor ? (
                      <div className="space-y-3">
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Signed in as{" "}
                          <strong className="text-[var(--text-primary)]">
                            {visitor.username}
                          </strong>
                        </p>
                        <button
                          type="button"
                          onClick={handleVisitorLogout}
                          className="min-h-11 w-full rounded border border-red-900/50 bg-red-950/40 px-3 text-[9px] font-bold uppercase text-red-300 transition-colors hover:bg-red-950/70"
                        >
                          Sign out
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleVisitorAuth} className="space-y-3">
                        <div className="flex gap-3 border-b border-[var(--card-border)] pb-1.5">
                          <button
                            type="button"
                            onClick={() => setVisitorTab("login")}
                            className={`min-h-11 px-2 text-[9px] font-bold uppercase ${
                              visitorTab === "login"
                                ? "border-b border-[var(--accent)] text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            Login
                          </button>
                          <button
                            type="button"
                            onClick={() => setVisitorTab("register")}
                            className={`min-h-11 px-2 text-[9px] font-bold uppercase ${
                              visitorTab === "register"
                                ? "border-b border-[var(--accent)] text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            Register
                          </button>
                        </div>

                        <div className="space-y-2">
                          <label
                            htmlFor="visitor-username"
                            className="block text-xs font-medium text-[var(--text-secondary)]"
                          >
                            Username
                          </label>
                          <input
                            id="visitor-username"
                            type="text"
                            required
                            placeholder="Username"
                            value={visitorUsername}
                            onChange={(e) => setVisitorUsername(e.target.value)}
                            className="min-h-11 w-full rounded border border-[var(--card-border)] bg-black/10 px-2.5 py-2 text-sm text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                          />
                          <label
                            htmlFor="visitor-password"
                            className="block text-xs font-medium text-[var(--text-secondary)]"
                          >
                            Password
                          </label>
                          <input
                            id="visitor-password"
                            type="password"
                            required
                            placeholder="Password"
                            value={visitorPassword}
                            onChange={(e) => setVisitorPassword(e.target.value)}
                            className="min-h-11 w-full rounded border border-[var(--card-border)] bg-black/10 px-2.5 py-2 text-sm text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                          />

                          {visitorTab === "register" && (
                            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                              Your IP address and browser user-agent may be logged for site security.
                            </p>
                          )}

                          {!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
                            <p role="status" className="text-xs text-[var(--text-error)]">
                              Verification is currently unavailable.
                            </p>
                          )}
                          <div className="flex justify-center py-1">
                            <div
                              ref={visitorTurnstileContainerRef}
                              className="origin-center scale-90"
                            />
                          </div>

                          <Script
                            src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                            strategy="lazyOnload"
                          />

                          <button
                            type="submit"
                            disabled={authActionLoading}
                            className="min-h-11 w-full rounded bg-[var(--accent)] px-3 text-xs font-bold uppercase text-[var(--accent-text)] transition-colors hover:opacity-90"
                          >
                            {authActionLoading
                              ? "..."
                              : visitorTab === "login"
                              ? "Login"
                              : "Sign Up"}
                          </button>
                        </div>
                      </form>
                    )}
                    {visitorError && (
                      <p className="mt-2 text-[10px] font-semibold text-red-400">
                        {visitorError}
                      </p>
                    )}
                    {visitorSuccess && (
                      <p className="mt-2 text-[10px] font-semibold text-green-400">
                        {visitorSuccess}
                      </p>
                    )}
                  </div>
                )}
              </div>

            {/* Comments Section */}
            <section className="space-y-6">
              <div className="flex items-center gap-2 border-b border-[var(--card-border)] pb-2">
                <MessageSquare className="h-4 w-4 text-[var(--text-secondary)]" />
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Comments ({comments.length})
                </h2>
              </div>

              {/* Comment Form */}
              {visitor ? (
                <form onSubmit={handleAddComment} className="space-y-3">
                  <label
                    htmlFor="blog-comment"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Write a comment
                  </label>
                  <textarea
                    id="blog-comment"
                    required
                    rows={3}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={`Commenting as ${visitor.username}...`}
                    maxLength={500}
                    className="w-full resize-none rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:text-sm"
                  />
                  {commentError && (
                    <p className="text-xs text-red-400">{commentError}</p>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={commentLoading || !newComment.trim()}
                      className="min-h-11 rounded-lg bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-text)] transition-all hover:opacity-90 disabled:opacity-50"
                    >
                      {commentLoading ? "Posting..." : "Post Comment"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-[var(--card-border)] bg-black/10 p-4 text-center text-xs italic text-[var(--text-secondary)]">
                  Please use the account menu above to log in or sign up to
                  leave a comment.
                </div>
              )}

              {/* Comments List */}
              <div className="space-y-4 pt-2">
                {comments.length === 0 ? (
                  <p className="py-6 text-center text-xs italic text-[var(--text-secondary)] sm:text-sm">
                    No comments yet. Be the first to join the conversation!
                  </p>
                ) : (
                  comments.map((comment) => {
                    const date = new Date(comment.createdAt).toLocaleDateString(
                      undefined,
                      {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      }
                    );

                    const isOwner = Boolean(visitor && comment.isOwner);
                    const canDelete = isAdmin || isOwner;

                    return (
                      <div
                        key={comment.id}
                        className="group relative flex flex-col justify-between space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 transition-all hover:shadow-[var(--card-shadow)]"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-[var(--text-primary)]">
                                {comment.username}
                              </span>
                              {comment.isAdmin && <AdminBadge />}
                              <span className="text-[10px] text-[var(--text-secondary)]">
                                {date}
                              </span>
                            </div>
                            {editingCommentId === comment.id ? (
                              <form
                                onSubmit={(event) => handleUpdateComment(event, comment.id)}
                                className="mt-2 space-y-2"
                              >
                                <label
                                  htmlFor={`edit-comment-${comment.id}`}
                                  className="block text-xs font-medium text-[var(--text-secondary)]"
                                >
                                  Edit your comment
                                </label>
                                <textarea
                                  id={`edit-comment-${comment.id}`}
                                  autoFocus
                                  required
                                  rows={3}
                                  maxLength={500}
                                  value={editingCommentContent}
                                  onChange={(event) => setEditingCommentContent(event.target.value)}
                                  className="w-full resize-y rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:text-sm"
                                />
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="submit"
                                    disabled={commentActionLoading || !editingCommentContent.trim()}
                                    className="min-h-11 rounded-lg bg-[var(--accent)] px-3 text-xs font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90 active:opacity-70 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {commentActionLoading ? "Saving..." : "Save"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={commentActionLoading}
                                    onClick={() => {
                                      setEditingCommentId(null);
                                      setEditingCommentContent("");
                                      setCommentActionError("");
                                      setCommentActionErrorId(null);
                                    }}
                                    className="min-h-11 rounded-lg bg-white/5 px-3 text-xs font-bold text-[var(--text-secondary)] transition-colors hover:bg-white/10 active:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <p className="break-words whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                                {comment.content}
                              </p>
                            )}
                          </div>

                          {canDelete && (
                            <div className="flex shrink-0 items-center gap-1">
                              {isOwner && editingCommentId !== comment.id && (
                                <button
                                  type="button"
                                  disabled={commentActionLoading}
                                  onClick={() => {
                                    setEditingCommentId(comment.id);
                                    setEditingCommentContent(comment.content);
                                    setCommentActionError("");
                                    setCommentActionErrorId(null);
                                  }}
                                  className="min-h-11 min-w-11 rounded px-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] active:opacity-70 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Edit
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={commentActionLoading}
                                  onClick={() => handleDeleteComment(comment.id)}
                                  className="flex min-h-11 min-w-11 items-center justify-center rounded px-2 text-[var(--text-secondary)] transition-colors hover:text-red-400 active:text-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                                  aria-label={`Delete ${comment.username}'s comment`}
                                  title="Delete comment"
                                >
                                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {commentActionError && commentActionErrorId === comment.id && (
                          <p role="alert" className="text-xs font-semibold text-red-400">
                            {commentActionError}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          {/* Sidebar Column (Desktop only) */}
          {headers.length > 0 && (
            <div className="hidden lg:col-span-3 lg:block">
              <aside className="sticky top-24 space-y-4 self-start">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  On this page
                </h3>
                <nav className="relative space-y-2 border-l border-[var(--card-border)] pl-4">
                  {(() => {
                    const minLevel = Math.min(...headers.map(h => h.level));
                    return headers.map((header) => {
                      const isActive = header.id === activeId;
                      const indent =
                        header.level === minLevel
                          ? "text-xs font-semibold"
                          : header.level === minLevel + 1
                          ? "pl-3 text-[11px]"
                          : header.level === minLevel + 2
                          ? "pl-6 text-[10px]"
                          : "pl-8 text-[9px]";
                      return (
                        <a
                          key={header.id}
                          href={`#${header.id}`}
                          className={`relative block leading-relaxed transition-colors ${indent} ${
                            isActive
                              ? "font-semibold text-[var(--accent)]"
                              : "text-[var(--text-secondary)] hover:text-[var(--accent)]"
                          }`}
                        >
                          {isActive && (
                            <motion.div
                              layoutId="active-toc-indicator"
                              className="absolute bottom-0 left-[-17px] top-0 w-[2px] bg-[var(--accent)]"
                              transition={{
                                type: "spring",
                                stiffness: 350,
                                damping: 25,
                              }}
                            />
                          )}
                          {header.text}
                        </a>
                      );
                    });
                  })()}
                </nav>
              </aside>
            </div>
          )}
        </div>

        <div className="mx-auto mt-12 max-w-3xl px-4 sm:px-6 lg:px-8">
          <PageFooter />
        </div>
      </motion.main>
    </>
  );
}

interface HeaderItem {
  id: string;
  text: string;
  level: number;
}

function getHeaders(content: string): HeaderItem[] {
  if (!content) return [];
  const lines = content.split("\n");
  const headers: HeaderItem[] = [];
  let inCodeBlock = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    if (
      trimmed.startsWith("#") ||
      trimmed.startsWith("##") ||
      trimmed.startsWith("###") ||
      trimmed.startsWith("####")
    ) {
      const match = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (match) {
        const level = match[1].length;
        let text = match[2].trim();
        text = text.replace(/\s+#+$/, "");

        // Replicate parseMarkdown's sanitization:
        // 1. replace '&' with '&amp;' to match the HTML encoder
        let processedText = text
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");

        // 2. strip markdown tags to match HTML generation
        processedText = processedText.replace(/\[(.*?)\]\(.*?\)/g, "$1");
        processedText = processedText.replace(/`(.*?)`/g, "$1");
        processedText = processedText.replace(/\*\*(.*?)\*\*/g, "$1");
        processedText = processedText.replace(/__(.*?)__/g, "$1");
        processedText = processedText.replace(/\*(.*?)\*/g, "$1");
        processedText = processedText.replace(/_(.*?)_/g, "$1");

        const id = processedText
          .toLowerCase()
          .replace(/<[^>]*>/g, "")
          .replace(/[^a-z0-9\s-]/g, "")
          .replace(/\s+/g, "-")
          .replace(/-+/g, "-")
          .trim();

        // Clean up markdown syntax from the human-readable display text
        let displayText = text;
        displayText = displayText.replace(/\[(.*?)\]\(.*?\)/g, "$1");
        displayText = displayText.replace(/`(.*?)`/g, "$1");
        displayText = displayText.replace(/\*\*(.*?)\*\*/g, "$1");
        displayText = displayText.replace(/__(.*?)__/g, "$1");
        displayText = displayText.replace(/\*(.*?)\*/g, "$1");
        displayText = displayText.replace(/_(.*?)_/g, "$1");

        headers.push({ id, text: displayText, level });
      }
    }
  }
  return headers;
}

export const getServerSideProps: GetServerSideProps = async ({ params }) => {
  const slug = String(params?.slug || "");
  try {
    const post = await getPostBySlug(slug);
    if (!post || !post.published) {
      return {
        notFound: true,
      };
    }
    const likes = await getLikes(slug);
    const adminUsername = await getSecret("ADMIN_USERNAME");
    const comments = await getComments(slug);
    return {
      props: {
        post,
        likes,
        comments: comments
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((comment) => toPublicCommunityEntry({
            ...comment,
            isAdmin: matchesAdminUsername(comment.username, adminUsername),
          })),
      },
    };
  } catch (err) {
    console.error(`Failed to load blog post "${slug}":`, err);
    return {
      props: {
        error: "Failed to load blog post",
      },
    };
  }
};
