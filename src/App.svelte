<script>
  import { onMount } from 'svelte';
  import { scale } from 'svelte/transition';
  import { seed } from './lib/db.js';
  import * as engine from './lib/engine.svelte.js';
  import PhoneFrame from './components/PhoneFrame.svelte';
  import DbTree from './components/DbTree.svelte';
  import GhostPhone from './components/GhostPhone.svelte';

  let ready = $state(false);

  onMount(() => {
    seed();
    engine.init(100001);
    ready = true;
  });

  let spawnedUsers = $derived(engine.getSpawnedUsers());
</script>

<div class="min-h-screen flex flex-col items-center justify-center bg-[#0a0a0a] p-4 select-none">
  <div class="mb-6 text-center">
    <h1 class="text-white text-3xl font-bold tracking-tight">Imho Bot</h1>
    <p class="text-tg-text-dim text-sm mt-1.5">Telegram Bot — Interactive Demo</p>
  </div>
  {#if ready}
    <div class="demo-layout">
      <PhoneFrame chatId={100001} />
      <DbTree />
      {#if spawnedUsers.length > 0}
        <div class="phone-spawn" in:scale={{ duration: 400, start: 0.95 }}>
          <PhoneFrame chatId={spawnedUsers[0]} />
        </div>
      {:else}
        <GhostPhone />
      {/if}
    </div>
  {/if}
  <p class="text-tg-text-dim/40 text-xs mt-6">DataScript + Svelte 5 — all data lives in your browser</p>
</div>

<style>
  .demo-layout {
    display: flex;
    align-items: flex-start;
    gap: 40px;
  }

  .phone-spawn {
    transform-origin: center center;
  }

  @media (max-width: 1200px) {
    .demo-layout {
      flex-direction: column;
      align-items: center;
    }
  }
</style>
