<script lang="ts">
  type Size = "normal" | "minimized" | "maximized";
  let { size, onChange }: { size: Size; onChange: (size: Size) => void } = $props();
</script>

<div class="panel-controls" role="group" aria-label="Panel size">
  <button
    type="button"
    aria-label={size === "minimized" ? "Restore panel" : "Minimize panel"}
    onclick={() => onChange(size === "minimized" ? "normal" : "minimized")}
  >{size === "minimized" ? "□" : "−"}</button>
  <button
    type="button"
    aria-label={size === "maximized" ? "Restore panel" : "Maximize panel"}
    onclick={() => onChange(size === "maximized" ? "normal" : "maximized")}
  >{size === "maximized" ? "▣" : "↗"}</button>
</div>

<style>
  .panel-controls { display: flex; align-items: center; gap: 6px; }
  button { display: grid; min-width: 30px; min-height: 30px; place-items: center; padding: 0 7px; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; font-size: 13px; transition: background .15s, border-color .15s, color .15s; }
  button:hover { border-color: var(--line); background: #111; color: var(--ink); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
