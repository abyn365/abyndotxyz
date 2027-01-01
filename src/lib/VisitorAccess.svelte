<script lang="ts">
  import { getContext, onMount } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import TurnstileWidget from "./TurnstileWidget.svelte";

  interface VisitorSession { username: string; csrfToken: string }
  let { onSession }: { onSession: (session: VisitorSession | null) => void } = $props();
  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
  let session = $state<VisitorSession | null>(null);
  let mode = $state<"login" | "register">("login");
  let username = $state("");
  let password = $state("");
  let token = $state("");
  let message = $state("");
  let busy = $state(false);
  let widgetKey = $state(0);

  onMount(() => {
    void refresh();
  });

  async function refresh() {
    try {
      const response = await fetch("/api/visitor/auth/status");
      if (!response.ok) throw new Error(`Visitor status returned ${response.status}`);
      const data = await response.json();
      session = data.authenticated
        ? { username: data.user.username, csrfToken: data.csrfToken }
        : null;
      if (session) session.csrfToken = data.csrfToken;
      onSession(session);
    } catch (error) {
      console.error("Could not check visitor session:", error);
      message = text.visitorUnavailable;
    }
  }

  async function authenticate(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    message = "";
    try {
      const endpoint = mode === "login"
        ? "/api/visitor/auth/login"
        : "/api/visitor/auth/register";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": session?.csrfToken || await getCsrfToken() },
        body: JSON.stringify({ username, password, token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || text.couldNotSignIn);
      password = "";
      token = "";
      await refresh();
    } catch (error) {
      message = error instanceof Error ? error.message : text.couldNotSignIn;
      token = "";
      widgetKey++;
    } finally {
      busy = false;
    }
  }

  async function getCsrfToken(): Promise<string> {
    const response = await fetch("/api/visitor/auth/status");
    const data = await response.json();
    return data.csrfToken || "";
  }

  async function logout() {
    if (!session) return;
    busy = true;
    try {
      const response = await fetch("/api/visitor/auth/logout", {
        method: "POST",
        headers: { "x-csrf-token": session.csrfToken },
      });
      if (!response.ok) throw new Error(text.couldNotSignOut);
      session = null;
      onSession(null);
      message = text.signedOut;
    } catch (error) {
      message = error instanceof Error ? error.message : text.couldNotSignOut;
    } finally {
      busy = false;
    }
  }
</script>

{#if session}
  <div class="visitor-session">
    <span>{text.signedInAs} <strong>{session.username}</strong></span>
    <button type="button" class="quiet-action" onclick={logout} disabled={busy}>{text.signOut}</button>
  </div>
{:else}
  <details class="visitor-access">
    <summary>{text.joinConversation}</summary>
    <form onsubmit={authenticate}>
      <div class="auth-switch">
        <button type="button" class={mode === "login" ? "active" : ""} onclick={() => (mode = "login")}>{text.signIn}</button>
        <button type="button" class={mode === "register" ? "active" : ""} onclick={() => (mode = "register")}>{text.createAccount}</button>
      </div>
      <label>{text.username}<input autocomplete="username" minlength={mode === "register" ? 3 : undefined} bind:value={username} required /></label>
      <label>{text.password}<input type="password" autocomplete={mode === "login" ? "current-password" : "new-password"} bind:value={password} required /></label>
      {#key widgetKey}<TurnstileWidget onToken={(value) => (token = value)} />{/key}
      <button class="text-button" disabled={busy || !token}>{busy ? text.working : mode === "login" ? `${text.signIn} ↗` : `${text.createAccount} ↗`}</button>
      {#if message}<p class="visitor-message" role="status">{message}</p>{/if}
    </form>
  </details>
{/if}

<style>
  .visitor-session { display: flex; justify-content: space-between; align-items: center; gap: 12px; color: var(--muted); font-size: 12px; }
  .visitor-access { margin: 12px 0; color: var(--muted); font-size: 12px; }
  .visitor-access summary { cursor: pointer; }
  .visitor-access form { display: grid; width: min(100%, 390px); gap: 10px; padding: 14px 0; }
  .visitor-access label { display: grid; gap: 6px; }
  .visitor-access input { padding: 9px; border: 1px solid var(--line); background: #101010; color: var(--ink); }
  .auth-switch { display: flex; gap: 16px; }
  .auth-switch button, .quiet-action, .text-button { padding: 5px 0; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .auth-switch button.active, .text-button { color: var(--accent); }
  .visitor-message { margin: 0; }
</style>
