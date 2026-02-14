<div class="ghost-frame">
  <div class="ghost-content">
    <div class="ghost-emoji">👻</div>
    <div class="ghost-hint">Назначьте задачу или{'\n'}добавьте участника{'\n'}в левом телефоне</div>
  </div>
</div>

<style>
  .ghost-frame {
    position: relative;
    width: 390px;
    height: 760px;
    border-radius: 3rem;
    border: 2px dashed rgba(255, 255, 255, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.02);
  }

  .ghost-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    opacity: 0.5;
  }

  .ghost-emoji {
    font-size: 48px;
    animation: ghostPulse 2.5s ease-in-out infinite;
  }

  .ghost-hint {
    color: rgba(255, 255, 255, 0.35);
    font-size: 13px;
    text-align: center;
    line-height: 1.6;
    white-space: pre-line;
  }

  @keyframes ghostPulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.5; transform: scale(1.05); }
  }
</style>
