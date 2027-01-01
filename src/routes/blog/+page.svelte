<script lang="ts">
  import { onMount } from "svelte";
  import { getContext } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";

  interface Post {
    slug: string;
    title: string;
    description: string;
    content: string;
    coverImage?: string;
    published: boolean;
    tags?: string[];
    createdAt: number;
    translations?: { id?: { title?: string; description?: string; content?: string } };
  }

  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
  let posts = $state<Post[]>([]);
  let query = $state("");
  let error = $state("");
  let loading = $state(true);
  let tags = $derived(["All", ...new Set(posts.flatMap((post) => post.tags || []))]);
  let selectedTag = $state("All");
  let filteredPosts = $derived(posts.map((post) => ({
    ...post,
    title: locale.state.language === "id" ? post.translations?.id?.title || post.title : post.title,
    description: locale.state.language === "id" ? post.translations?.id?.description || post.description : post.description,
    content: locale.state.language === "id" ? post.translations?.id?.content || post.content : post.content,
  })).filter((post) => {
    const searchable = `${post.title} ${post.description} ${(post.tags || []).join(" ")}`.toLowerCase();
    return searchable.includes(query.toLowerCase()) &&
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
      error = text.writingUnavailable;
    } finally {
      loading = false;
    }
  });

  function readingTime(content: string): number {
    return Math.max(1, Math.ceil(content.trim().split(/\s+/).length / 200));
  }
</script>

<svelte:head>
  <title>{text.blogTitle} — Abyan</title>
  <meta name="description" content={text.blogIntro} />
</svelte:head>

<section class="page-intro">
  <h1>{text.blogTitle}</h1>
  <p class="intro-copy">{text.blogIntro}</p>
  <label class="search-label" for="post-search">{text.findPost}</label>
  <input id="post-search" class="line-input" type="search" bind:value={query} placeholder={text.postSearchPlaceholder} />
</section>

{#if tags.length > 1}
  <div class="tag-list" aria-label={text.filterTopics}>
    {#each tags as tag}
      <button class={selectedTag === tag ? "tag-selected" : ""} aria-pressed={selectedTag === tag} onclick={() => (selectedTag = tag)}>{tag === "All" ? text.allTopics : tag}</button>
    {/each}
  </div>
{/if}

{#if loading}
  <p class="muted">{text.loadingWriting}</p>
{:else if error}
  <p role="status">{error}</p>
{:else if filteredPosts.length}
  <div class="post-list">
    {#each filteredPosts as post}
      <article class="post-row">
        {#if post.coverImage}
          <a class="post-cover" href="/blog/{encodeURIComponent(post.slug)}" tabindex="-1" aria-hidden="true">
            <img src={post.coverImage} alt="" loading="lazy" />
          </a>
        {/if}
        <p class="eyebrow">{new Date(post.createdAt).toLocaleDateString(locale.state.language === "id" ? "id-ID" : "en-US", { year: "numeric", month: "short", day: "numeric" })} · {readingTime(post.content)} {text.minuteRead}</p>
        <h2><a href="/blog/{encodeURIComponent(post.slug)}">{post.title}</a></h2>
        <p class="post-description">{post.description}</p>
        {#if post.tags?.length}
          <p class="post-tags">{post.tags.join(" · ")}</p>
        {/if}
      </article>
    {/each}
  </div>
{:else}
  <p class="muted">{posts.length ? text.noMatchingPosts : text.nothingPublished}</p>
{/if}

<style>
  .page-intro { padding-bottom: 25px; }
  .search-label { display: block; margin: 20px 0 6px; color: var(--muted); font-size: 12px; }
  .line-input { width: 100%; padding: 11px 0; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); }
  .tag-list { display: flex; flex-wrap: wrap; gap: 8px 18px; padding: 8px 0 22px; }
  .tag-list button { padding: 4px 0; border: 0; border-bottom: 1px solid transparent; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .tag-list button.tag-selected { border-color: var(--accent); color: var(--ink); }
  .post-row { padding: 24px 0; border-top: 1px solid var(--line); }
  .post-cover { display: block; width: min(100%, 560px); margin-bottom: 18px; }
  .post-cover img { display: block; width: 100%; max-height: 320px; object-fit: cover; background: var(--line); }
  .post-row .eyebrow { margin-bottom: 9px; }
  .post-row h2 { margin-bottom: 7px; font-size: clamp(18px, 3vw, 22px); }
  .post-description { margin: 0; color: #b7b6b2; font-size: 14px; line-height: 1.65; }
  .post-tags { margin: 12px 0 0; color: var(--muted); font-size: 11px; }
</style>
