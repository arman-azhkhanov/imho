<script>
  import { tick } from 'svelte';
  import { getMessages } from '../lib/engine.svelte.js';
  import Message from './Message.svelte';
  import InputBar from './InputBar.svelte';

  let { chatId } = $props();

  let container = $state(null);

  $effect(() => {
    const msgs = getMessages(chatId);
    const len = msgs.length;
    if (len > 0) {
      tick().then(() => {
        if (container) {
          container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
        }
      });
    }
  });
</script>

<div class="flex flex-col flex-1 min-h-0">
  <div
    bind:this={container}
    class="flex-1 overflow-y-auto px-3 py-3 space-y-2"
  >
    {#each getMessages(chatId) as msg (msg.id)}
      <Message {msg} {chatId} />
    {/each}
  </div>
  <InputBar {chatId} />
</div>
