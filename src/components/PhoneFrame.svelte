<script>
  import * as db from '../lib/db.js';
  import ChatWindow from './ChatWindow.svelte';

  let { chatId } = $props();

  let partyName = $derived.by(() => {
    return db.q(`[:find ?n . :where [?e "party/chat-id" ${chatId}] [?e "db/name" ?n]]`) || 'User';
  });

  let avatar = $derived(partyName.slice(0, 2).toUpperCase());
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
    background: #000;
    border-radius: 3rem;
    padding: 3px;
    box-shadow:
      0 0 0 1px rgba(255, 255, 255, 0.08),
      0 25px 60px -12px rgba(0, 0, 0, 0.7),
      0 0 40px rgba(42, 171, 238, 0.05);
  }

  .phone-notch {
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    width: 126px;
    height: 30px;
    background: #000;
    border-radius: 0 0 1.2rem 1.2rem;
    z-index: 20;
  }

  .phone-screen {
    width: 100%;
    height: 100%;
    border-radius: 2.85rem;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background: var(--color-tg-bg);
  }

  .tg-header {
    background: var(--color-tg-header);
    padding: 2.2rem 1rem 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-shrink: 0;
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
    color: var(--color-tg-text);
    font-weight: 600;
    font-size: 15px;
    line-height: 1.2;
  }

  .tg-status {
    color: var(--color-tg-blue);
    font-size: 12px;
    line-height: 1.3;
  }

  .tg-dots {
    color: var(--color-tg-text-dim);
    font-size: 1.25rem;
    padding: 0.25rem;
  }
</style>
