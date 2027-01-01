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
  >⤢</button>
</div>

<style>
  .panel-controls { display: flex; align-items: center; gap: 6px; }
  button { display: grid; min-width: 40px; min-height: 40px; place-items: center; padding: 0 7px; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; font-size: 13px; transition: background .15s, border-color .15s, color .15s; }
  button:hover { border-color: var(--line); background: #111; color: var(--ink); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
