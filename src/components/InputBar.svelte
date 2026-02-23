<script>
  import { handleTextInput, handleCommand, getWaitingFor } from '../lib/engine.svelte.js';

  let { chatId } = $props();

  let text = $state('');

  function send() {
    const val = text.trim();
    if (!val) return;
    text = '';
    if (val.startsWith('/')) {
      handleCommand(chatId, val);
    } else {
      handleTextInput(chatId, val);
    }
  }

  function onKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  const shortcuts = [
    { label: '\u{1F4CB}', cmd: '/tasks', title: 'Задачи' },
    { label: '\u{1F4E8}', cmd: '/leads', title: 'Лиды' },
    { label: '\u{1F4C2}', cmd: '/projects', title: 'Проекты' },
    { label: '\u{1F3AF}', cmd: '/initiatives', title: 'Цели' },
    { label: '\u{1F3E0}', cmd: '/menu', title: 'Меню' },
  ];
</script>

<!-- Quick navigation -->
<div class="nav-bar">
  {#each shortcuts as sc}
    <button
      onclick={() => handleCommand(chatId, sc.cmd)}
      class="nav-btn"
      title={sc.title}
    >
      <span class="nav-icon">{sc.label}</span>
      <span class="nav-label">{sc.title}</span>
    </button>
  {/each}
</div>

<!-- Text input -->
<div class="input-bar">
  {#if getWaitingFor(chatId)}
    <div class="input-indicator">&#x270E;</div>
  {/if}
  <input
    type="text"
    bind:value={text}
    onkeydown={onKeydown}
    placeholder={getWaitingFor(chatId) ? 'Введите текст...' : '/command или текст...'}
    class="input-field"
  />
  <button
    onclick={send}
    class="send-btn"
    class:has-text={text.trim().length > 0}
    aria-label="Отправить"
  >
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
      <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
    </svg>
  </button>
</div>

<style>
  .nav-bar {
    display: flex;
    gap: 2px;
    padding: 0.25rem 0.5rem;
    background: var(--color-tg-dark);
    border-top: 1px solid var(--color-tg-divider);
    flex-shrink: 0;
    transition: background 0.3s ease, border-color 0.3s ease;
  }

  .nav-btn {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 0.2rem 0;
    border-radius: 0.375rem;
    cursor: pointer;
    background: none;
    border: none;
    transition: background 150ms;
  }

  .nav-btn:hover {
    background: var(--nav-hover);
  }

  .nav-btn:active {
    background: var(--nav-active);
  }

  .nav-icon {
    font-size: 14px;
    line-height: 1.2;
  }

  .nav-label {
    font-size: 9px;
    color: var(--nav-label);
    line-height: 1;
  }

  .input-bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.6rem 0.45rem 1rem;
    background: var(--color-tg-input);
    flex-shrink: 0;
    transition: background 0.3s ease;
  }

  .input-indicator {
    color: var(--color-tg-blue);
    font-size: 12px;
    flex-shrink: 0;
    animation: pulse 1.5s ease-in-out infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }

  .input-field {
    flex: 1;
    background: var(--input-field-bg);
    color: var(--color-tg-text);
    font-size: 14px;
    outline: none;
    border: 1px solid var(--input-field-border);
    border-radius: 1.25rem;
    padding: 0.4rem 0.85rem;
    min-width: 0;
    transition: color 0.3s ease, background 0.3s ease, border-color 0.3s ease;
  }

  .input-field::placeholder {
    color: var(--input-placeholder);
  }

  .send-btn {
    width: 2rem;
    height: 2rem;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-tg-text-dim);
    border-radius: 50%;
    cursor: pointer;
    transition: color 150ms;
    background: none;
    border: none;
    flex-shrink: 0;
  }

  .send-btn.has-text {
    color: var(--color-tg-blue);
  }

  .send-btn:hover {
    color: var(--send-hover);
  }
</style>
