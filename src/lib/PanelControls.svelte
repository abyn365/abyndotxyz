<script lang="ts">
  type Size = "normal" | "minimized" | "maximized";
  let {
    size,
    onChange,
    expandLabel = "Expand panel",
    restoreLabel = "Restore panel",
  }: {
    size: Size;
    onChange: (size: Size) => void;
    expandLabel?: string;
    restoreLabel?: string;
  } = $props();
</script>

<div class="panel-controls" role="group" aria-label="Panel size">
  <button
    type="button"
    aria-label={size === "maximized" ? restoreLabel : expandLabel}
    aria-pressed={size === "maximized"}
    onclick={() => onChange(size === "maximized" || size === "minimized" ? "normal" : "maximized")}
  >
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {#if size === "maximized"}
        <path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5" />
      {:else}
        <path d="M3 8h5V3M12 3v5h5M17 12h-5v5M8 17v-5H3" />
      {/if}
    </svg>
  </button>
</div>

<style>
  .panel-controls { display: flex; align-items: center; gap: 6px; }
  button { display: grid; width: 40px; height: 40px; box-sizing: border-box; place-items: center; padding: 0; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; transition: background .15s, border-color .15s, color .15s; }
  svg { display: block; width: 17px; height: 17px; }
  button:hover { border-color: var(--line); background: #111; color: var(--ink); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
