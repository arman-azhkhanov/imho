<script>
  import { handleCallback } from '../lib/engine.svelte.js';

  let { msg, chatId } = $props();

  let isUser = $derived(msg.from === 'user');
</script>

<div class="flex" class:justify-end={isUser} class:justify-start={!isUser}>
  <div class="msg-wrap">
    <!-- Bubble -->
    <div class="msg-bubble" class:msg-user={isUser} class:msg-bot={!isUser}>
      <div class="msg-text">{msg.text}</div>
      <div class="msg-time">{msg.time}</div>
    </div>

    <!-- Inline Keyboard -->
    {#if msg.buttons}
      <div class="kb-container">
        {#each msg.buttons as row}
          <div class="kb-row">
            {#each row as btn}
              <button
                onclick={() => handleCallback(chatId, btn.cb)}
                class="kb-btn"
              >
                {btn.text}
              </button>
            {/each}
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .msg-wrap {
    max-width: 88%;
    min-width: 40%;
  }

  .msg-bubble {
    padding: 0.45rem 0.65rem;
    border-radius: 0.75rem;
    color: var(--color-tg-text);
    transition: background 0.3s ease, color 0.3s ease;
  }

  .msg-bot {
    background: var(--color-tg-bubble-bot);
    border-bottom-left-radius: 0.2rem;
  }

  .msg-user {
    background: var(--color-tg-bubble-user);
    border-bottom-right-radius: 0.2rem;
  }

  .msg-text {
    white-space: pre-wrap;
    word-break: break-word;
    font-size: 13.5px;
    line-height: 1.45;
  }

  .msg-time {
    text-align: right;
    margin-top: 2px;
    margin-bottom: -2px;
    font-size: 10px;
    color: var(--msg-time);
    line-height: 1;
  }

  .kb-container {
    margin-top: 3px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .kb-row {
    display: flex;
    gap: 2px;
  }

  .kb-btn {
    flex: 1;
    background: var(--color-tg-btn);
    color: var(--color-tg-blue);
    font-size: 12.5px;
    padding: 0.45rem 0.35rem;
    border-radius: 0.35rem;
    transition: background 150ms;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border: none;
    outline: none;
    min-width: 0;
  }

  .kb-btn:hover {
    background: var(--color-tg-btn-hover);
  }

  .kb-btn:active {
    background: var(--color-tg-blue);
    color: white;
  }
</style>
