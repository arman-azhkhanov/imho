<script>
  import { onMount, onDestroy } from 'svelte';
  import { scale } from 'svelte/transition';
  import { seed, seedMinimal, resetDB } from './lib/db.js';
  import * as db from './lib/db.js';
  import * as engine from './lib/engine.svelte.js';
  import PhoneFrame from './components/PhoneFrame.svelte';
  import DbTree from './components/DbTree.svelte';
  import GhostPhone from './components/GhostPhone.svelte';

  let ready = $state(false);
  let light = $state(false);
  let activeTab = $state(0);
  let resetKey = $state(0);

  let spawnedUsers = $derived(engine.getSpawnedUsers());
  let hasSpawned = $derived(spawnedUsers.length > 0);

  function queryName(chatId) {
    return db.q(`[:find ?n . :where [?e "party/chat-id" ${chatId}] [?e "db/name" ?n]]`) || '?';
  }

  let mainName = $state('?');
  let spawnedName = $derived(hasSpawned ? queryName(spawnedUsers[0]) : '');

  function onTx() { mainName = queryName(100001); }

  onMount(() => {
    seed();
    engine.init(100001);
    mainName = queryName(100001);
    db.listen('app-names', onTx);
    ready = true;
  });

  onDestroy(() => { db.unlisten('app-names'); });

  function toggleTheme() {
    light = !light;
    document.documentElement.classList.toggle('light', light);
  }

  function handleReset() {
    resetDB();
    seedMinimal();
    engine.resetEngine(100001);
    resetKey++;
  }

  function handleReload() {
    resetDB();
    seed();
    engine.resetEngine(100001, { onboarding: false });
    resetKey++;
  }
</script>

<div class="page-root" class:light>
  <div class="mb-6 text-center">
    <h1 class="page-title">Imho Bot</h1>
    <p class="page-subtitle">Telegram Bot — Interactive Demo</p>
  </div>
  {#if ready}
    <div class="toolbar">
      <button class="tool-btn" onclick={handleReload}>⟳ Начать заново с демо данными</button>
      <button class="tool-btn" onclick={handleReset}>⟲ Начать с ноля</button>
      <button class="theme-toggle" onclick={toggleTheme} title={light ? 'Тёмная тема' : 'Светлая тема'}>
        {#if light}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        {:else}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
        {/if}
      </button>
    </div>

    <!-- Tabs: only visible on narrow screens -->
    <div class="tab-bar">
      <button class="tab" class:active={activeTab === 0} onclick={() => activeTab = 0}>
        {mainName}
      </button>
      <button class="tab" class:active={activeTab === 1} onclick={() => activeTab = 1}>
        {hasSpawned ? spawnedName : '🎯 Коллега'}
      </button>
    </div>

    <div class="demo-layout">
      <div class="phone-panel" class:tab-hidden={activeTab !== 0}>
        <PhoneFrame chatId={100001} />
      </div>
      <div class="db-panel">
        <DbTree {resetKey} />
      </div>
      {#if hasSpawned}
        <div class="phone-panel" class:tab-hidden={activeTab !== 1} in:scale={{ duration: 400, start: 0.95 }}>
          <PhoneFrame chatId={spawnedUsers[0]} />
        </div>
      {:else}
        <div class="ghost-panel" class:tab-hidden={activeTab !== 1}>
          <GhostPhone />
        </div>
      {/if}
    </div>
  {/if}
  <p class="page-footer">DataScript + Svelte 5 — all data lives in your browser</p>
</div>

<style>
  .page-root {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: var(--page-bg);
    padding: 1rem;
    user-select: none;
    transition: background 0.3s ease;
  }

  .page-title {
    color: var(--page-text);
    font-size: 1.875rem;
    font-weight: 700;
    letter-spacing: -0.025em;
    transition: color 0.3s ease;
  }

  .page-subtitle {
    color: var(--page-text-dim);
    font-size: 0.875rem;
    margin-top: 0.375rem;
    transition: color 0.3s ease;
  }

  .page-footer {
    color: var(--page-text-muted);
    font-size: 0.75rem;
    margin-top: 1.5rem;
    transition: color 0.3s ease;
  }

  .demo-layout {
    display: flex;
    align-items: flex-start;
    gap: 40px;
  }

  .toolbar {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
    align-items: center;
  }

  .tool-btn {
    background: transparent;
    border: 1px solid var(--page-border);
    color: var(--page-text-muted);
    font-size: 12px;
    padding: 4px 10px;
    border-radius: 6px;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .tool-btn:hover {
    color: var(--page-text-dim);
    border-color: var(--page-border-hover);
  }

  .theme-toggle {
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 1px solid var(--page-border);
    color: var(--page-text-muted);
    border-radius: 50%;
    cursor: pointer;
    transition: all 0.2s ease;
    margin-left: 4px;
  }

  .theme-toggle:hover {
    color: var(--page-text-dim);
    border-color: var(--page-border-hover);
  }

  /* --- Tabs: hidden on wide screens --- */
  .tab-bar {
    display: none;
  }

  /* --- Narrow screen: tabs + single phone --- */
  @media (max-width: 900px) {
    .demo-layout {
      flex-direction: column;
      align-items: center;
    }

    .tab-bar {
      display: flex;
      gap: 2px;
      margin-bottom: 12px;
      background: var(--page-border);
      border-radius: 8px;
      padding: 2px;
    }

    .tab {
      flex: 1;
      padding: 6px 16px;
      font-size: 13px;
      font-weight: 500;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      background: transparent;
      color: var(--page-text-muted);
      transition: all 0.15s ease;
      white-space: nowrap;
    }

    .tab.active {
      background: var(--page-bg);
      color: var(--page-text);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
    }

    .tab:not(.active):hover {
      color: var(--page-text-dim);
    }

    .tab-hidden {
      display: none;
    }

    .db-panel {
      width: 100%;
      max-width: 390px;
    }

    .ghost-panel {
      width: 100%;
      display: flex;
      justify-content: center;
    }

    .toolbar {
      flex-wrap: wrap;
      justify-content: center;
    }
  }
</style>
