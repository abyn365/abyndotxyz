<script lang="ts">
  import { uses } from "../../data/uses";
</script>

<svelte:head>
  <title>Uses — Abyan</title>
  <meta name="description" content="Tools and services I use." />
</svelte:head>

<section class="page-intro">
  <p class="eyebrow">Tools & setup</p>
  <h1>Uses</h1>
  <p class="intro-copy">A short list of the tools and services behind my work.</p>
</section>

{#each uses as category}
  <section class="uses-group">
    <div class="section-heading">
      <p class="eyebrow">{category.index}</p>
      <h2>{category.name}</h2>
    </div>
    <div class="uses-list">
      {#each category.items as item}
        <article class="uses-row">
          <h3>{#if item.url}<a href={item.url} target="_blank" rel="noreferrer">{item.name} ↗</a>{:else}{item.name}{/if}</h3>
          <p>{item.description}</p>
        </article>
      {/each}
    </div>
  </section>
{/each}
