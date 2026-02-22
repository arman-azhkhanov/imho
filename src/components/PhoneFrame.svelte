<script>
  import { onMount, onDestroy } from 'svelte';
  import * as db from '../lib/db.js';
  import ChatWindow from './ChatWindow.svelte';

  let { chatId } = $props();

  function queryName() {
    return db.q(`[:find ?n . :where [?e "party/chat-id" ${chatId}] [?e "db/name" ?n]]`) || 'User';
  }

  let partyName = $state(queryName());
  let avatar = $derived(partyName.slice(0, 2).toUpperCase());

  function onTx() { partyName = queryName(); }

  onMount(() => { partyName = queryName(); db.listen(`phone-${chatId}`, onTx); });
  onDestroy(() => { db.unlisten(`phone-${chatId}`); });
</script>

<div class="phone-frame">
  <div class="phone-notch"></div>
  <div class="phone-screen">
    <header class="tg-header">
      <div class="tg-avatar">{avatar}</div>
      <div class="tg-info">
        <div class="tg-name">{partyName}</div>
        <div class="tg-status">online</div>
      </div>
      <div class="tg-dots">&#x22EE;</div>
    </header>
    <ChatWindow {chatId} />
  </div>
</div>

<style>
  .phone-frame {
    position: relative;
    width: 390px;
    height: 760px;
    background: var(--phone-frame);
    border-radius: 3rem;
    padding: 3px;
    box-shadow: var(--phone-shadow);
    transition: background 0.3s ease, box-shadow 0.3s ease;
  }

  .phone-notch {
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    width: 126px;
    height: 30px;
    background: var(--phone-frame);
    border-radius: 0 0 1.2rem 1.2rem;
    z-index: 20;
    transition: background 0.3s ease;
  }

  .phone-screen {
    width: 100%;
    height: 100%;
    border-radius: 2.85rem;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background: var(--color-tg-bg);
    transition: background 0.3s ease;
  }

  .tg-header {
    background: var(--color-tg-header);
    padding: 2.2rem 1rem 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-shrink: 0;
    transition: background 0.3s ease;
  }

  .tg-avatar {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    background: var(--color-tg-blue);
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.02em;
  }

  .tg-info {
    flex: 1;
    min-width: 0;
  }

  .tg-name {
    color: var(--header-name);
    font-weight: 600;
    font-size: 15px;
    line-height: 1.2;
    transition: color 0.3s ease;
  }

  .tg-status {
    color: var(--header-status);
    font-size: 12px;
    line-height: 1.3;
    transition: color 0.3s ease;
  }

  .tg-dots {
    color: var(--header-dots);
    font-size: 1.25rem;
    padding: 0.25rem;
    transition: color 0.3s ease;
  }
</style>
