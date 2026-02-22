<div class="ghost-frame">
  <div class="ghost-content">
    <div class="ghost-emoji">🚀</div>
    <div class="ghost-title">Тут появится коллега!</div>
    <div class="ghost-hint">Назначьте задачу через{'\n'}«Назначить» или «Для другого»{'\n'}и второй телефон оживёт</div>
    <div class="ghost-arrow">↙</div>
  </div>
</div>

<style>
  .ghost-frame {
    position: relative;
    width: 390px;
    height: 760px;
    border-radius: 3rem;
    border: 2px dashed var(--ghost-border);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--ghost-bg);
    transition: border-color 0.3s ease, background 0.3s ease;
  }

  .ghost-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 2rem;
  }

  .ghost-emoji {
    font-size: 48px;
    animation: ghostBounce 2s ease-in-out infinite;
  }

  .ghost-title {
    color: var(--ghost-text);
    font-size: 16px;
    font-weight: 600;
    opacity: 0.7;
    transition: color 0.3s ease;
  }

  .ghost-hint {
    color: var(--ghost-text);
    font-size: 13px;
    text-align: center;
    line-height: 1.6;
    white-space: pre-line;
    opacity: 0.5;
    transition: color 0.3s ease;
  }

  .ghost-arrow {
    font-size: 28px;
    color: var(--ghost-text);
    opacity: 0.4;
    animation: arrowPulse 1.5s ease-in-out infinite;
  }

  @keyframes ghostBounce {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-8px); }
  }

  @keyframes arrowPulse {
    0%, 100% { opacity: 0.4; transform: translate(0, 0); }
    50% { opacity: 0.7; transform: translate(-4px, 4px); }
  }

  @media (max-width: 900px) {
    .ghost-frame {
      width: 100%;
      max-width: 390px;
      height: auto;
      min-height: 300px;
      border-radius: 1.5rem;
    }

    .ghost-arrow {
      display: none;
    }
  }
</style>
