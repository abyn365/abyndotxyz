<script lang="ts">
  import { onMount } from "svelte";

  interface Post {
    slug: string;
    title: string;
    description: string;
    content: string;
    published: boolean;
    tags?: string[];
    createdAt: number;
  }

  let posts = $state<Post[]>([]);
  let query = $state("");
  let error = $state("");
  let loading = $state(true);
  let tags = $derived(["All", ...new Set(posts.flatMap((post) => post.tags || []))]);
  let selectedTag = $state("All");
  let filteredPosts = $derived(posts.filter((post) => {
    const text = `${post.title} ${post.description} ${(post.tags || []).join(" ")}`.toLowerCase();
    return text.includes(query.toLowerCase()) &&
      (selectedTag === "All" || post.tags?.includes(selectedTag));
  }));

  onMount(async () => {
    try {
      const response = await fetch("/api/blog");
      if (!response.ok) throw new Error(`Blog returned ${response.status}`);
      const data = await response.json();
      posts = data.posts || [];
    } catch (cause) {
      console.error("Could not load writing:", cause);
      error = "Writing is temporarily unavailable.";
    } finally {
      loading = false;
    }
  });

  function readingTime(content: string): number {
    return Math.max(1, Math.ceil(content.trim().split(/\s+/).length / 200));
  }
</script>

<svelte:head>
  <title>Writing — Abyan</title>
  <meta name="description" content="Notes on software, security, and everyday life." />
</svelte:head>

<section class="page-intro">
  <p class="eyebrow">Notes & ideas</p>
  <h1>Writing</h1>
  <p class="intro-copy">A place for things I’ve learned, built, and thought about.</p>
  <label class="search-label" for="post-search">Find a post</label>
  <input id="post-search" class="line-input" type="search" bind:value={query} placeholder="Title, description, or tag" />
</section>

{#if tags.length > 1}
  <div class="tag-list" aria-label="Filter by topic">
    {#each tags as tag}
      <button class={selectedTag === tag ? "tag-selected" : ""} aria-pressed={selectedTag === tag} onclick={() => (selectedTag = tag)}>{tag}</button>
    {/each}
  </div>
{/if}

{#if loading}
  <p class="muted">Loading writing…</p>
{:else if error}
  <p role="status">{error}</p>
{:else if filteredPosts.length}
  <div class="post-list">
    {#each filteredPosts as post}
      <article class="post-row">
        <p class="eyebrow">{new Date(post.createdAt).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" })} · {readingTime(post.content)} min read</p>
        <h2><a href="/blog/{encodeURIComponent(post.slug)}">{post.title}</a></h2>
        <p class="post-description">{post.description}</p>
        {#if post.tags?.length}
          <p class="post-tags">{post.tags.join(" · ")}</p>
        {/if}
      </article>
    {/each}
  </div>
{:else}
  <p class="muted">{posts.length ? "No posts match that search." : "Nothing published yet."}</p>
{/if}

<style>
  .page-intro { padding-bottom: 25px; }
  .search-label { display: block; margin: 20px 0 6px; color: var(--muted); font-size: 12px; }
  .line-input { width: 100%; padding: 11px 0; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); }
  .tag-list { display: flex; flex-wrap: wrap; gap: 8px 18px; padding: 8px 0 22px; }
  .tag-list button { padding: 4px 0; border: 0; border-bottom: 1px solid transparent; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .tag-list button.tag-selected { border-color: var(--accent); color: var(--ink); }
  .post-row { padding: 24px 0; border-top: 1px solid var(--line); }
  .post-row .eyebrow { margin-bottom: 9px; }
  .post-row h2 { margin-bottom: 7px; font-size: clamp(18px, 3vw, 22px); }
  .post-row h2 a { text-decoration: none; }
  .post-description { margin: 0; color: #b7b6b2; font-size: 14px; line-height: 1.65; }
  .post-tags { margin: 12px 0 0; color: var(--muted); font-size: 11px; }
</style>
