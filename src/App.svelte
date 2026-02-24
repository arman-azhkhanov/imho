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
  let scrolled = $state(false);

  let spawnedUsers = $derived(engine.getSpawnedUsers());
  let hasSpawned = $derived(spawnedUsers.length > 0);

  function queryName(chatId) {
    return db.q(`[:find ?n . :where [?e "party/chat-id" ${chatId}] [?e "db/name" ?n]]`) || '?';
  }

  let mainName = $state('?');
  let spawnedName = $derived(hasSpawned ? queryName(spawnedUsers[0]) : '');

  function onTx() { mainName = queryName(100001); }

  function onScroll() { scrolled = window.scrollY > 20; }

  onMount(() => {
    seed();
    engine.init(100001);
    mainName = queryName(100001);
    db.listen('app-names', onTx);
    window.addEventListener('scroll', onScroll, { passive: true });
    ready = true;
  });

  onDestroy(() => {
    db.unlisten('app-names');
    window.removeEventListener('scroll', onScroll);
  });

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

  /* ===== ORDER FORM ===== */
  let modalOpen = $state(false);
  let formRenderedAt = $state(null);
  let formFeedback = $state({ type: '', message: '' });
  let submitting = $state(false);

  const RATE_LIMIT_MS = 60000;

  function openModal() {
    modalOpen = true;
    formRenderedAt = Date.now();
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    modalOpen = false;
    formFeedback = { type: '', message: '' };
    document.body.style.overflow = '';
  }

  function checkRateLimit() {
    const last = localStorage.getItem('lastFormSubmit');
    if (last) {
      const diff = Date.now() - parseInt(last, 10);
      if (diff < RATE_LIMIT_MS) return { allowed: false, sec: Math.ceil((RATE_LIMIT_MS - diff) / 1000) };
    }
    return { allowed: true };
  }

  async function signRequest(body, timestamp) {
    const secret = window.__HMAC_KEY;
    if (!secret) return null;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(timestamp + ':' + body));
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function fetchCsrfToken() {
    try {
      const res = await fetch('https://api.arman-grp.com/api/csrf-token');
      if (res.ok) { const d = await res.json(); return d.token; }
    } catch (e) { /* silent */ }
    return null;
  }

  function showFeedback(type, message) {
    formFeedback = { type, message };
    setTimeout(() => { formFeedback = { type: '', message: '' }; }, 5000);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const form = e.target;

    // Honeypot
    const trap = form.querySelector('input[name="confirmation"]');
    if (trap && trap.value) {
      await new Promise(r => setTimeout(r, 3000));
      return;
    }

    // Rate limit
    const rl = checkRateLimit();
    if (!rl.allowed) {
      showFeedback('error', `Подождите ${rl.sec} сек. перед повторной отправкой`);
      return;
    }

    submitting = true;

    const data = {};
    new FormData(form).forEach((v, k) => { if (k !== 'confirmation') data[k] = v; });

    try {
      const csrfToken = await fetchCsrfToken();
      const bodyStr = JSON.stringify(data);
      const timestamp = Date.now().toString();
      const headers = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Timestamp': timestamp
      };
      const sig = await signRequest(bodyStr, timestamp);
      if (sig) headers['X-Signature'] = sig;
      if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
      if (formRenderedAt) headers['X-Form-Rendered-At'] = formRenderedAt.toString();

      const res = await fetch('https://api.arman-grp.com/api/form-submit', {
        method: 'POST', headers, body: bodyStr
      });

      if (res.ok) {
        localStorage.setItem('lastFormSubmit', Date.now().toString());
        showFeedback('success', 'Запрос отправлен! Мы свяжемся с вами в течение 24 часов.');
        form.reset();
      } else {
        showFeedback('error', 'Ошибка отправки. Попробуйте позже.');
      }
    } catch {
      showFeedback('error', 'Ошибка сети. Проверьте соединение.');
    } finally {
      submitting = false;
    }
  }
</script>

<div class="page-root" class:light>
  <!-- ===== HEADER ===== -->
  <header class="site-header" class:scrolled>
    <a href="/" class="header-logo" aria-label="Arman Consulting Group">
      <svg viewBox="0 0 130 90" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
        <path d="m77.543 17.286-1.424.086c-11.83.713-20.845 8.66-22.052 19.44-.619 5.521 1.435 11.433 5.495 15.82 1.194 1.289 3.99 3.49 5.512 4.34 6.208 3.463 12.354 3.365 15.188 3.066 3.369-.355 6.856-1.452 9.75-3.066.752-.42 1.814-1.17 2.841-1.976l-5.215-4.229c-1.186.994-2.527 1.823-4.01 2.459-4.027 1.729-8.885 1.41-12.17 0-4.594-1.971-7.854-5.767-9.204-10.713-.487-1.783-.447-5.909.076-7.783 1.26-4.52 4.227-8.091 8.393-10.107 1.86-.899 4.476-1.552 6.247-1.559l.573-.002v-2.888z"/>
        <path d="m10.06 73.881c5.581.399 96.286-.078 104.764-.055.046-.034.089-.08.01-.625-.622-4.287-3.113-8.004-6.85-10.501-2.566-1.716-4.867-2.426-8.563-2.643-4.895-.287-8.593-1.437-12.263-3.813-8.862-5.737-12.214-16.475-8.074-25.863 1.528-3.464 3.83-6.267 7.111-8.658 2.965-2.16 5.834-3.41 9.41-4.097 1.474-.284 2.091-.331 4.446-.338 3.119-.01 4.719.217 7.408 1.055 6.807 2.121 12.331 7.491 14.462 14.057.961 2.962 1.224 7.145.629 9.998-1.272 6.095-5.106 11.384-10.542 14.543l-.655.38 1.308.795c4.525 2.749 8.127 7.461 9.527 12.461.416 1.483.87 4.854.684 5.072-15.19.161-97.647.103-112.838.103 0-.425.025-1.445.025-1.87zm93.738-19.97c5.648-1.527 10.138-6.431 11.242-12.28.32-1.691.242-4.89-.16-6.582-2.112-8.908-11.073-14.15-19.381-11.339-9.384 3.176-13.469 14.49-8.339 23.095 1.882 3.156 5.02 5.716 8.363 6.822 1.717.568 2.698.696 4.969.65 1.73-.036 2.333-.103 3.306-.366z"/>
        <path d="m29.634 59.83c-4.714-.609-9.216-2.6-12.457-5.51-4.227-3.795-6.786-8.787-7.187-14.018-.375-4.884.809-9.263 3.598-13.313 3.767-5.468 9.421-8.822 16.223-9.622 8.644-1.018 17.017 2.541 21.763 9.25.57.807 1.218 1.84 1.44 2.296.221.456.469.884.55.95.081.067.148-2.76.148-6.282V17.18h.882.882v21.428 21.428h-.882-.882v-6.403c0-3.522-.067-6.348-.148-6.282-.081.067-.328.494-.548.95-.614 1.272-2.36 3.63-3.676 4.966-4.944 5.02-12.406 7.506-19.705 6.564zm5.38-5.715c7.967-1.224 13.75-9.088 12.735-17.315-.35-2.838-1.21-5.137-2.742-7.331-6.394-9.16-19.575-8.597-25.346 1.082-1.433 2.405-2.108 4.956-2.109 7.976 0 4.801 1.744 8.778 5.24 11.938 3.286 2.969 7.826 4.325 12.222 3.65z"/>
      </svg>
    </a>
    <div class="header-right">
      <button class="header-theme-btn" onclick={toggleTheme} title={light ? 'Тёмная тема' : 'Светлая тема'}>
        <span class="theme-icon">{light ? '☾' : '☀'}</span>
      </button>
      <button class="header-cta-btn" onclick={openModal}>Заказать бота</button>
    </div>
  </header>

  <!-- ===== HERO ===== -->
  <section class="hero">
    <div class="hero-grain"></div>

    <!-- Left column: text -->
    <div class="hero-text">
      <p class="hero-label">Telegram Bot Platform</p>
      <h1 class="hero-title">
        <span class="t-light">Imho</span><span class="t-gold">Bot</span>
      </h1>
      <p class="hero-desc">
        Бот с ИИ для топ&#8209;менеджмента: стратегии, проекты,
        задачи, риски и отчётность совету директоров.
        Адаптируем под вашу компанию.
      </p>
      <div class="hero-features">
        <div class="hero-feat"><span class="feat-num">01</span><span>Сутки до запуска — неделя до самоулучшающейся системы</span></div>
        <div class="hero-feat"><span class="feat-num">02</span><span>Встроенная готовность к ИИ</span></div>
        <div class="hero-feat"><span class="feat-num">03</span><span>Данные на вашем сервере без подписок — или на нашем</span></div>
      </div>
      <div class="hero-actions">
        <button class="cta-primary" onclick={openModal}>
          <span>Заказать бота</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>
        </button>
        <a class="cta-secondary" href="#demo-section" onclick={(e) => { e.preventDefault(); document.querySelector('.toolbar')?.scrollIntoView({ behavior: 'smooth' }); }}>
          Попробовать демо
        </a>
      </div>
    </div>

    <!-- Right column: pyramid -->
    <div class="hero-visual">
      <div class="hero-glow"></div>
      <img src="./imho-hero.webp" alt="Imho Bot" class="hero-pyramid" />
    </div>
  </section>

  {#if ready}
    <div class="toolbar">
      <button class="tool-btn" onclick={handleReload}>⟳ Начать заново с демо данными</button>
      <button class="tool-btn" onclick={handleReset}>⟲ Начать с ноля</button>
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
</div>

<!-- ===== ORDER MODAL ===== -->
{#if modalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-overlay" onclick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
    <div class="modal-content">
      <button class="modal-close" onclick={closeModal} aria-label="Закрыть">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      <div class="form-header">
        <h2 class="form-title">Заказать бота</h2>
        <p class="form-subtitle">Мы свяжемся с вами в течение 24 часов</p>
      </div>
      <form onsubmit={handleSubmit}>
        <div class="form-field">
          <label for="f-name">Ваши фамилия и имя</label>
          <input type="text" id="f-name" name="name" placeholder="Арман Сулейменов" pattern={"^[а-яА-Яa-zA-ZёЁ\\s-]{2,40}$"} required />
        </div>
        <div class="form-field">
          <label for="f-company">Компания</label>
          <input type="text" id="f-company" name="entity" placeholder="ТОО «Ваша компания»" minlength="2" maxlength="80" required />
        </div>
        <div class="form-field">
          <label for="f-phone">Телефон</label>
          <input type="tel" id="f-phone" name="phone" placeholder="+7 (7xx) xxx-xx-xx" pattern={"^\\+?[0-9()\\s-]{9,18}$"} required />
        </div>
        <div class="form-field">
          <label for="f-scope">Что должен делать бот?</label>
          <select id="f-scope" name="scope">
            <option value="crm">CRM / Управление клиентами</option>
            <option value="pm">Управление проектами и задачами</option>
            <option value="hr">HR / Управление командой</option>
            <option value="sales">Продажи и воронка</option>
            <option value="ops">Операционные процессы</option>
            <option value="other">Другое</option>
          </select>
        </div>
        <div class="form-field">
          <label for="f-users">Кол-во пользователей</label>
          <select id="f-users" name="users">
            <option value="1-5">1–5</option>
            <option value="5-20">5–20</option>
            <option value="20-50">20–50</option>
            <option value="50+">50+</option>
          </select>
        </div>
        <div class="form-field">
          <label for="f-notes">Комментарий <span class="field-opt">(необязательно)</span></label>
          <input type="text" id="f-notes" name="notes" value="Telegram bot" placeholder="Дополнительные пожелания" maxlength="300" />
        </div>
        <!-- Honeypot -->
        <input type="text" name="confirmation" style="position:absolute;left:-5000px;width:1px;height:1px;opacity:0" autocomplete="off" tabindex="-1" aria-hidden="true" />
        <button type="submit" class="form-submit" disabled={submitting}>
          <span>{submitting ? 'Отправка...' : 'Отправить заявку'}</span>
          {#if !submitting}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>
          {/if}
        </button>
        {#if formFeedback.type}
          <div class="form-feedback {formFeedback.type}" role="alert">{formFeedback.message}</div>
        {/if}
      </form>
    </div>
  </div>
{/if}

<style>
  .page-root {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    background: var(--page-bg);
    padding: calc(72px + 1.5rem) 1rem 2rem;
    user-select: none;
    transition: background 0.3s ease;
  }

  /* =========================================================
     HEADER — Fixed top bar, ACG logo + theme + CTA
     ========================================================= */

  .site-header {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 72px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 clamp(20px, 5vw, 60px);
    background: var(--page-bg);
    z-index: 100;
    transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .site-header::after {
    content: '';
    position: absolute;
    bottom: 0;
    left: 5%;
    right: 5%;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--page-border-hover), transparent);
    transition: opacity 0.3s ease;
  }

  .site-header.scrolled {
    height: 56px;
    background: var(--header-scroll-bg);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }

  .header-logo {
    display: flex;
    align-items: center;
  }

  .header-logo svg {
    height: 40px;
    width: auto;
    color: var(--page-text);
    transition: height 0.3s ease, color 0.3s ease;
  }

  .site-header.scrolled .header-logo svg {
    height: 32px;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .header-theme-btn {
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--ghost-bg);
    border: 1px solid var(--page-border);
    border-radius: 8px;
    cursor: pointer;
    color: var(--page-text-dim);
    font-size: 16px;
    transition: all 0.2s ease;
  }

  .header-theme-btn:hover {
    background: var(--ghost-border);
    color: var(--page-text);
    border-color: var(--page-border-hover);
  }

  .header-cta-btn {
    padding: 9px 22px;
    font-family: 'Inter', sans-serif;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #0D0C0B;
    background: var(--gold);
    border: none;
    border-radius: 100px;
    cursor: pointer;
    transition: all 0.3s ease;
  }

  .header-cta-btn:hover {
    background: var(--gold-light);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(212, 175, 55, 0.3);
  }

  /* =========================================================
     HERO — Two-column: text left, pyramid right
     ========================================================= */

  .hero {
    position: relative;
    width: 100%;
    max-width: 1080px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3rem;
    align-items: center;
    padding: 1rem 2rem 2.5rem;
    margin-bottom: 1.25rem;
    overflow: visible;
  }

  .hero-grain {
    position: absolute;
    inset: -60px -120px;
    opacity: var(--hero-grain-opacity);
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
    background-size: 200px 200px;
    pointer-events: none;
    z-index: 0;
    mix-blend-mode: overlay;
  }

  /* -- Left column: text -- */

  .hero-text {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .hero-label {
    font-family: 'Inter', sans-serif;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--gold);
    margin: 0;
    opacity: 0.8;
    transition: color 0.3s ease;
    animation: fade-up 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.1s both;
  }

  .hero-title {
    font-family: 'Playfair Display', Georgia, serif;
    font-size: clamp(2.8rem, 6vw, 4.5rem);
    line-height: 0.95;
    letter-spacing: -0.035em;
    margin: 0;
    animation: fade-up 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.18s both;
  }

  .t-light {
    font-weight: 400;
    font-style: italic;
    color: var(--page-text);
    transition: color 0.3s ease;
  }

  .t-gold {
    font-weight: 800;
    color: var(--gold);
    transition: color 0.3s ease;
  }

  .hero-desc {
    font-size: clamp(0.85rem, 1.3vw, 0.95rem);
    line-height: 1.7;
    color: var(--page-text-dim);
    margin: 0;
    max-width: 440px;
    transition: color 0.3s ease;
    animation: fade-up 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.26s both;
  }

  /* -- Numbered features -- */

  .hero-features {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    animation: fade-up 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.34s both;
  }

  .hero-feat {
    display: flex;
    align-items: baseline;
    gap: 0.625rem;
    font-size: 0.78rem;
    color: var(--page-text-dim);
    transition: color 0.3s ease;
  }

  .feat-num {
    font-family: 'Playfair Display', Georgia, serif;
    font-size: 0.85rem;
    font-weight: 800;
    color: var(--gold);
    flex-shrink: 0;
    min-width: 1.6rem;
    line-height: 1;
  }

  /* -- CTA buttons -- */

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.25rem;
    animation: fade-up 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.42s both;
  }

  .cta-primary {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1.5rem;
    background: var(--gold);
    color: #0D0C0B;
    border: 1px solid var(--gold);
    font-family: 'Inter', sans-serif;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    border-radius: 0;
  }

  .cta-primary:hover {
    background: var(--gold-light);
    border-color: var(--gold-light);
    transform: translateY(-1px);
    box-shadow: 0 6px 20px rgba(212, 175, 55, 0.35);
  }

  .cta-primary svg {
    transition: transform 0.3s ease;
  }
  .cta-primary:hover svg {
    transform: translateX(3px);
  }

  .cta-secondary {
    display: inline-flex;
    align-items: center;
    padding: 0.75rem 1.5rem;
    background: transparent;
    color: var(--page-text-dim);
    border: 1px solid var(--page-border-hover);
    font-family: 'Inter', sans-serif;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-decoration: none;
    cursor: pointer;
    transition: all 0.3s ease;
    border-radius: 0;
  }

  .cta-secondary:hover {
    border-color: var(--gold);
    color: var(--gold);
    transform: translateY(-1px);
  }

  /* -- Right column: pyramid -- */

  .hero-visual {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    animation: fade-up 1.1s cubic-bezier(0.16, 1, 0.3, 1) 0s both;
  }

  .hero-glow {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 320px;
    height: 320px;
    border-radius: 50%;
    background: radial-gradient(circle, var(--sigil-glow) 0%, transparent 70%);
    filter: blur(40px);
    pointer-events: none;
    animation: glow-breathe 8s ease-in-out infinite;
  }

  .hero-pyramid {
    position: relative;
    width: 100%;
    max-width: 380px;
    height: auto;
    object-fit: contain;
    pointer-events: none;
    filter: var(--sigil-filter);
    opacity: var(--sigil-opacity);
    transition: filter 0.4s ease, opacity 0.4s ease;
  }

  .page-root.light .hero-pyramid {
    mix-blend-mode: multiply;
  }

  @keyframes fade-up {
    from { opacity: 0; transform: translateY(18px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @keyframes glow-breathe {
    0%, 100% { opacity: 0.4; transform: translate(-50%, -50%) scale(1); }
    50% { opacity: 0.75; transform: translate(-50%, -50%) scale(1.06); }
  }

  /* -- Hero responsive -- */

  @media (max-width: 768px) {
    .hero {
      grid-template-columns: 1fr;
      gap: 2rem;
      padding: 0.5rem 1.25rem 2rem;
      text-align: center;
    }

    .hero-text {
      align-items: center;
      order: 2;
    }

    .hero-desc {
      max-width: 100%;
    }

    .hero-features {
      align-items: center;
    }

    .hero-visual {
      order: 1;
    }

    .hero-pyramid {
      max-width: 240px;
    }

    .hero-glow {
      width: 200px;
      height: 200px;
    }

    .hero-actions {
      justify-content: center;
    }
  }

  /* =========================================================
     ORDER MODAL
     ========================================================= */

  .modal-overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(13, 12, 11, 0.75);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    z-index: 1000;
    animation: modal-fade 0.3s ease;
  }

  @keyframes modal-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .modal-content {
    position: relative;
    width: 520px;
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 40px);
    overflow-y: auto;
    padding: 40px;
    border-radius: 20px;
    background: var(--page-bg);
    color: var(--page-text);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4);
    animation: modal-slide 0.4s cubic-bezier(0.16, 1, 0.3, 1);
    transition: background 0.3s ease, color 0.3s ease;
  }

  @keyframes modal-slide {
    from { opacity: 0; transform: translateY(24px) scale(0.96); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .modal-close {
    position: absolute;
    top: 16px;
    right: 16px;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: var(--ghost-bg);
    border-radius: 10px;
    cursor: pointer;
    color: var(--page-text-dim);
    transition: all 0.2s ease;
  }
  .modal-close:hover {
    background: var(--ghost-border);
    transform: rotate(90deg);
  }

  .form-header {
    margin-bottom: 28px;
    padding-bottom: 20px;
    border-bottom: 1px solid var(--page-border);
  }

  .form-title {
    font-family: 'Playfair Display', Georgia, serif;
    font-size: 1.75rem;
    font-weight: 700;
    margin: 0 0 6px;
    color: var(--page-text);
    transition: color 0.3s ease;
  }

  .form-subtitle {
    font-size: 0.8rem;
    color: var(--page-text-dim);
    margin: 0;
    transition: color 0.3s ease;
  }

  .form-field {
    margin-bottom: 18px;
  }

  .form-field label {
    display: block;
    margin-bottom: 6px;
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--page-text-dim);
    transition: color 0.3s ease;
  }

  .field-opt {
    font-weight: 400;
    text-transform: none;
    opacity: 0.6;
  }

  .form-field input,
  .form-field select {
    width: 100%;
    height: 46px;
    padding: 0 16px;
    border-radius: 10px;
    border: 2px solid var(--page-border);
    background: var(--ghost-bg);
    color: var(--page-text);
    font-size: 0.875rem;
    font-family: 'Inter', sans-serif;
    transition: all 0.2s ease;
  }

  .form-field input:focus,
  .form-field select:focus {
    outline: none;
    border-color: var(--gold);
    box-shadow: 0 0 0 3px rgba(212, 175, 55, 0.1);
  }

  .form-field input::placeholder {
    color: var(--input-placeholder);
  }

  .form-submit {
    margin-top: 24px;
    width: 100%;
    height: 52px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 0 24px;
    border-radius: 14px;
    background: var(--gold);
    color: #0D0C0B;
    border: none;
    font-weight: 700;
    font-size: 0.8rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .form-submit:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 10px 28px rgba(212, 175, 55, 0.4);
  }

  .form-submit:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .form-submit svg {
    transition: transform 0.3s ease;
  }
  .form-submit:hover:not(:disabled) svg {
    transform: translateX(3px);
  }

  .form-feedback {
    padding: 14px 18px;
    border-radius: 10px;
    margin-top: 16px;
    font-size: 0.85rem;
    font-weight: 600;
    text-align: center;
    line-height: 1.5;
    animation: modal-slide 0.3s ease;
  }

  .form-feedback.success {
    background: linear-gradient(135deg, rgba(34, 197, 94, 0.15) 0%, rgba(74, 222, 128, 0.1) 100%);
    color: #22c55e;
    border: 1px solid rgba(34, 197, 94, 0.3);
  }

  .form-feedback.error {
    background: linear-gradient(135deg, rgba(239, 68, 68, 0.15) 0%, rgba(248, 113, 113, 0.1) 100%);
    color: #ef4444;
    border: 1px solid rgba(239, 68, 68, 0.3);
  }

  /* ===== NON-HERO STYLES ===== */

  .demo-layout {
    display: flex;
    align-items: flex-start;
    gap: 20px;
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

  /* (theme toggle moved to header) */

  /* --- Tabs: hidden on wide screens --- */
  .tab-bar {
    display: none;
  }

  /* --- Narrow screen: tabs + single phone --- */
  @media (max-width: 900px) {
    .page-root {
      padding-top: calc(56px + 1rem);
    }

    .site-header {
      height: 56px;
      padding: 0 16px;
    }

    .site-header.scrolled {
      height: 48px;
    }

    .header-logo svg {
      height: 32px;
    }

    .site-header.scrolled .header-logo svg {
      height: 28px;
    }

    .header-cta-btn {
      padding: 7px 16px;
      font-size: 11px;
    }

    .hero {
      margin-bottom: 1rem;
    }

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

  /* --- Modal responsive --- */
  @media (max-width: 540px) {
    .modal-content {
      padding: 28px 20px;
      border-radius: 16px;
    }
  }
</style>
