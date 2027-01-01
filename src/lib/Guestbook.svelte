<script lang="ts">
  import { onMount } from "svelte";
  import TurnstileWidget from "./TurnstileWidget.svelte";
  import VisitorAccess from "./VisitorAccess.svelte";

  interface Reply { id: string; username: string; message: string; timestamp: number }
  interface Entry {
    id: string;
    name: string;
    message: string;
    timestamp: number;
    likes?: string[];
    replies?: Reply[];
    isOwner?: boolean;
    isAdmin?: boolean;
  }
  interface Session { username: string; csrfToken: string }

  let entries = $state<Entry[]>([]);
  let session = $state<Session | null>(null);
  let loading = $state(true);
  let error = $state("");
  let name = $state("");
  let message = $state("");
  let token = $state("");
  let captchaVersion = $state(0);
  let busy = $state(false);
  let replyDrafts = $state<Record<string, string>>({});
  let editingId = $state("");
  let editingMessage = $state("");

  onMount(() => {
    void refresh();
  });

  async function refresh() {
    try {
      const response = await fetch("/api/guestbook");
      if (!response.ok) throw new Error(`Guestbook returned ${response.status}`);
      const data = await response.json();
      entries = data.messages || [];
      error = "";
    } catch (cause) {
      console.error("Could not load guestbook:", cause);
      error = "The guestbook is temporarily unavailable.";
    } finally {
      loading = false;
    }
  }

  async function postEntry(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    try {
      const response = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, message, token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not post your note.");
      entries = [data.entry, ...entries];
      name = "";
      message = "";
      token = "";
      captchaVersion++;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not post your note.";
      token = "";
      captchaVersion++;
    } finally {
      busy = false;
    }
  }

  async function toggleLike(entry: Entry) {
    if (!session) {
      error = "Sign in to like a note.";
      return;
    }
    try {
      const response = await fetch("/api/guestbook/like", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": session.csrfToken },
        body: JSON.stringify({ messageId: entry.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update like.");
      entries = entries.map((item) => item.id === entry.id ? { ...item, likes: data.likes } : item);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not update like.";
    }
  }

  async function reply(entry: Entry) {
    if (!session || !replyDrafts[entry.id]?.trim()) return;
    try {
      const response = await fetch("/api/guestbook/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": session.csrfToken },
        body: JSON.stringify({ messageId: entry.id, message: replyDrafts[entry.id] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not post reply.");
      entries = entries.map((item) => item.id === entry.id ? { ...item, replies: [...(item.replies || []), data.reply] } : item);
      replyDrafts[entry.id] = "";
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not post reply.";
    }
  }

  async function saveEdit(entry: Entry) {
    if (!session || !editingMessage.trim()) return;
    try {
      const response = await fetch("/api/guestbook", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-csrf-token": session.csrfToken },
        body: JSON.stringify({ id: entry.id, message: editingMessage }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update note.");
      entries = entries.map((item) => item.id === entry.id ? data.entry : item);
      editingId = "";
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not update note.";
    }
  }

  async function removeEntry(entry: Entry) {
    if (!session || !confirm("Delete your note?")) return;
    try {
      const response = await fetch("/api/guestbook", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "x-csrf-token": session.csrfToken },
        body: JSON.stringify({ id: entry.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete note.");
      entries = entries.filter((item) => item.id !== entry.id);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not delete note.";
    }
  }
</script>

<section class="guestbook" aria-labelledby="guestbook-title">
  <div class="section-heading">
    <div><p class="eyebrow">Leave a note</p><h2 id="guestbook-title">Guestbook</h2></div>
    <span class="muted">{entries.length} notes</span>
  </div>
  <VisitorAccess onSession={(value: Session | null) => (session = value)} />
  <form class="guestbook-form" onsubmit={postEntry}>
    {#if !session}<label>Name<input bind:value={name} maxlength="40" required /></label>{/if}
    <label>Message<textarea bind:value={message} maxlength="300" required placeholder="Say hello, share a thought, or leave a small note."></textarea></label>
    <div class="guestbook-submit">
      {#key captchaVersion}<TurnstileWidget onToken={(value: string) => (token = value)} />{/key}
      <button class="text-button" disabled={busy || !token || !message.trim()}>{busy ? "Sending…" : "Sign guestbook ↗"}</button>
    </div>
  </form>
  {#if error}<p class="form-message" role="status">{error}</p>{/if}
  {#if loading}<p class="muted">Loading notes…</p>
  {:else if !entries.length}<p class="muted">Be the first to leave a note.</p>
  {:else}
    <div class="entry-list">
      {#each entries as entry (entry.id)}
        <article class="entry">
          <div class="entry-heading">
            <p><strong>{entry.name}</strong>{#if entry.isAdmin}<span class="muted"> · owner</span>{/if}</p>
            <time class="muted">{new Date(entry.timestamp).toLocaleDateString()}</time>
          </div>
          {#if editingId === entry.id}
            <textarea bind:value={editingMessage} maxlength="300"></textarea>
            <div class="entry-actions"><button class="quiet-action" onclick={() => saveEdit(entry)}>Save</button><button class="quiet-action" onclick={() => (editingId = "")}>Cancel</button></div>
          {:else}
            <p class="entry-message">{entry.message}</p>
            <div class="entry-actions">
              <button class="quiet-action" onclick={() => toggleLike(entry)} aria-label="Like note">♡ {entry.likes?.length || 0}</button>
              {#if entry.isOwner}<button class="quiet-action" onclick={() => { editingId = entry.id; editingMessage = entry.message; }}>Edit</button><button class="quiet-action" onclick={() => removeEntry(entry)}>Delete</button>{/if}
            </div>
          {/if}
          {#each entry.replies || [] as response}
            <div class="entry-reply"><p class="eyebrow">{response.username} · reply</p><p>{response.message}</p></div>
          {/each}
          {#if session}
            <form class="reply-form" onsubmit={(event) => { event.preventDefault(); void reply(entry); }}>
              <input aria-label="Reply to this note" bind:value={replyDrafts[entry.id]} maxlength="200" placeholder="Write a reply…" />
              <button class="quiet-action" disabled={!replyDrafts[entry.id]?.trim()}>Reply</button>
            </form>
          {/if}
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .guestbook { margin-top: 64px; padding-top: 27px; border-top: 1px solid var(--line); }
  .guestbook-form { display: grid; gap: 13px; padding: 18px 0; border-top: 1px solid var(--line); }
  .guestbook-form label { display: grid; gap: 7px; color: var(--muted); font-size: 12px; }
  .guestbook-form input, .guestbook-form textarea, .entry textarea, .reply-form input { width: 100%; padding: 10px 0; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); }
  .guestbook-form textarea { min-height: 76px; resize: vertical; }
  .guestbook-submit { display: flex; justify-content: space-between; align-items: end; gap: 16px; }
  .text-button, .quiet-action { padding: 7px 0; border: 0; background: none; color: var(--accent); cursor: pointer; font-size: 12px; }
  .quiet-action { color: var(--muted); }
  .form-message { color: #ce8c83; font-size: 12px; }
  .entry { padding: 17px 0; border-top: 1px solid var(--line); }
  .entry-heading { display: flex; justify-content: space-between; gap: 12px; }
  .entry-heading p, .entry-heading time { margin: 0 0 8px; font-size: 12px; }
  .entry-message { margin: 0; color: #d3d2cf; font-size: 13px; line-height: 1.65; white-space: pre-wrap; }
  .entry-actions { display: flex; gap: 14px; margin-top: 6px; }
  .entry-reply { margin: 12px 0 0 14px; padding-left: 12px; border-left: 1px solid var(--line); }
  .entry-reply .eyebrow { margin-bottom: 5px; }
  .entry-reply p:last-child { margin-bottom: 0; font-size: 12px; }
  .reply-form { display: flex; gap: 14px; margin: 12px 0 0; }
  @media (max-width: 560px) { .guestbook-submit { align-items: start; flex-direction: column; } }
</style>
