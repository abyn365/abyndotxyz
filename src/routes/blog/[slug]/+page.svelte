<script lang="ts">
  import { onMount, tick } from "svelte";
  import { page } from "$app/state";
  import { parseMarkdown } from "../../../lib/markdown";
  import VisitorAccess from "#lib/VisitorAccess.svelte";

  interface BlogComment {
    id: string;
    username: string;
    content: string;
    createdAt: number;
  }

  let post = $state<{ title: string; description: string; content: string; createdAt: number } | null>(null);
  let comments = $state<BlogComment[]>([]);
  let likes = $state<string[]>([]);
  let isLoading = $state(true);
  let error = $state("");
  let visitor = $state<{ username: string } | null>(null);
  let csrfToken = $state("");
  let comment = $state("");
  let actionMessage = $state("");
  let actionBusy = $state(false);
  let renderedContent = $derived(post ? parseMarkdown(post.content) : "");
  let headings = $derived(
    (post?.content.match(/^#{1,4}\s+.+$/gm) || []).map((line) => {
      const text = line.replace(/^#{1,4}\s+/, "").replace(/[*_`]/g, "");
      const id = text.toLowerCase().replace(/<[^>]*>/g, "").replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").trim();
      return { text, id };
    })
  );

  onMount(() => {
    let active = true;
    const slug = page.params.slug ?? "";
    const load = async () => {
      try {
        const postResponse = await fetch(`/api/blog/${encodeURIComponent(slug)}`);
        if (postResponse.status === 404) throw new Error("not-found");
        if (!postResponse.ok) throw new Error(`Post returned ${postResponse.status}`);
        const data = await postResponse.json();
        if (!active) return;
        post = data.post;
        comments = data.comments || [];
        likes = data.likes || [];
        if (window.location.hash) {
          const hash = window.location.hash.slice(1);
          try {
            const id = decodeURIComponent(hash);
            void tick().then(() => {
              requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
            });
          } catch {
            console.warn("Ignoring malformed blog heading anchor.");
          }
        }
      } catch (cause) {
        console.error("Could not load blog post:", cause);
        if (active) error = cause instanceof Error && cause.message === "not-found" ? "This post could not be found." : "This post is temporarily unavailable.";
      } finally {
        if (active) isLoading = false;
      }
    };
    void load();
    return () => { active = false; };
  });

  async function toggleLike() {
    if (!visitor || !csrfToken) {
      actionMessage = "Sign in to like this post.";
      return;
    }
    actionBusy = true;
    actionMessage = "";
    try {
      const response = await fetch("/api/blog/like", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ slug: page.params.slug }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update like.");
      likes = data.likes || [];
    } catch (cause) {
      actionMessage = cause instanceof Error ? cause.message : "Could not update like.";
    } finally {
      actionBusy = false;
    }
  }

  async function addComment(event: SubmitEvent) {
    event.preventDefault();
    if (!visitor || !csrfToken || !comment.trim()) return;
    actionBusy = true;
    actionMessage = "";
    try {
      const response = await fetch("/api/blog/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ slug: page.params.slug, content: comment }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not post comment.");
      comments = [...comments, data.comment];
      comment = "";
    } catch (cause) {
      actionMessage = cause instanceof Error ? cause.message : "Could not post comment.";
    } finally {
      actionBusy = false;
    }
  }
</script>

<svelte:head>
  <title>{post?.title || "Writing"} — Abyan</title>
  {#if post?.description}<meta name="description" content={post.description} />{/if}
</svelte:head>

<article class="article">
  <a class="back-link" href="/blog">← All writing</a>
  {#if isLoading}
    <p class="muted">Loading post…</p>
  {:else if error}
    <section class="page-intro"><p class="eyebrow">Writing</p><h1>{error}</h1></section>
  {:else if post}
    <header class="article-header">
      <p class="eyebrow">{new Date(post.createdAt).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" })}</p>
      <h1>{post.title}</h1>
      <p class="article-deck">{post.description}</p>
    </header>
    {#if headings.length > 1}
      <nav class="contents" aria-label="On this page">
        <p class="eyebrow">On this page</p>
        {#each headings as heading}
          <a href="#{heading.id}">{heading.text}</a>
        {/each}
      </nav>
    {/if}
    <div class="article-body">{@html renderedContent}</div>
    <section class="discussion" aria-labelledby="discussion-title">
      <div class="section-heading">
        <h2 id="discussion-title">Conversation</h2>
        <button class="quiet-action" onclick={toggleLike} disabled={actionBusy} aria-label="Like this post">
          {likes.length} {likes.length === 1 ? "like" : "likes"}
        </button>
      </div>
      {#if visitor}
        <form onsubmit={addComment}>
          <label for="comment">Leave a note as {visitor.username}</label>
          <textarea id="comment" bind:value={comment} maxlength="500" required></textarea>
          <button class="text-button" disabled={actionBusy || !comment.trim()}>Post note ↗</button>
        </form>
      {/if}
      <VisitorAccess onSession={(session) => {
        visitor = session ? { username: session.username } : null;
        csrfToken = session?.csrfToken || "";
      }} />
      {#if actionMessage}<p role="status" class="muted">{actionMessage}</p>{/if}
      {#each comments as entry}
        <article class="comment">
          <p class="eyebrow">{entry.username} · {new Date(entry.createdAt).toLocaleDateString()}</p>
          <p>{entry.content}</p>
        </article>
      {/each}
    </section>
  {/if}
</article>

<style>
  .article { padding-top: 34px; }
  .back-link { color: var(--muted); font-size: 12px; text-decoration: none; }
  .article-header { max-width: 700px; padding: 44px 0 35px; }
  .article-header h1 { font-size: clamp(34px, 6vw, 52px); }
  .article-deck { color: var(--muted); font-size: 17px; line-height: 1.6; }
  .contents { display: grid; gap: 9px; width: min(100%, 560px); margin: 0 0 40px; padding: 20px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .contents .eyebrow { margin: 0; }
  .contents a { color: var(--muted); font-size: 13px; text-decoration: none; }
  .article-body { max-width: 690px; color: #d3d2cf; font-size: 15px; line-height: 1.85; overflow-wrap: anywhere; }
  .article-body :global(h1), .article-body :global(h2), .article-body :global(h3), .article-body :global(h4) { margin: 1.8em 0 .65em; color: var(--ink); font-size: 1.25em; font-weight: 570; letter-spacing: -.025em; scroll-margin-top: 5rem; }
  .article-body :global(p) { margin: 0 0 1.2em; }
  .article-body :global(a) { color: var(--accent); }
  .article-body :global(img) { max-width: 100%; height: auto; }
  .article-body :global(pre), .article-body :global(code) { overflow-x: auto; }
  .discussion { max-width: 690px; margin-top: 58px; padding-top: 24px; border-top: 1px solid var(--line); }
  .quiet-action, .text-button { padding: 7px 0; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .text-button { margin-top: 8px; color: var(--ink); }
  .discussion form { display: grid; padding-bottom: 20px; }
  .discussion label { margin-bottom: 8px; color: var(--muted); font-size: 12px; }
  .discussion textarea { min-height: 90px; padding: 10px; border: 1px solid var(--line); background: #101010; color: var(--ink); resize: vertical; }
  .comment { padding: 17px 0; border-top: 1px solid var(--line); }
  .comment .eyebrow { margin-bottom: 6px; }
  .comment p:last-child { margin-bottom: 0; white-space: pre-wrap; }
</style>
