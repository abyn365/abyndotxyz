<script lang="ts">
  import { onMount } from "svelte";
  import TurnstileWidget from "#lib/TurnstileWidget.svelte";
  import { encodeBase64 } from "#lib/file-base64";
  import { getImageUploadError, IMAGE_UPLOAD_ACCEPT } from "#lib/image-upload";

  type Tab = "writing" | "photos" | "files" | "community" | "settings";
  interface Post {
    slug: string;
    title: string;
    description: string;
    content: string;
    coverImage?: string;
    published: boolean;
    tags?: string[];
    translations?: { id?: { title?: string; description?: string; content?: string } };
    createdAt: number;
  }
  interface PostDraft extends Post {
    translations: { id: { title: string; description: string; content: string } };
  }
  interface Photo {
    id: string;
    url: string;
    title?: string;
    location?: string;
    description: string;
    aspectRatio: number;
    album?: string;
    tags?: string[];
    createdAt?: number;
    takenAt?: number;
  }
  interface Album { slug: string; name: string; coverPhotoId?: string }
  interface Badge {
    id: string;
    title: string;
    imageUrl: string;
    linkUrl?: string;
    size: "88x31" | "80x15";
    order: number;
  }
  interface ServiceStatus {
    status?: string;
    latency?: number;
    details?: string;
  }
  interface UploadResult {
    fileName: string;
    status: "queued" | "uploading" | "uploaded" | "failed" | "rejected";
    url?: string;
    error?: string;
    useUrl: (url: string) => void;
  }
  interface MiscUploadResult {
    fileName: string;
    status: "queued" | "uploading" | "uploaded" | "failed";
    key?: string;
    url?: string;
    error?: string;
  }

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
  let systemStatus = $state<Record<string, ServiceStatus>>({});
  let badges = $state<Badge[]>([]);
  let blockedUsernames = $state("");
  let blockedWords = $state("");
  let securityData = $state<{ visits: Array<Record<string, unknown>>; bans: Array<Record<string, unknown>> }>({ visits: [], bans: [] });
  let banIp = $state("");
  let banReason = $state("");
  let postDraft = $state<PostDraft | null>(null);
  let editingPostSlug = $state<string | null>(null);
  let photoDraft = $state({
    id: "",
    url: "",
    title: "",
    location: "",
    description: "",
    aspectRatio: "1",
    album: "",
    tags: "",
    date: "",
  });
  let albumDraft = $state({ slug: "", name: "", coverPhotoId: "" });
  let showAlbumForm = $state(false);
  let showPhotoForm = $state(false);
  let uploaderDragging = $state(false);
  let uploaderResults = $state<UploadResult[]>([]);
  let miscUploadResults = $state<MiscUploadResult[]>([]);
  let miscUploadTarget = $state<"r2" | "huggingface">("r2");
  let huggingFaceConfigured = $state(false);
  let uploadValidCount = $derived(uploaderResults.filter((result) => result.status !== "rejected").length);
  let uploadCompletedCount = $derived(uploaderResults.filter((result) => ["uploaded", "failed"].includes(result.status)).length);

  function dateInputValue(timestamp = Date.now()): string {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function dateInputTimestamp(value: string): number {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day, 12).getTime();
  }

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
      } else if (tab === "files") {
        const data = await api("/api/admin/misc-upload");
        huggingFaceConfigured = Boolean(data.huggingFaceConfigured);
      } else {
        const [statusData, badgeData, moderation, security] = await Promise.all([
          api("/api/admin/status"),
          api("/api/admin/badges"),
          api("/api/admin/moderation"),
          api("/api/admin/security"),
        ]);
        systemStatus = statusData.status || {};
        badges = badgeData.badges || [];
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
    postDraft = {
      slug: post?.slug || "",
      title: post?.title || "",
      description: post?.description || "",
      content: post?.content || "",
      coverImage: post?.coverImage,
      published: post?.published || false,
      tags: [...(post?.tags || [])],
      translations: {
        id: {
          title: post?.translations?.id?.title || "",
          description: post?.translations?.id?.description || "",
          content: post?.translations?.id?.content || "",
        },
      },
      createdAt: post?.createdAt || Date.now(),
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
    photoDraft = {
      id: photo?.id || "",
      url: photo?.url || "",
      title: photo?.title || "",
      location: photo?.location || "",
      description: photo?.description || "",
      aspectRatio: String(photo?.aspectRatio || 1),
      album: photo?.album || "",
      tags: (photo?.tags || []).join(", "),
      date: dateInputValue(photo?.takenAt || photo?.createdAt || Date.now()),
    };
  }

  async function savePhoto(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    try {
      await api("/api/photos", "POST", {
        id: photoDraft.id || undefined,
        url: photoDraft.url,
        title: photoDraft.title,
        location: photoDraft.location,
        description: photoDraft.description,
        aspectRatio: Number(photoDraft.aspectRatio),
        album: photoDraft.album || undefined,
        tags: photoDraft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        takenAt: dateInputTimestamp(photoDraft.date),
      });
      photoDraft = { id: "", url: "", title: "", location: "", description: "", aspectRatio: "1", album: "", tags: "", date: "" };
      showPhotoForm = false;
      await loadTab("photos");
      notice = "Photograph saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not save photograph.";
    } finally {
      busy = false;
    }
  }

  async function uploadImageFiles(files: File[], onUploaded: (url: string) => void) {
    if (busy) {
      notice = "Wait for the current action to finish before uploading.";
      return;
    }
    if (!files.length) return;

    uploaderResults = files.map((file): UploadResult => {
      const error = getImageUploadError(file);
      return {
        fileName: file.name,
        status: error ? "rejected" : "queued",
        error: error || undefined,
        useUrl: onUploaded,
      };
    });
    const validFiles = files.filter((file) => !getImageUploadError(file));
    if (!validFiles.length) {
      notice = "No valid images were selected.";
      return;
    }

    let completed = 0;
    let firstUploadedUrl = "";
    busy = true;
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const result = uploaderResults[index];
        if (!file || !result || result.status !== "queued") continue;

        result.status = "uploading";
        notice = `Uploading ${completed + 1} of ${validFiles.length}: ${file.name}`;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const data = await api("/api/blog/upload", "POST", {
            fileName: file.name,
            fileType: file.type,
            fileContent: encodeBase64(bytes),
          });
          if (typeof data.url !== "string" || !data.url) {
            throw new Error("The upload did not return a file URL.");
          }
          result.status = "uploaded";
          result.url = data.url;
          if (!firstUploadedUrl) firstUploadedUrl = data.url;
        } catch (error) {
          result.status = "failed";
          result.error = error instanceof Error ? error.message : "Upload failed.";
        }
        completed += 1;
      }

      if (firstUploadedUrl) onUploaded(firstUploadedUrl);
      const successful = uploaderResults.filter((result) => result.status === "uploaded").length;
      const failed = validFiles.length - successful;
      notice = failed
        ? `Uploaded ${successful} of ${validFiles.length}; review failed files below.`
        : `Uploaded ${successful} image${successful === 1 ? "" : "s"} to Cloudflare R2.`;
    } finally {
      busy = false;
    }
  }

  function uploadImagesFromInput(event: Event, onUploaded: (url: string) => void) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (!files.length) return;
    void uploadImageFiles(files, onUploaded).finally(() => {
      input.value = "";
    });
  }

  function onUploaderDragOver(event: DragEvent) {
    event.preventDefault();
    if (!busy) uploaderDragging = true;
  }

  function onUploaderDragLeave(event: DragEvent) {
    const target = event.currentTarget;
    if (target instanceof HTMLElement && !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) {
      uploaderDragging = false;
    }
  }

  function onUploaderDrop(event: DragEvent, onUploaded: (url: string) => void) {
    event.preventDefault();
    uploaderDragging = false;
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length) void uploadImageFiles(files, onUploaded);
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
      await api("/api/admin/badges", "POST", { badges });
      notice = "Badges saved.";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Could not save badges.";
    }
  }

  function addBadge() {
    badges = [...badges, { id: "", title: "", imageUrl: "", linkUrl: "", size: "88x31", order: badges.length }];
  }

  function removeBadge(index: number) {
    badges = badges.filter((_, itemIndex) => itemIndex !== index);
  }

  async function uploadMiscFiles(files: File[]) {
    if (busy) {
      notice = "Wait for the current action to finish before uploading.";
      return;
    }
    if (!files.length) return;
    miscUploadResults = files.map((file) => ({
      fileName: file.name,
      status: file.size > 25 * 1024 * 1024 || !file.size ? "failed" : "queued",
      error: file.size > 25 * 1024 * 1024 ? "Files must be 25 MB or smaller." : !file.size ? "Choose a non-empty file." : undefined,
    }));
    busy = true;
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const result = miscUploadResults[index];
        if (!file || !result || result.status !== "queued") continue;
        result.status = "uploading";
        try {
          const data = await api("/api/admin/misc-upload", "POST", {
            target: miscUploadTarget,
            fileName: file.name,
            fileType: file.type || "application/octet-stream",
            fileContent: encodeBase64(new Uint8Array(await file.arrayBuffer())),
          });
          result.status = "uploaded";
          result.key = data.key;
          result.url = data.url;
        } catch (error) {
          result.status = "failed";
          result.error = error instanceof Error ? error.message : "Upload failed.";
        }
      }
      const succeeded = miscUploadResults.filter((result) => result.status === "uploaded").length;
      const failed = miscUploadResults.length - succeeded;
      notice = failed
        ? `Uploaded ${succeeded} of ${miscUploadResults.length} files; review failures below.`
        : `Uploaded ${succeeded} file${succeeded === 1 ? "" : "s"}.`;
    } finally {
      busy = false;
    }
  }

  function uploadMiscFilesFromInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    void uploadMiscFiles(files).finally(() => {
      input.value = "";
    });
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
      {#each [["writing", "Writing"], ["photos", "Photos"], ["files", "Files"], ["community", "Community"], ["settings", "Settings"]] as [key, label]}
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
        <label
          class={uploaderDragging ? "cloud-uploader dragging" : "cloud-uploader"}
          ondragover={onUploaderDragOver}
          ondragleave={onUploaderDragLeave}
          ondrop={(event) => onUploaderDrop(event, (url) => { if (postDraft) postDraft.coverImage = url; })}
        >
          <strong>Upload cover image to Cloudflare R2</strong>
          <span>Drop an image or choose a file · up to 20 MB</span>
          <input type="file" accept={IMAGE_UPLOAD_ACCEPT} multiple disabled={busy} onchange={(event) => uploadImagesFromInput(event, (url) => { if (postDraft) postDraft.coverImage = url; })} />
        </label>
        {#if uploaderResults.length}
          <div class="upload-results" aria-live="polite">
            {#if busy}<progress value={uploadCompletedCount} max={uploadValidCount}></progress>{/if}
            {#each uploaderResults as result, index (index)}
              <div class="upload-result">
                <span>{result.fileName}</span>
                {#if result.status === "uploading"}<small>Uploading…</small>
                {:else if result.error}<small class="upload-error">{result.error}</small>
                {:else if result.url}<button type="button" class="quiet-action" disabled={busy} onclick={() => result.url && result.useUrl(result.url)}>Use URL</button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
        <label>Cover image URL<input bind:value={postDraft.coverImage} /></label>
        {#if postDraft.coverImage}<div class="upload-preview"><img src={postDraft.coverImage} alt="Cover preview" /><span>Cover image ready</span></div>{/if}
        <label>Tags, separated by commas<input value={(postDraft.tags || []).join(", ")} oninput={(event) => (postDraft!.tags = event.currentTarget.value.split(",").map((tag) => tag.trim()).filter(Boolean))} /></label>
        <label>Markdown<textarea class="large-field" bind:value={postDraft.content} required></textarea></label>
        <details class="translation-fields">
          <summary>Indonesian translation (optional)</summary>
          <label>Title in Indonesian<input bind:value={postDraft.translations.id.title} /></label>
          <label>Description in Indonesian<input bind:value={postDraft.translations.id.description} /></label>
          <label>Markdown in Indonesian<textarea class="large-field" bind:value={postDraft.translations.id.content}></textarea></label>
        </details>
        <label class="check-row"><input type="checkbox" bind:checked={postDraft.published} /> Published</label>
        <div class="button-row"><button class="text-button" disabled={busy}>Save post</button><button type="button" class="quiet-action" disabled={busy} onclick={() => { postDraft = null; editingPostSlug = null; }}>Cancel</button></div>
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
        <label
          class={uploaderDragging ? "cloud-uploader dragging" : "cloud-uploader"}
          ondragover={onUploaderDragOver}
          ondragleave={onUploaderDragLeave}
          ondrop={(event) => onUploaderDrop(event, (url) => (photoDraft.url = url))}
        >
          <strong>Upload photograph to Cloudflare R2</strong>
          <span>Drop an image or choose a file · up to 20 MB</span>
          <input type="file" accept={IMAGE_UPLOAD_ACCEPT} multiple disabled={busy} onchange={(event) => uploadImagesFromInput(event, (url) => (photoDraft.url = url))} />
        </label>
        {#if uploaderResults.length}
          <div class="upload-results" aria-live="polite">
            {#if busy}<progress value={uploadCompletedCount} max={uploadValidCount}></progress>{/if}
            {#each uploaderResults as result, index (index)}
              <div class="upload-result">
                <span>{result.fileName}</span>
                {#if result.status === "uploading"}<small>Uploading…</small>
                {:else if result.error}<small class="upload-error">{result.error}</small>
                {:else if result.url}<button type="button" class="quiet-action" disabled={busy} onclick={() => result.url && result.useUrl(result.url)}>Use URL</button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
        <label>Image URL<input bind:value={photoDraft.url} required /></label>
        {#if photoDraft.url}<div class="upload-preview"><img src={photoDraft.url} alt="Photograph preview" /><span>Image ready</span></div>{/if}
        <label>Title<input bind:value={photoDraft.title} placeholder="A short name for this photograph" /></label>
        <div class="photo-metadata-fields">
          <label>Location<input bind:value={photoDraft.location} placeholder="City, country" /></label>
          <label>Date photographed<input type="date" bind:value={photoDraft.date} required /></label>
        </div>
        <label>Description<textarea bind:value={photoDraft.description} placeholder="What is happening in the photograph?"></textarea></label>
        <label>Aspect ratio<input type="number" min="0.4" max="4" step="0.001" bind:value={photoDraft.aspectRatio} /></label>
        <label>Album<select bind:value={photoDraft.album}><option value="">Unassigned</option>{#each albums as album}<option value={album.name}>{album.name}</option>{/each}</select></label>
        <label>Tags<input bind:value={photoDraft.tags} placeholder="city, night, travel" /></label>
        <div class="button-row"><button class="text-button" disabled={busy}>Save photo</button><button type="button" class="quiet-action" disabled={busy} onclick={() => { showPhotoForm = false; }}>Cancel</button></div>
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
        <article><img src={photo.url} alt="" /><div><h3>{photo.title || photo.description || "Untitled photograph"}</h3><p class="muted">{[photo.location, photo.album || "Unassigned", new Date(photo.takenAt || photo.createdAt || Date.now()).toLocaleDateString()].filter(Boolean).join(" · ")}</p></div><div><button class="quiet-action" onclick={() => editPhoto(photo)}>Edit</button><button class="quiet-action danger" onclick={() => removePhoto(photo)}>Delete</button></div></article>
      {/each}
    </div>
  {:else if activeTab === "files"}
    <div class="admin-section-heading"><div><h2>File library</h2><p class="muted">Store documents and other files separately from photo and post uploads.</p></div></div>
    <div class="edit-form">
      <label>Storage destination
          <select bind:value={miscUploadTarget}>
            <option value="r2">Cloudflare R2 · public media</option>
            <option value="huggingface" disabled={!huggingFaceConfigured}>Hugging Face · private bucket</option>
        </select>
      </label>
      {#if miscUploadTarget === "huggingface" && huggingFaceConfigured}
        <p class="muted">Uploads go to the private ybnk/abyndotxyz bucket. Copy the object key below to retrieve it later.</p>
      {:else if !huggingFaceConfigured}
        <p class="muted">Hugging Face uploads need bucket S3 access-key secrets configured in Cloudflare. R2 is ready now.</p>
      {/if}
      <label class="cloud-uploader">
        <strong>Choose files for {miscUploadTarget === "r2" ? "Cloudflare R2" : "Hugging Face"}</strong>
        <span>Any file type · up to 25 MB per file</span>
        <input type="file" multiple disabled={busy} onchange={uploadMiscFilesFromInput} />
      </label>
    </div>
    {#if miscUploadResults.length}
      <div class="upload-results" aria-live="polite">
        {#each miscUploadResults as result, index (index)}
          <div class="upload-result">
            <span>{result.fileName}</span>
            {#if result.status === "uploading"}<small>Uploading…</small>
            {:else if result.error}<small class="upload-error">{result.error}</small>
            {:else if result.status === "uploaded"}
              {#if result.url}<a class="quiet-action" href={result.url} target="_blank" rel="noopener noreferrer">Open R2 file</a>
              {:else}<code>{result.key}</code>{/if}
            {/if}
          </div>
        {/each}
      </div>
    {/if}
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
      <div class="service-grid">
      {#each Object.entries(systemStatus) as [service, result]}
          <article class="service-card">
            <strong>{service.replaceAll("_", " ")}</strong>
            <span class={`service-state ${result.status || "warning"}`}>{result.status || "unknown"}{#if typeof result.latency === "number"} · {result.latency} ms{/if}</span>
            {#if result.details}<small>{result.details}</small>{/if}
          </article>
        {/each}
      </div>
    </section>
    <section class="settings-section">
      <div class="admin-section-heading"><h2>Website badges</h2><button class="quiet-action" onclick={addBadge}>Add badge +</button></div>
      <div class="badge-editor">
        {#each badges as badge, index (index)}
          <fieldset class="badge-card">
            <legend>Badge {index + 1}</legend>
            <label>Label<input bind:value={badge.title} /></label>
            <div class="photo-metadata-fields">
              <label>Badge ID<input bind:value={badge.id} required /></label>
              <label>Display size<select bind:value={badge.size}><option value="88x31">88 × 31</option><option value="80x15">80 × 15</option></select></label>
            </div>
            <label>Image URL<input bind:value={badge.imageUrl} required /></label>
            <label>Link URL<input bind:value={badge.linkUrl} type="url" /></label>
            <div class="button-row"><button type="button" class="quiet-action danger" onclick={() => removeBadge(index)}>Remove badge</button></div>
          </fieldset>
        {:else}
          <p class="muted">No badges yet. Add one to show it on the site.</p>
        {/each}
      </div>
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
  input, textarea, select { width: 100%; min-width: 0; min-height: 40px; padding: 10px; border: 1px solid var(--line); border-radius: 6px; background: #101010; color: var(--ink); }
  .admin-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 9px; background: #0e0e0e; }
  .admin-toolbar nav { display: flex; flex-wrap: wrap; gap: 4px; }
  .admin-toolbar nav button, .quiet-action { min-height: 36px; padding: 8px 10px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; font-size: 12px; transition: background .15s, border-color .15s, color .15s; }
  .admin-toolbar nav button:hover, .quiet-action:hover { color: var(--ink); }
  .admin-toolbar nav button.active-tab { border-color: #303030; background: #181818; color: var(--ink); }
  .admin-notice, .form-message { margin: 15px 0; color: var(--accent); font-size: 12px; }
  .admin-section-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 15px; margin: 26px 0 16px; }
  .admin-section-heading p { margin: 0; font-size: 11px; }
  .text-button { min-height: 36px; padding: 8px 10px; border: 1px solid transparent; border-radius: 6px; background: none; color: var(--accent); cursor: pointer; font-size: 12px; }
  .text-button:hover:not(:disabled) { border-color: #302a22; background: #15130f; }
  button:disabled { cursor: not-allowed; opacity: .55; }
  .danger { color: #ce8c83 !important; }
  .edit-form { display: grid; gap: 13px; margin-bottom: 18px; padding: 16px; border: 1px solid var(--line); border-radius: 9px; background: #0e0e0e; }
  .edit-form textarea { min-height: 75px; resize: vertical; }
  .edit-form textarea.large-field { min-height: 270px; font-family: ui-monospace, monospace; font-size: 12px; line-height: 1.6; }
  .photo-metadata-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .check-row { display: flex !important; align-items: center; gap: 8px !important; }
  .check-row input { width: auto; }
  .button-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .cloud-uploader { display: grid; gap: 7px; padding: 14px; border: 1px dashed #3b3b3b; border-radius: 8px; background: #101010; cursor: pointer; transition: border-color .15s, background .15s; }
  .cloud-uploader.dragging { border-color: var(--accent); background: #171512; }
  .cloud-uploader strong { color: var(--ink); font-size: 13px; font-weight: 500; }
  .cloud-uploader > span { font-size: 11px; line-height: 1.45; }
  .cloud-uploader input[type="file"] { min-height: 36px; padding: 6px; border-color: #2b2b2b; background: #090909; font-size: 11px; }
  .cloud-uploader input[type="file"]::file-selector-button { margin-right: 10px; padding: 6px 9px; border: 1px solid #333; border-radius: 5px; background: #171717; color: var(--ink); cursor: pointer; }
  .upload-results { display: grid; gap: 6px; padding: 10px; border: 1px solid var(--line); border-radius: 7px; background: #0c0c0c; }
  .upload-results progress { width: 100%; height: 4px; accent-color: var(--accent); }
  .upload-result { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: 10px; }
  .upload-result > span, .upload-result small { min-width: 0; overflow-wrap: anywhere; font-size: 11px; }
  .upload-result small { color: var(--muted); }
  .upload-result .upload-error { color: #ce8c83; }
  .upload-preview { display: flex; min-width: 0; align-items: center; gap: 12px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: #0c0c0c; }
  .upload-preview img { width: 64px; height: 64px; flex: 0 0 64px; border-radius: 5px; object-fit: cover; background: #171717; }
  .upload-preview span { min-width: 0; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .admin-list article { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 16px; padding: 15px 0; border-top: 1px solid var(--line); }
  .admin-list article > div { min-width: 0; overflow-wrap: anywhere; }
  .admin-list h3 { margin: 0 0 4px; font-size: 13px; }
  .admin-list p { margin: 0; color: #b7b6b2; font-size: 12px; line-height: 1.5; }
  .admin-list .muted { color: var(--muted); }
  .admin-list article > div:last-child { display: flex; flex: 0 0 auto; gap: 8px; }
  .photo-admin-list article { grid-template-columns: 58px minmax(0, 1fr) auto; }
  .photo-admin-list article > img { width: 58px; height: 48px; border-radius: 5px; object-fit: cover; background: #171717; }
  .album-heading { padding-top: 20px; border-top: 1px solid var(--line); }
  .compact-form { margin-bottom: 20px; }
  .settings-section { padding: 24px 0; border-top: 1px solid var(--line); }
  .settings-section h2 { margin-bottom: 14px; }
  .settings-section label + label { margin-top: 14px; }
  .settings-section textarea { min-height: 90px; margin-top: 6px; }
  .service-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
  .service-card { display: grid; gap: 6px; padding: 13px; border: 1px solid var(--line); border-radius: 8px; background: #0d0d0d; }
  .service-card strong { text-transform: capitalize; font-size: 13px; font-weight: 550; }
  .service-card span, .service-card small { color: var(--muted); font-size: 11px; }
  .service-card .online { color: #9abfa4; }
  .service-card .offline { color: #ce8c83; }
  .badge-editor { display: grid; gap: 10px; }
  .badge-card { display: grid; gap: 11px; min-width: 0; padding: 14px; border: 1px solid var(--line); border-radius: 8px; }
  .badge-card legend { padding: 0 6px; color: var(--muted); font-size: 11px; }
  .badge-card label { display: grid; gap: 6px; color: var(--muted); font-size: 12px; }
  .upload-result code { max-width: 70%; overflow-wrap: anywhere; color: var(--muted); font-size: 10px; }
  pre { max-width: 100%; max-height: 280px; overflow: auto; padding: 12px; border: 1px solid var(--line); color: var(--muted); font-size: 11px; }
  .ban-form { display: grid; grid-template-columns: 1fr 1fr auto; align-items: end; gap: 12px; }
  details { margin-top: 20px; color: var(--muted); font-size: 12px; }
  summary { cursor: pointer; }
  @media (max-width: 600px) {
    .admin-toolbar { align-items: center; gap: 8px; }
    .admin-toolbar nav { flex: 1 1 100%; min-width: 0; flex-wrap: nowrap; gap: 4px; overflow-x: auto; padding-bottom: 4px; overscroll-behavior-x: contain; scroll-snap-type: x proximity; scrollbar-width: thin; -webkit-overflow-scrolling: touch; }
    .admin-toolbar nav::-webkit-scrollbar { height: 3px; }
    .admin-toolbar nav::-webkit-scrollbar-thumb { border-radius: 999px; background: #555; }
    .admin-toolbar nav button { flex: 0 0 auto; min-height: 44px; scroll-snap-align: start; }
    .admin-toolbar > .quiet-action { min-height: 44px; margin-left: auto; }
    .admin-section-heading { align-items: center; flex-wrap: wrap; gap: 8px; }
    .admin-section-heading > * { min-width: 0; }
    .photo-metadata-fields { grid-template-columns: 1fr; gap: 11px; }
    .admin-list article { align-items: start; gap: 8px; }
    .admin-list article > div:last-child { flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    .photo-admin-list article { grid-template-columns: 48px minmax(0, 1fr); align-items: center; }
    .photo-admin-list article > img { width: 48px; height: 48px; }
    .photo-admin-list article > div:last-child { grid-column: 1 / -1; justify-self: end; }
    .edit-form { gap: 11px; padding: 12px; }
    .edit-form textarea.large-field { min-height: 200px; }
    .text-button, .quiet-action { min-height: 44px; }
    .upload-preview img { width: 52px; height: 52px; flex-basis: 52px; }
    .upload-result { align-items: flex-start; flex-direction: column; gap: 4px; }
    .ban-form { grid-template-columns: 1fr; }
  }
</style>
