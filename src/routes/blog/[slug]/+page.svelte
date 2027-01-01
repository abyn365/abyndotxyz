<script lang="ts">
  import { onMount, tick } from "svelte";
  import { getContext } from "svelte";
  import { page } from "$app/state";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import { parseMarkdown } from "../../../lib/markdown";

  let post = $state<{
    title: string;
    description: string;
    content: string;
    translations?: { id?: { title?: string; description?: string; content?: string } };
    coverImage?: string;
    createdAt: number;
  } | null>(null);
  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
  let localizedPost = $derived(post ? {
    ...post,
    title: locale.state.language === "id" ? post.translations?.id?.title || post.title : post.title,
    description: locale.state.language === "id" ? post.translations?.id?.description || post.description : post.description,
    content: locale.state.language === "id" ? post.translations?.id?.content || post.content : post.content,
  } : null);
  let isLoading = $state(true);
  let error = $state("");
  let textSize = $state(16);
  let shareMessage = $state("");
  let shareBusy = $state(false);
  let shareUrl = $derived(page.url.href.split("#")[0]);
  let renderedContent = $derived(localizedPost ? parseMarkdown(localizedPost.content) : "");
  let headings = $derived(
    (localizedPost?.content.match(/^#{1,4}\s+.+$/gm) || []).map((line) => {
      const text = line.replace(/^#{1,4}\s+/, "").replace(/[*_`]/g, "");
      const id = text.toLowerCase().replace(/<[^>]*>/g, "").replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").trim();
      return { text, id };
    })
  );

  onMount(() => {
    let active = true;
    const savedTextSize = Number(localStorage.getItem("blog-text-size"));
    if (Number.isFinite(savedTextSize) && savedTextSize >= 14 && savedTextSize <= 24) {
      textSize = savedTextSize;
    }
    const slug = page.params.slug ?? "";
    const load = async () => {
      try {
        const postResponse = await fetch(`/api/blog/${encodeURIComponent(slug)}`);
        if (postResponse.status === 404) throw new Error("not-found");
        if (!postResponse.ok) throw new Error(`Post returned ${postResponse.status}`);
        const data = await postResponse.json();
        if (!active) return;
        post = data.post;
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
        if (active) error = cause instanceof Error && cause.message === "not-found" ? text.postNotFound : text.postUnavailable;
      } finally {
        if (active) isLoading = false;
      }
    };
    void load();
    return () => { active = false; };
  });

  async function copyPostLink() {
    shareBusy = true;
    shareMessage = "";
    try {
      await navigator.clipboard.writeText(shareUrl);
      shareMessage = text.linkCopied;
    } catch (cause) {
      console.error("Could not copy post link:", cause);
      shareMessage = text.couldNotCopyLink;
    } finally {
      shareBusy = false;
    }
  }

  function shareHref(platform: "facebook" | "x" | "whatsapp" | "telegram"): string {
    const url = encodeURIComponent(shareUrl);
    const title = encodeURIComponent(localizedPost?.title ?? "");
    if (platform === "facebook") return `https://www.facebook.com/sharer/sharer.php?u=${url}`;
    if (platform === "x") return `https://twitter.com/intent/tweet?url=${url}&text=${title}`;
    if (platform === "whatsapp") return `https://wa.me/?text=${encodeURIComponent(`${localizedPost?.title ?? ""} ${shareUrl}`)}`;
    return `https://t.me/share/url?url=${url}&text=${title}`;
  }

  function updateTextSize(event: Event) {
    textSize = Number((event.currentTarget as HTMLInputElement).value);
    localStorage.setItem("blog-text-size", String(textSize));
  }
</script>

<svelte:head>
  <title>{localizedPost?.title || text.blogTitle} — Abyan</title>
  {#if localizedPost?.description}<meta name="description" content={localizedPost.description} />{/if}
</svelte:head>

<article class="article">
  <a class="back-link" href="/blog">{text.backToWriting}</a>
  {#if isLoading}
    <p class="muted">{text.loadingPost}</p>
  {:else if error}
    <section class="page-intro"><p class="eyebrow">{text.blogTitle}</p><h1>{error}</h1></section>
  {:else if localizedPost}
    <header class="article-header">
      <p class="eyebrow">{new Date(localizedPost.createdAt).toLocaleDateString(locale.state.language === "id" ? "id-ID" : "en-US", { year: "numeric", month: "long", day: "numeric" })}</p>
      <h1>{localizedPost.title}</h1>
      <p class="article-deck">{localizedPost.description}</p>
      {#if localizedPost.coverImage}<img class="article-cover" src={localizedPost.coverImage} alt="" fetchpriority="high" />{/if}
    </header>
    <div class="reading-tools">
      <label for="article-text-size">{text.textSize}</label>
      <input id="article-text-size" type="range" min="14" max="24" step="1" value={textSize} oninput={updateTextSize} aria-valuetext={`${textSize} pixels`} />
    </div>
    {#if headings.length > 0}
      <nav class="contents" aria-label="On this page">
        <p class="eyebrow">{text.onThisPage}</p>
        {#each headings as heading}
          <a href="#{heading.id}">{heading.text}</a>
        {/each}
      </nav>
    {/if}
    <div class="article-body" style={`--article-font-size:${textSize}px`}>{@html renderedContent}</div>
    <section class="article-actions" aria-label={text.sharePost}>
      <div class="section-heading">
        <h2>{text.sharePost}</h2>
        <button class="quiet-action copy-link" onclick={copyPostLink} disabled={shareBusy}>{text.copyLink}</button>
      </div>
      <div class="share-links">
        <a href={shareHref("facebook")} target="_blank" rel="noopener noreferrer">{text.shareOnFacebook}</a>
        <a href={shareHref("x")} target="_blank" rel="noopener noreferrer">{text.shareOnX}</a>
        <a href={shareHref("whatsapp")} target="_blank" rel="noopener noreferrer">{text.shareOnWhatsApp}</a>
        <a href={shareHref("telegram")} target="_blank" rel="noopener noreferrer">{text.shareOnTelegram}</a>
      </div>
      {#if shareMessage}<p role="status" class="share-message">{shareMessage}</p>{/if}
    </section>
  {/if}
</article>

<style>
  .article { padding-top: 34px; }
  .back-link { color: var(--muted); font-size: 12px; }
  .article-header { max-width: 700px; padding: 44px 0 35px; }
  .article-header h1 { font-size: clamp(34px, 6vw, 52px); }
  .article-deck { color: var(--muted); font-size: 17px; line-height: 1.6; }
  .article-cover { display: block; width: min(100%, 700px); max-height: 420px; margin-top: 26px; object-fit: cover; background: var(--line); }
  .reading-tools { display: flex; align-items: center; gap: 12px; width: min(100%, 560px); margin: 0 0 18px; color: var(--muted); font-size: 11px; }
  .reading-tools input { width: min(160px, 42vw); accent-color: var(--accent); }
  .contents { display: grid; gap: 9px; width: min(100%, 560px); margin: 0 0 40px; padding: 20px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .contents .eyebrow { margin: 0; }
  .contents a { color: var(--muted); font-size: 13px; }
  .article-body { max-width: 690px; color: #d3d2cf; font-size: var(--article-font-size); line-height: 1.85; overflow-wrap: anywhere; }
  .article-body :global(h1), .article-body :global(h2), .article-body :global(h3), .article-body :global(h4) { margin: 1.8em 0 .65em; color: var(--ink); font-size: 1.25em; font-weight: 570; letter-spacing: -.025em; scroll-margin-top: 5rem; }
  .article-body :global(p) { margin: 0 0 1.2em; }
  .article-body :global(a) { color: var(--accent); }
  .article-body :global(img) { max-width: 100%; height: auto; }
  .article-body :global(pre), .article-body :global(code) { overflow-x: auto; }
  .article-actions { max-width: 690px; margin-top: 58px; padding-top: 24px; border-top: 1px solid var(--line); }
  .quiet-action { padding: 7px 0; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .share-links { display: flex; flex-wrap: wrap; gap: 9px; }
  .share-links a, .copy-link { display: inline-flex; min-height: 36px; align-items: center; padding: 7px 11px; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); font-size: 12px; text-decoration: none; }
  .share-links a:hover, .copy-link:hover:not(:disabled) { border-color: #555; color: var(--ink); }
  .share-message { margin: 10px 0 0; color: var(--muted); font-size: 12px; }
</style>
