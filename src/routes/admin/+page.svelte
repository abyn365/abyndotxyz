<script lang="ts">
  import { onMount } from "svelte";
  import TurnstileWidget from "#lib/TurnstileWidget.svelte";

  type Tab = "writing" | "photos" | "community" | "settings";
  interface Post {
    slug: string;
    title: string;
    description: string;
    content: string;
    coverImage?: string;
    published: boolean;
    tags?: string[];
    createdAt: number;
  }
  interface Photo {
    id: string;
    url: string;
    description: string;
    aspectRatio: number;
    album?: string;
    tags?: string[];
    music?: { videoId?: string; title: string; artist: string; artworkUrl?: string; sourceUrl?: string; startMs?: number } | null;
  }
  interface MusicTrack {
    videoId: string;
    title: string;
    artist: string;
    thumbnail: string;
    duration: string;
  }
  interface Album { slug: string; name: string; coverPhotoId?: string }

  let authenticated = $state(false);
  let checking = $state(true);
  let csrfToken = $state("");
  let username = $state("");
  let password = $state("");
  let turnstileToken = $state("");
  let loginError = $state("");
  let activeTab = $state<Tab>("writing");
  let busy = $state(false);
  let notice = $state("");
  let posts = $state<Post[]>([]);
  let photos = $state<Photo[]>([]);
  let albums = $state<Album[]>([]);
  let community = $state<{ entries: Array<Record<string, unknown>>; comments: Array<Record<string, unknown>> }>({ entries: [], comments: [] });
  let systemStatus = $state<Record<string, unknown>>({});
  let badgesJson = $state("[]");
  let blockedUsernames = $state("");
  let blockedWords = $state("");
  let securityData = $state<{ visits: Array<Record<string, unknown>>; bans: Array<Record<string, unknown>> }>({ visits: [], bans: [] });
  let banIp = $state("");
  let banReason = $state("");
  let postDraft = $state<Post | null>(null);
  let editingPostSlug = $state<string | null>(null);
  let photoDraft = $state({
    id: "",
    url: "",
    description: "",
    aspectRatio: "1",
    album: "",
    tags: "",
    musicTitle: "",
    musicArtist: "",
    musicArtwork: "",
    musicVideoId: "",
    musicUrl: "",
    musicStart: "0",
  });
  let albumDraft = $state({ slug: "", name: "", coverPhotoId: "" });
  let showAlbumForm = $state(false);
  let showPhotoForm = $state(false);
  let musicSearchQuery = $state("");
  let musicResults = $state<MusicTrack[]>([]);
  let musicSearchBusy = $state(false);

  onMount(() => {
    void checkAuth();
  });

  async function checkAuth() {
    checking = true;
    try {
      const response = await fetch("/api/auth/status");
      if (!response.ok) throw new Error(`Authentication check returned ${response.status}`);
      const data = await response.json();
      authenticated = Boolean(data.authenticated);
      csrfToken = data.csrfToken || "";
      if (authenticated) await loadTab(activeTab);
    } catch (error) {
      console.error("Could not check admin session:", error);
      loginError = "Admin access is temporarily unavailable.";
    } finally {
      checking = false;
    }
  }

  async function api(path: string, method = "GET", body?: unknown) {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET") headers["x-csrf-token"] = csrfToken;
    const response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    if (!response.ok) throw new Error(data.error || `Request returned ${response.status}`);
    return data;
  }

  async function login(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    loginError = "";
    try {
      await api("/api/auth/login", "POST", { username, password, token: turnstileToken });
      password = "";
      turnstileToken = "";
      await checkAuth();
    } catch (error) {
      loginError = error instanceof Error ? error.message : "Sign-in failed.";
    } finally {
      busy = false;
    }
  }

  async function logout() {
    busy = true;
    try {
      await api("/api/auth/logout", "POST", {});
      authenticated = false;
      csrfToken = "";
      posts = [];
      photos = [];
      notice = "Signed out.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not sign out.";
    } finally {
      busy = false;
    }
  }

  async function loadTab(tab: Tab) {
    notice = "";
    try {
      if (tab === "writing") {
        const data = await api("/api/blog");
        posts = data.posts || [];
      } else if (tab === "photos") {
        const [photoData, albumData] = await Promise.all([api("/api/photos"), api("/api/albums")]);
        photos = photoData.photos || [];
        albums = albumData.albums || [];
      } else if (tab === "community") {
        community = await api("/api/admin/community");
      } else {
        const [statusData, badgeData, moderation, security] = await Promise.all([
          api("/api/admin/status"),
          api("/api/admin/badges"),
          api("/api/admin/moderation"),
          api("/api/admin/security"),
        ]);
        systemStatus = statusData.status || {};
        badgesJson = JSON.stringify(badgeData.badges || [], null, 2);
        blockedUsernames = (moderation.blockedUsernames || []).join("\n");
        blockedWords = (moderation.blockedWords || []).join("\n");
        securityData = { visits: security.visits || [], bans: security.bans || [] };
      }
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not load this section.";
    }
  }

  async function selectTab(tab: Tab) {
    activeTab = tab;
    await loadTab(tab);
  }

  function editPost(post?: Post) {
    editingPostSlug = post?.slug || null;
    postDraft = post ? { ...post, tags: [...(post.tags || [])] } : {
      slug: "", title: "", description: "", content: "", published: false, tags: [], createdAt: Date.now(),
    };
  }

  async function savePost(event: SubmitEvent) {
    event.preventDefault();
    const draft = postDraft;
    if (!draft) return;
    busy = true;
    try {
      if (!draft.slug || (editingPostSlug && draft.slug !== editingPostSlug)) {
        throw new Error("The post slug cannot be changed while editing.");
      }
      if (!editingPostSlug && posts.some((post) => post.slug === draft.slug)) {
        throw new Error("That slug already exists.");
      }
      if (editingPostSlug) {
        await api(`/api/blog/${encodeURIComponent(editingPostSlug)}`, "PUT", draft);
      } else {
        await api("/api/blog", "POST", draft);
      }
      postDraft = null;
      editingPostSlug = null;
      await loadTab("writing");
      notice = "Post saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not save post.";
    } finally {
      busy = false;
    }
  }

  async function removePost(post: Post) {
    if (!confirm(`Delete “${post.title}”? This also removes its comments and likes.`)) return;
    try {
      await api(`/api/blog/${encodeURIComponent(post.slug)}`, "DELETE", {});
      await loadTab("writing");
      notice = "Post deleted.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not delete post.";
    }
  }

  function editPhoto(photo?: Photo) {
    showPhotoForm = true;
    musicResults = [];
    photoDraft = {
      id: photo?.id || "",
      url: photo?.url || "",
      description: photo?.description || "",
      aspectRatio: String(photo?.aspectRatio || 1),
      album: photo?.album || "",
      tags: (photo?.tags || []).join(", "),
      musicTitle: photo?.music?.title || "",
      musicArtist: photo?.music?.artist || "",
      musicArtwork: photo?.music?.artworkUrl || "",
      musicVideoId: photo?.music?.videoId || "",
      musicUrl: photo?.music?.sourceUrl || "",
      musicStart: String(photo?.music?.startMs || 0),
    };
  }

  async function searchPhotoMusic() {
    const query = musicSearchQuery.trim();
    if (!query || query.length > 120 || musicSearchBusy) return;
    musicSearchBusy = true;
    notice = "";
    try {
      const response = await fetch(`/api/music-search?q=${encodeURIComponent(query)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Search returned ${response.status}`);
      musicResults = data.tracks || [];
      if (!musicResults.length) notice = "No matching tracks.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Music search failed.";
    } finally {
      musicSearchBusy = false;
    }
  }

  function choosePhotoTrack(track: MusicTrack) {
    photoDraft.musicVideoId = track.videoId;
    photoDraft.musicTitle = track.title;
    photoDraft.musicArtist = track.artist;
    photoDraft.musicArtwork = track.thumbnail;
    photoDraft.musicUrl = `https://www.youtube.com/watch?v=${track.videoId}`;
    musicResults = [];
  }

  function previewPhotoTrack() {
    if (!photoDraft.musicVideoId) return;
    const track: MusicTrack = {
      videoId: photoDraft.musicVideoId,
      title: photoDraft.musicTitle,
      artist: photoDraft.musicArtist,
      thumbnail: photoDraft.musicArtwork,
      duration: "",
    };
    window.dispatchEvent(new CustomEvent("site:admin-preview-track", {
      detail: { track, startMs: Number(photoDraft.musicStart) || 0 },
    }));
  }

  async function savePhoto(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    try {
      const hasMusic = photoDraft.musicTitle.trim() && photoDraft.musicArtist.trim();
      await api("/api/photos", "POST", {
        id: photoDraft.id || undefined,
        url: photoDraft.url,
        description: photoDraft.description,
        aspectRatio: Number(photoDraft.aspectRatio),
        album: photoDraft.album || undefined,
        tags: photoDraft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        music: hasMusic ? {
          videoId: photoDraft.musicVideoId || undefined,
          title: photoDraft.musicTitle,
          artist: photoDraft.musicArtist,
          artworkUrl: photoDraft.musicArtwork,
          sourceUrl: photoDraft.musicUrl,
          startMs: Number(photoDraft.musicStart) || 0,
        } : null,
      });
      photoDraft = { id: "", url: "", description: "", aspectRatio: "1", album: "", tags: "", musicTitle: "", musicArtist: "", musicArtwork: "", musicVideoId: "", musicUrl: "", musicStart: "0" };
      musicResults = [];
      showPhotoForm = false;
      await loadTab("photos");
      notice = "Photograph saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not save photograph.";
    } finally {
      busy = false;
    }
  }

  async function uploadPhoto(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    busy = true;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const data = await api("/api/blog/upload", "POST", {
        fileName: file.name,
        fileType: file.type || "application/octet-stream",
        fileContent: btoa(binary),
      });
      photoDraft.url = data.url;
      notice = "Upload complete. Add details and save the photo.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Upload failed.";
    } finally {
      input.value = "";
      busy = false;
    }
  }

  async function removePhoto(photo: Photo) {
    if (!confirm("Delete this photograph?")) return;
    try {
      await api("/api/photos", "DELETE", { id: photo.id });
      await loadTab("photos");
      notice = "Photograph deleted.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not delete photograph.";
    }
  }

  function editAlbum(album?: Album) {
    showAlbumForm = true;
    albumDraft = { slug: album?.slug || "", name: album?.name || "", coverPhotoId: album?.coverPhotoId || "" };
  }

  function cancelAlbum() {
    showAlbumForm = false;
    albumDraft = { slug: "", name: "", coverPhotoId: "" };
  }

  async function saveAlbum(event: SubmitEvent) {
    event.preventDefault();
    try {
      await api("/api/albums", "POST", { ...albumDraft, coverPhotoId: albumDraft.coverPhotoId || undefined });
      cancelAlbum();
      await loadTab("photos");
      notice = "Album saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not save album.";
    }
  }

  async function removeAlbum(album: Album) {
    if (!confirm(`Delete album “${album.name}”? Photographs will remain unassigned.`)) return;
    try {
      await api("/api/albums", "DELETE", { slug: album.slug });
      await loadTab("photos");
      notice = "Album deleted.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not delete album.";
    }
  }

  async function saveBadges() {
    try {
      const badges = JSON.parse(badgesJson);
      await api("/api/admin/badges", "POST", { badges });
      notice = "Badges saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Badge JSON is invalid.";
    }
  }

  async function saveModeration() {
    try {
      await api("/api/admin/moderation", "POST", {
        blockedUsernames: blockedUsernames.split("\n").map((item) => item.trim()).filter(Boolean),
        blockedWords: blockedWords.split("\n").map((item) => item.trim()).filter(Boolean),
      });
      notice = "Moderation settings saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not save moderation settings.";
    }
  }

  async function saveBan(event: SubmitEvent) {
    event.preventDefault();
    try {
      await api("/api/admin/security", "POST", { ip: banIp, reason: banReason });
      banIp = "";
      banReason = "";
      await loadTab("settings");
      notice = "IP ban saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not add IP ban.";
    }
  }

  async function pruneSecurityLogs() {
    if (!confirm("Remove visitor logs older than 30 days?")) return;
    try {
      const result = await api("/api/admin/security", "DELETE", { pruneExpired: true });
      await loadTab("settings");
      notice = `Removed ${Number(result.deleted) || 0} expired visitor logs.`;
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not prune visitor logs.";
    }
  }

  async function removeCommunity(kind: "guestbook" | "comment", entry: Record<string, unknown>) {
    const label = kind === "guestbook" ? "entry" : "comment";
    if (!confirm(`Delete this ${label}?`)) return;
    try {
      await api("/api/admin/community", "DELETE", { kind, id: entry.id, slug: entry.slug });
      await loadTab("community");
      notice = `${label[0].toUpperCase()}${label.slice(1)} deleted.`;
    } catch (error) {
      notice = error instanceof Error ? error.message : `Could not delete ${label}.`;
    }
  }
</script>

<svelte:head>
  <title>Admin — Abyan</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<section class="page-intro admin-intro">
  <p class="eyebrow">Private workspace</p>
  <h1>Admin</h1>
  <p class="intro-copy">A quiet place to manage writing, photographs, and site settings.</p>
</section>

{#if checking}
  <p class="muted">Checking session…</p>
{:else if !authenticated}
  <form class="admin-login" onsubmit={login}>
    <label for="username">Username</label>
    <input id="username" autocomplete="username" bind:value={username} required />
    <label for="password">Password</label>
    <input id="password" type="password" autocomplete="current-password" bind:value={password} required />
    <TurnstileWidget onToken={(token) => (turnstileToken = token)} />
    {#if loginError}<p class="form-message" role="alert">{loginError}</p>{/if}
    <button class="text-button" disabled={busy || !turnstileToken}>Sign in ↗</button>
  </form>
{:else}
  <div class="admin-toolbar">
    <nav aria-label="Admin sections">
      {#each [["writing", "Writing"], ["photos", "Photos"], ["community", "Community"], ["settings", "Settings"]] as [key, label]}
        <button class={activeTab === key ? "active-tab" : ""} aria-pressed={activeTab === key} onclick={() => selectTab(key as Tab)}>{label}</button>
      {/each}
    </nav>
    <button class="quiet-action" onclick={logout} disabled={busy}>Sign out</button>
  </div>
  {#if notice}<p class="admin-notice" role="status">{notice}</p>{/if}

  {#if activeTab === "writing"}
    <div class="admin-section-heading"><h2>Writing</h2><button class="text-button" onclick={() => editPost()}>New post +</button></div>
    {#if postDraft}
      <form class="edit-form" onsubmit={savePost}>
        <label>Title<input bind:value={postDraft.title} required /></label>
        <label>Slug<input bind:value={postDraft.slug} pattern="[a-z0-9-]+" required disabled={editingPostSlug !== null} /></label>
        <label>Description<input bind:value={postDraft.description} /></label>
        <label>Cover image URL<input bind:value={postDraft.coverImage} /></label>
        <label>Tags, separated by commas<input value={(postDraft.tags || []).join(", ")} oninput={(event) => (postDraft!.tags = event.currentTarget.value.split(",").map((tag) => tag.trim()).filter(Boolean))} /></label>
        <label>Markdown<textarea class="large-field" bind:value={postDraft.content} required></textarea></label>
        <label class="check-row"><input type="checkbox" bind:checked={postDraft.published} /> Published</label>
        <div class="button-row"><button class="text-button" disabled={busy}>Save post</button><button type="button" class="quiet-action" onclick={() => { postDraft = null; editingPostSlug = null; }}>Cancel</button></div>
      </form>
    {/if}
    <div class="admin-list">
      {#each posts as post}
        <article><div><h3>{post.title}</h3><p class="muted">{post.published ? "Published" : "Draft"} · /blog/{post.slug}</p></div><div><button class="quiet-action" onclick={() => editPost(post)}>Edit</button><button class="quiet-action danger" onclick={() => removePost(post)}>Delete</button></div></article>
      {:else}<p class="muted">No posts yet.</p>{/each}
    </div>
  {:else if activeTab === "photos"}
    <div class="admin-section-heading"><h2>Photographs</h2><button class="text-button" onclick={() => editPhoto()}>Add photo +</button></div>
    {#if showPhotoForm || !photos.length}
      <form class="edit-form" onsubmit={savePhoto}>
        <label>Upload image<input type="file" accept="image/*" onchange={uploadPhoto} /></label>
        <label>Image URL<input bind:value={photoDraft.url} required /></label>
        <label>Description<input bind:value={photoDraft.description} /></label>
        <label>Aspect ratio<input type="number" min="0.4" max="4" step="0.01" bind:value={photoDraft.aspectRatio} /></label>
        <label>Album<select bind:value={photoDraft.album}><option value="">Unassigned</option>{#each albums as album}<option value={album.name}>{album.name}</option>{/each}</select></label>
        <label>Tags<input bind:value={photoDraft.tags} placeholder="city, night, travel" /></label>
        <p class="eyebrow">Photo music</p>
        <div class="music-admin-search">
          <label>Search YouTube Music<input bind:value={musicSearchQuery} maxlength="120" placeholder="Song or artist" onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchPhotoMusic(); } }} /></label>
          <div class="button-row"><button type="button" class="quiet-action" onclick={searchPhotoMusic} disabled={musicSearchBusy || !musicSearchQuery.trim()}>{musicSearchBusy ? "Searching…" : "Search tracks"}</button>{#if photoDraft.musicVideoId}<button type="button" class="quiet-action" onclick={previewPhotoTrack}>Preview selected</button>{/if}</div>
          {#each musicResults as track (track.videoId)}
            <button type="button" class="music-result" onclick={() => choosePhotoTrack(track)}>
              <img src={track.thumbnail} alt="" />
              <span><strong>{track.title}</strong><small>{track.artist} · {track.duration}</small></span>
              <span>Use</span>
            </button>
          {/each}
        </div>
        <label>Track title<input bind:value={photoDraft.musicTitle} /></label>
        <label>Artist<input bind:value={photoDraft.musicArtist} /></label>
        <label>Artwork URL<input bind:value={photoDraft.musicArtwork} /></label>
        <label>Track URL<input bind:value={photoDraft.musicUrl} /></label>
        <label>Start position (ms)<input type="number" min="0" bind:value={photoDraft.musicStart} /></label>
        <div class="button-row"><button class="text-button" disabled={busy}>Save photo</button><button type="button" class="quiet-action" onclick={() => { showPhotoForm = false; musicResults = []; }}>Cancel</button></div>
      </form>
    {/if}
    <div class="admin-section-heading album-heading"><h2>Albums</h2><button class="text-button" onclick={() => editAlbum()}>New album +</button></div>
    {#if showAlbumForm}
      <form class="edit-form compact-form" onsubmit={saveAlbum}>
        <label>Album name<input bind:value={albumDraft.name} required /></label>
        <label>Cover<select bind:value={albumDraft.coverPhotoId}><option value="">First photo</option>{#each photos.filter((photo) => photo.album === albumDraft.name || photo.album === albums.find((item) => item.slug === albumDraft.slug)?.name) as photo}<option value={photo.id}>{photo.description || photo.id}</option>{/each}</select></label>
        <div class="button-row"><button class="text-button">Save album</button><button type="button" class="quiet-action" onclick={cancelAlbum}>Cancel</button></div>
      </form>
    {/if}
    <div class="admin-list">
      {#each albums as album}
        <article><div><h3>{album.name}</h3><p class="muted">{photos.filter((photo) => photo.album === album.name).length} photographs · {album.slug}</p></div><div><button class="quiet-action" onclick={() => editAlbum(album)}>Edit</button><button class="quiet-action danger" onclick={() => removeAlbum(album)}>Delete</button></div></article>
      {/each}
    </div>
    <div class="admin-list photo-admin-list">
      {#each photos as photo}
        <article><img src={photo.url} alt="" /><div><h3>{photo.description || "Untitled photograph"}</h3><p class="muted">{photo.album || "Unassigned"}{#if photo.music} · ♫ {photo.music.title}{/if}</p></div><div><button class="quiet-action" onclick={() => editPhoto(photo)}>Edit</button><button class="quiet-action danger" onclick={() => removePhoto(photo)}>Delete</button></div></article>
      {/each}
    </div>
  {:else if activeTab === "community"}
    <div class="admin-section-heading"><h2>Community</h2><p class="muted">Guestbook entries and blog comments</p></div>
    <div class="admin-list">
      {#each community.entries as entry}
        <article><div><h3>{String(entry.name || "Guest")}</h3><p>{String(entry.message || "")}</p></div><button class="quiet-action danger" onclick={() => removeCommunity("guestbook", entry)}>Delete</button></article>
      {/each}
      {#each community.comments as entry}
        <article><div><h3>{String(entry.username || "Visitor")} · {String(entry.title || "")}</h3><p>{String(entry.content || "")}</p></div><button class="quiet-action danger" onclick={() => removeCommunity("comment", entry)}>Delete</button></article>
      {/each}
    </div>
  {:else}
    <section class="settings-section">
      <div class="admin-section-heading"><h2>Services</h2><button class="quiet-action" onclick={() => loadTab("settings")}>Refresh</button></div>
      <pre>{JSON.stringify(systemStatus, null, 2)}</pre>
    </section>
    <section class="settings-section">
      <h2>Badges</h2>
      <label>Badge records<textarea class="large-field" bind:value={badgesJson}></textarea></label>
      <button class="text-button" onclick={saveBadges}>Save badges</button>
    </section>
    <section class="settings-section">
      <h2>Moderation rules</h2>
      <label>Blocked usernames, one per line<textarea bind:value={blockedUsernames}></textarea></label>
      <label>Blocked words, one per line<textarea bind:value={blockedWords}></textarea></label>
      <button class="text-button" onclick={saveModeration}>Save rules</button>
    </section>
    <section class="settings-section">
      <div class="admin-section-heading"><h2>Visitor security</h2><button class="quiet-action" onclick={pruneSecurityLogs}>Prune expired logs</button></div>
      <form class="ban-form" onsubmit={saveBan}>
        <label>IP address<input bind:value={banIp} required /></label>
        <label>Reason<input bind:value={banReason} /></label>
        <button class="text-button">Add ban</button>
      </form>
      <div class="admin-list">
        {#each securityData.bans as ban}
          <article><div><h3>{String(ban.ip)}</h3><p class="muted">{String(ban.reason || "No reason")}</p></div><button class="quiet-action" onclick={async () => { await api("/api/admin/security", "DELETE", { ip: ban.ip }); await loadTab("settings"); }}>Remove</button></article>
        {/each}
      </div>
      <details><summary>Recent visits ({securityData.visits.length})</summary><pre>{JSON.stringify(securityData.visits.slice(0, 20), null, 2)}</pre></details>
    </section>
  {/if}
{/if}

<style>
  .admin-intro { padding-bottom: 30px; }
  .admin-login { display: grid; width: min(100%, 390px); gap: 10px; }
  .admin-login label, .edit-form label, .settings-section label, .ban-form label { display: grid; gap: 6px; color: var(--muted); font-size: 12px; }
  input, textarea, select { width: 100%; padding: 10px; border: 1px solid var(--line); border-radius: 2px; background: #101010; color: var(--ink); }
  .admin-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 14px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .admin-toolbar nav { display: flex; flex-wrap: wrap; gap: 16px; }
  .admin-toolbar button, .quiet-action { padding: 7px 0; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .admin-toolbar button.active-tab { color: var(--ink); text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 6px; }
  .admin-notice, .form-message { margin: 15px 0; color: var(--accent); font-size: 12px; }
  .admin-section-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 15px; margin: 26px 0 16px; }
  .admin-section-heading p { margin: 0; font-size: 11px; }
  .text-button { padding: 8px 0; border: 0; background: none; color: var(--accent); cursor: pointer; font-size: 12px; }
  .danger { color: #ce8c83 !important; }
  .edit-form { display: grid; gap: 13px; padding: 20px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .edit-form textarea { min-height: 75px; resize: vertical; }
  .edit-form textarea.large-field { min-height: 270px; font-family: ui-monospace, monospace; font-size: 12px; line-height: 1.6; }
  .check-row { display: flex !important; align-items: center; gap: 8px !important; }
  .check-row input { width: auto; }
  .button-row { display: flex; align-items: center; gap: 18px; }
  .admin-list article { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 15px 0; border-top: 1px solid var(--line); }
  .admin-list h3 { margin: 0 0 4px; font-size: 13px; }
  .admin-list p { margin: 0; color: #b7b6b2; font-size: 12px; line-height: 1.5; }
  .admin-list .muted { color: var(--muted); }
  .admin-list article > div:last-child { display: flex; flex: 0 0 auto; gap: 12px; }
  .photo-admin-list article > img { width: 58px; height: 48px; object-fit: cover; background: #171717; }
  .album-heading { padding-top: 20px; border-top: 1px solid var(--line); }
  .compact-form { margin-bottom: 20px; }
  .music-admin-search { display: grid; gap: 8px; padding: 8px 0; }
  .music-result { display: flex; align-items: center; gap: 10px; padding: 8px 0; border: 0; border-top: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; text-align: left; }
  .music-result img { width: 36px; height: 36px; object-fit: cover; }
  .music-result span:nth-child(2) { display: grid; flex: 1; min-width: 0; gap: 3px; }
  .music-result strong { overflow: hidden; font-size: 12px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
  .music-result small { color: var(--muted); font-size: 10px; }
  .settings-section { padding: 24px 0; border-top: 1px solid var(--line); }
  .settings-section h2 { margin-bottom: 14px; }
  .settings-section label + label { margin-top: 14px; }
  .settings-section textarea { min-height: 90px; margin-top: 6px; }
  pre { max-height: 280px; overflow: auto; padding: 12px; border: 1px solid var(--line); color: var(--muted); font-size: 11px; }
  .ban-form { display: grid; grid-template-columns: 1fr 1fr auto; align-items: end; gap: 12px; }
  details { margin-top: 20px; color: var(--muted); font-size: 12px; }
  summary { cursor: pointer; }
  @media (max-width: 600px) {
    .admin-toolbar { align-items: start; }
    .admin-toolbar nav { gap: 8px 14px; }
    .admin-list article { align-items: start; }
    .photo-admin-list article { flex-wrap: wrap; }
    .ban-form { grid-template-columns: 1fr; }
  }
</style>
