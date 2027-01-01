<script lang="ts">
  import { getContext } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import { uses } from "../../data/uses";

  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
</script>

<svelte:head>
  <title>{text.usesTitle} — Abyan</title>
  <meta name="description" content={text.usesIntro} />
</svelte:head>

<section class="page-intro">
  <h1>{text.usesTitle}</h1>
  <p class="intro-copy">{text.usesIntro}</p>
</section>

{#each uses as category}
  <section class="uses-group">
    <div class="section-heading">
      <p class="eyebrow">{category.index}</p>
      <h2>{locale.state.language === "id" ? category.nameId || category.name : category.name}</h2>
    </div>
    <div class="uses-list">
      {#each category.items as item}
        <article class="uses-row">
          <h3>{#if item.url}<a href={item.url} target="_blank" rel="noreferrer">{item.name} ↗</a>{:else}{item.name}{/if}</h3>
          <p>{locale.state.language === "id" ? item.descriptionId || item.description : item.description}</p>
        </article>
      {/each}
    </div>
  </section>
{/each}
