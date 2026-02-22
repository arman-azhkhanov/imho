// =============================================================================
// Chat Engine — FSM + DataScript (Single Source of Truth) + CQS
// =============================================================================
//
// Architecture:
//   CQS:  Queries return data (no side effects). Commands mutate state.
//   FSM:  Interaction state in DataScript session entity (not in JS objects).
//   SoT:  DataScript = single source of truth for domain + session state.
//
// FSM States (session/state):
//   idle          — default, no pending interaction
//   input         — waiting for text; ctx.action → dispatchInput handler
//   flow          — multi-step wizard; ctx = { flowId, step, flowCtx }
//   scoring-lead  — lead scoring session; ctx = { engId, phase }
//
// UI messages ($state array) are the ONLY state outside DataScript.
// =============================================================================
import * as db from './db.js';

// ---------------------------------------------------------------------------
// Core — EngineCtx (messages only) + multi-user registry
// ---------------------------------------------------------------------------
const _engines = new Map();
let _spawnedUsers = $state([]);

class EngineCtx {
  messages = $state([]);
  chatId;
  constructor(chatId) { this.chatId = chatId; }
}

function ctx(chatId) { return _engines.get(chatId); }

// ---------------------------------------------------------------------------
// FSM — queries + commands (DataScript session entity)
// ---------------------------------------------------------------------------

/** Query: read FSM state for chat. Returns { state, ctx }. */
function fsmGet(chatId) {
  const sid = db.q(`[:find ?s . :where [?s "session/chat-id" ${chatId}]]`);
  if (!sid) return { state: 'idle', ctx: {} };
  const s = db.pull('["session/state", "session/ctx"]', sid);
  return {
    state: s?.['session/state'] || 'idle',
    ctx: s?.['session/ctx'] ? JSON.parse(s['session/ctx']) : {},
  };
}

/** Query: current in-progress task for chat user. */
function currentTask(chatId) {
  return db.q(`[:find ?t . :where [?t "task/assigned-to" ?p] [?p "party/chat-id" ${chatId}] [?t "task/status" "in-progress"]]`);
}

/** Command: transition FSM to new state. */
function transition(chatId, state, fctx = {}) {
  db.transact([{
    'session/chat-id': chatId,
    'session/state': state,
    'session/ctx': JSON.stringify(fctx),
  }]);
}

/** Command: reset FSM to idle. */
function idle(chatId) { transition(chatId, 'idle'); }

// ---------------------------------------------------------------------------
// Public API — reactive getters (queries)
// ---------------------------------------------------------------------------
export function getMessages(chatId) { return ctx(chatId)?.messages || []; }
export function getWaitingFor(chatId) { return fsmGet(chatId).state === 'input' ? true : null; }
export function getSpawnedUsers() { return _spawnedUsers; }

// ---------------------------------------------------------------------------
// Message helpers (commands)
// ---------------------------------------------------------------------------
function timeNow() {
  return new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
}

function pushBot(c, text, buttons = null) {
  c.messages = [...c.messages, { from: 'bot', text, buttons, id: Date.now() + Math.random(), time: timeNow() }];
}

function pushUser(c, text) {
  c.messages = [...c.messages, { from: 'user', text, id: Date.now() + Math.random(), time: timeNow() }];
}

// ---------------------------------------------------------------------------
// Spawn hook — command
// ---------------------------------------------------------------------------
function maybeSpawnUser(callerChatId, partyId, notifText) {
  const party = db.pull('["party/chat-id", "db/name"]', partyId);
  const chatId = party?.['party/chat-id'];
  if (!chatId || chatId === callerChatId || _engines.has(chatId)) return;
  _engines.set(chatId, new EngineCtx(chatId));
  init(chatId);
  const c2 = ctx(chatId);
  if (notifText) {
    c2.messages = [];
    pushBot(c2, notifText);
    showMainMenu(c2);
  }
  _spawnedUsers = [..._spawnedUsers, chatId];
}

// ---------------------------------------------------------------------------
// Init — command
// ---------------------------------------------------------------------------
export function init(chatId) {
  if (!_engines.has(chatId)) {
    _engines.set(chatId, new EngineCtx(chatId));
  }
  const c = ctx(chatId);
  c.messages = [];
  idle(chatId);
  showMainMenu(c);
}

export function resetEngine(mainChatId, { onboarding = true } = {}) {
  // Keep existing EngineCtx to preserve $state reactivity for bound components
  for (const [id, eng] of _engines) {
    eng.messages = [];
  }
  _spawnedUsers = [];
  if (!_engines.has(mainChatId)) {
    _engines.set(mainChatId, new EngineCtx(mainChatId));
  }
  const c = ctx(mainChatId);
  idle(mainChatId);
  if (onboarding) {
    startOnboarding(c);
  } else {
    showMainMenu(c);
  }
}

// ---------------------------------------------------------------------------
// Onboarding — greeting, name input, animated intro
// ---------------------------------------------------------------------------
function startOnboarding(c) {
  _onboardingDone = false;
  pushBot(c, '👋 Привет! Я — Imho Bot.\nВаш персональный ассистент для управления проектами, лидами и задачами.');
  setTimeout(() => {
    pushBot(c, 'Как вас зовут?');
    transition(c.chatId, 'input', { action: 'onboard-name' });
  }, 600);
}

let _onboardingDone = false;

function finishOnboarding(c, name) {
  if (_onboardingDone) return;
  _onboardingDone = true;

  const userId = db.currentUser(c.chatId);
  if (userId) {
    db.transact([[':db/add', userId, 'db/name', name]]);
  }

  pushBot(c, `Приятно познакомиться, ${name}! 🤝`);

  const lines = [
    [600,  '📋 Вот что я умею:'],
    [400,  '• Управлять задачами и бэклогом\n• Вести воронку лидов\n• Координировать проекты\n• Оценивать стратегические инициативы\n• Контролировать договоры и бухгалтерию'],
    [500,  'Давайте начнём! 🚀'],
  ];

  let delay = 200;
  for (const [pause, text] of lines) {
    delay += pause;
    setTimeout(() => pushBot(c, text), delay);
  }
  setTimeout(() => showMainMenu(c), delay + 400);
}

// ---------------------------------------------------------------------------
// Entry: button click — command dispatcher
// ---------------------------------------------------------------------------
export function handleCallback(chatId, callbackData) {
  const c = ctx(chatId);
  if (!c) return;
  // Text input expectation cancelled by any button click
  if (fsmGet(chatId).state === 'input') idle(chatId);

  const parts = callbackData.split(':');
  const prefix = parts[0];
  const action = parts[1];
  const rest = parts.slice(2);

  // Route based on prefix
  switch (prefix) {
    case 'menu': return showMainMenu(c);
    case 'tasks': return routeTasks(c, action, rest);
    case 'action': return routeAction(c, action, rest);
    case 'task': return routeTask(c, action, rest);
    case 'proj': return routeProjects(c, action, rest);
    case 'pedit': return routeProjectEdit(c, action, rest);
    case 'milestone': return routeMilestones(c, action, rest);
    case 'eng': return routeEngagement(c, action, rest);
    case 'si': return routeInitiatives(c, action, rest);
    case 'siscore': return routeInitiativeScore(c, parts);
    case 'siedit': return routeInitiativeEdit(c, action, rest);
    case 'ct': return routeContracts(c, action, rest);
    case 'ctedit': return routeContractEdit(c, action, rest);
    case 'ctappr': return routeApproval(c, action, rest);
    case 'acc': return routeAccounting(c, action, rest);
    case 'tmember': return routeTeam(c, action, rest);
    case 'flow': return routeFlow(c, action, rest);
    case 'score': return routeScore(c, action, rest);
    case 'scoremode': return routeScoreMode(c, action, rest);
    case 'scoreq': return routeScoreQuestion(c, action, rest);
    case 'ledit': return routeLeadEdit(c, action, rest);
    case 'svc': return routeServicePicker(c, action, rest);
    case 'typical': return routeTypicalTasks(c, action, rest);
    case 'tax': return routeTax(c, action, rest);
    case 'settings': return routeSettings(c, action, rest);
    case 'progress': return handleProgress(c, action);
    case 'lang': return handleLanguage(c, action);
    default:
      pushBot(c, `Неизвестная команда: ${callbackData}`);
  }
}

// ---------------------------------------------------------------------------
// Entry: text input — command
// ---------------------------------------------------------------------------
export function handleTextInput(chatId, text) {
  const c = ctx(chatId);
  if (!c) return;
  pushUser(c, text);
  const { state, ctx: fc } = fsmGet(chatId);
  if (state === 'input') {
    idle(chatId);
    dispatchInput(c, fc, text);
  }
}

// ---------------------------------------------------------------------------
// Entry: slash command — command
// ---------------------------------------------------------------------------
export function handleCommand(chatId, cmd) {
  const c = ctx(chatId);
  if (!c) return;
  switch (cmd) {
    case '/start': case '/menu': return showMainMenu(c);
    case '/tasks': return routeTasks(c, 'hub', []);
    case '/leads': return showLeadsHub(c);
    case '/projects': return showProjectsList(c);
    case '/initiatives': return showInitiativesList(c);
    case '/contracts': return showContractsHub(c);
    case '/accounting': return showAccountingHub(c);
    case '/settings': return showSettingsMenu(c);
    case '/cancel':
      idle(c.chatId);
      pushBot(c, 'Действие отменено.');
      showMainMenu(c);
      return;
    default:
      pushBot(c, 'Неизвестная команда.');
  }
}

// ---------------------------------------------------------------------------
// Text Input Dispatcher — central handler for all text inputs (command)
// CQS: each case is a command (mutates DataScript, pushes messages)
// ---------------------------------------------------------------------------
function dispatchInput(c, fc, text) {
  switch (fc.action) {
    case 'create-task': {
      const userId = db.currentUser(c.chatId);
      const datom = { 'db/entity-type': 'task', 'db/name': text, 'task/status': 'backlog', 'task/assigned-to': userId, 'task/owner': userId };
      if (fc.project) datom['task/engagement'] = fc.project;
      db.transact([datom]);
      pushBot(c, `Задача создана: "${text}"\nСтатус: в бэклоге`);
      showMainMenu(c);
      break;
    }
    case 'create-project': {
      const userId = db.currentUser(c.chatId);
      const r = db.transact([{ 'db/entity-type': 'engagement', 'db/name': text, 'engagement/is-project?': true, 'engagement/phase': 'requirements' }]);
      const eid = r.tempids[Object.keys(r.tempids)[0]];
      if (eid) {
        db.transact([{ 'assignment/party': userId, 'assignment/engagement': eid, 'assignment/raci': 'responsible' }]);
        pushBot(c, `Проект "${text}" создан.`);
        showProjectCard(c, eid);
      }
      break;
    }
    case 'create-lead': {
      const userId = db.currentUser(c.chatId);
      const r = db.transact([{ 'db/entity-type': 'engagement', 'db/name': text, 'engagement/phase': 'lead', 'engagement/source-type': 'telegram', 'engagement/contact-name': text }]);
      const eid = r.tempids[Object.keys(r.tempids)[0]];
      if (eid && userId) {
        db.transact([{ 'assignment/party': userId, 'assignment/engagement': eid, 'assignment/raci': 'responsible' }]);
      }
      pushBot(c, `Лид "${text}" создан.`);
      showMyLeads(c);
      break;
    }
    case 'create-initiative': {
      db.transact([{ 'db/entity-type': 'strategic-initiative', 'db/name': text }]);
      pushBot(c, `Инициатива "${text}" создана.`);
      showInitiativesList(c);
      break;
    }
    case 'create-approval-step': {
      const count = db.q('[:find (count ?s) . :in $ ?c :where [?s "approval-step/contract" ?c]]', fc.contractId) || 0;
      db.transact([{ 'approval-step/contract': fc.contractId, 'approval-step/name': text, 'approval-step/order': count + 1, 'approval-step/completed?': false }]);
      pushBot(c, 'Шаг добавлен.');
      showApprovalList(c, fc.contractId);
      break;
    }
    case 'create-typical-task': {
      const userId = db.currentUser(c.chatId);
      const existing = db.q('[:find (count ?t) . :in $ ?p :where [?t "typical-task/party" ?p]]', userId) || 0;
      if (existing >= 5) { pushBot(c, 'Максимум 5 типовых задач.'); showTypicalTasks(c); break; }
      db.transact([{ 'db/entity-type': 'typical-task', 'db/name': text, 'typical-task/party': userId, 'typical-task/name': text, 'typical-task/slot': existing + 1 }]);
      pushBot(c, `Типовая задача "${text}" добавлена.`);
      showTypicalTasks(c);
      break;
    }
    case 'edit-field': {
      db.transact([[':db/add', fc.id, fc.attr, text]]);
      pushBot(c, 'Сохранено.');
      navigateReturn(c, fc);
      break;
    }
    case 'edit-number': {
      const num = parseFloat(text);
      if (!isNaN(num)) db.transact([[':db/add', fc.id, fc.attr, num]]);
      pushBot(c, 'Сохранено.');
      navigateReturn(c, fc);
      break;
    }
    case 'edit-percent': {
      const num = parseFloat(text);
      if (!isNaN(num) && num >= 0 && num <= 100) {
        db.transact([[':db/add', fc.id, fc.attr, num / 100]]);
      }
      pushBot(c, 'Сохранено.');
      navigateReturn(c, fc);
      break;
    }
    case 'milestone-name': {
      transition(c.chatId, 'input', { action: 'milestone-date', engId: fc.engId, name: text });
      pushBot(c, 'Введите дату дедлайна (дд.мм.гггг) или "-" чтобы пропустить:');
      break;
    }
    case 'milestone-date': {
      const count = db.q('[:find (count ?w) . :in $ ?e :where [?w "wbs/engagement" ?e]]', fc.engId) || 0;
      const datom = { 'db/name': fc.name, 'wbs/engagement': fc.engId, 'wbs/order': count + 1, 'wbs/completed?': false };
      if (text !== '-') datom['wbs/due-date'] = text;
      db.transact([datom]);
      pushBot(c, 'Майлстоун добавлен.');
      showMilestones(c, fc.engId);
      break;
    }
    case 'flow-text': {
      const flow = FLOWS[fc.flowId];
      if (!flow) break;
      const step = flow.steps[fc.step];
      const flowCtx = { ...(fc.flowCtx || {}) };
      flowCtx[step.id] = text;
      const nextStep = fc.step + 1;
      if (nextStep < flow.steps.length) {
        transition(c.chatId, 'flow', { flowId: fc.flowId, step: nextStep, flowCtx });
        showFlowStep(c, fc.flowId, nextStep, flowCtx);
      } else {
        FLOW_ACTIONS[flow.action]?.(c, flowCtx);
      }
      break;
    }
    case 'scoring-comment': {
      const scoreEntity = db.q('[:find ?s . :in $ ?e ?c :where [?s "engagement-score/engagement" ?e] [?s "engagement-score/criterion" ?c]]', fc.engId, fc.criterionId);
      if (scoreEntity) db.transact([[':db/add', scoreEntity, 'engagement-score/notes', text]]);
      transition(c.chatId, 'scoring-lead', { engId: fc.engId, phase: fc.phase });
      advanceScoring(c, fc.engId, fc.idx, fc.phase);
      break;
    }
    case 'onboard-name': {
      const trimmed = text.trim();
      if (!trimmed) { pushBot(c, 'Пожалуйста, введите ваше имя.'); return; }
      finishOnboarding(c, trimmed);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Navigation return — dispatches to the right screen after edit (command)
// ---------------------------------------------------------------------------
function navigateReturn(c, fc) {
  switch (fc.returnTo) {
    case 'project-card': return showProjectCard(c, fc.returnId);
    case 'lead-card': return showLeadCard(c, fc.returnId);
    case 'initiative-card': return showInitiativeCard(c, fc.returnId);
    case 'contract-card': return showContractCard(c, fc.returnId);
    case 'financial-card': return showFinancialCard(c, fc.returnId);
    case 'approval-list': return showApprovalList(c, fc.returnId);
    case 'tax-calendar': return showTaxCalendar(c);
    default: return showMainMenu(c);
  }
}

// ======================================================================
// MAIN MENU
// ======================================================================
function showMainMenu(c) {
  const task = currentTask(c.chatId);
  if (task) {
    const t = db.pull('["db/name", "task/progress"]', task);
    const name = t?.['db/name'] || 'Задача';
    const prog = t?.['task/progress'];
    const progStr = prog ? ` (${Math.round(prog * 100)}%)` : '';
    pushBot(c, `▶️ В работе: "${name}"${progStr}`, [
      [{ text: '⬅️ В очередь', cb: 'action:return' }, { text: '✅ Завершить', cb: 'action:done' }],
    ]);
  } else {
    pushBot(c, 'Нет активной задачи.', [
      [{ text: '📋 Задачи', cb: 'tasks:hub' }, { text: '📨 Лиды', cb: 'eng:hub' }],
      [{ text: '📂 Проекты', cb: 'proj:my' }, { text: '🎯 Инициативы', cb: 'si:hub' }],
      [{ text: '📄 Договоры', cb: 'ct:hub' }, { text: '💰 Бухгалтерия', cb: 'acc:hub' }],
      [{ text: '⚙️ Настройки', cb: 'settings:menu' }],
    ]);
  }
}

// ======================================================================
// TASKS
// ======================================================================
function routeTasks(c, action, args) {
  switch (action) {
    case 'hub': return showTasksHub(c);
    case 'backlog': return showBacklogList(c);
    case 'take': return showBacklogSelect(c);
    case 'create': return showProjectsForTask(c);
    default: pushBot(c, 'Задачи: неизвестная команда');
  }
}

function showTasksHub(c) {
  const task = currentTask(c.chatId);
  if (task) {
    const t = db.pull('["db/name", "task/progress"]', task);
    const name = t?.['db/name'] || 'Задача';
    const prog = t?.['task/progress'];
    const progStr = prog ? ` (${Math.round(prog * 100)}%)` : '';
    pushBot(c, `📋 Задачи\n\n▶️ В работе: "${name}"${progStr}`, [
      [{ text: '⬅️ В очередь', cb: 'action:return' }, { text: '✅ Завершить', cb: 'action:done' }],
      [{ text: '🚶 Взять из бэклога', cb: 'tasks:take' }, { text: '⭐ Типовые', cb: 'typical:list' }],
      [{ text: '📆 Запланировать', cb: 'tasks:create' }, { text: '🏃 Срочная', cb: 'action:urgent' }],
      [{ text: '📋 Для другого', cb: 'flow:start:create-task-for' }, { text: '🔄 Назначить', cb: 'flow:start:assign-task' }],
      [{ text: '📂 Мои проекты', cb: 'proj:my' }],
      [{ text: '🎯 Инициативы', cb: 'si:hub' }, { text: '📄 Договоры', cb: 'ct:hub' }, { text: '💰 Бухгалтерия', cb: 'acc:hub' }],
    ]);
  } else {
    pushBot(c, '📋 Задачи', [
      [{ text: '🚶 Взять из бэклога', cb: 'tasks:take' }, { text: '⭐ Типовые', cb: 'typical:list' }],
      [{ text: '📆 Запланировать', cb: 'tasks:create' }, { text: '🏃 Срочная', cb: 'action:urgent' }],
      [{ text: '📋 Для другого', cb: 'flow:start:create-task-for' }, { text: '🔄 Назначить', cb: 'flow:start:assign-task' }],
      [{ text: '📂 Мои проекты', cb: 'proj:my' }],
      [{ text: '🎯 Инициативы', cb: 'si:hub' }, { text: '📄 Договоры', cb: 'ct:hub' }, { text: '💰 Бухгалтерия', cb: 'acc:hub' }],
    ]);
  }
}

function showBacklogList(c) {
  const tasks = db.q(`[:find [(pull ?t [":db/id", "db/name", "task/progress"]) ...] :where [?t "task/assigned-to" ?p] [?p "party/chat-id" ${c.chatId}] [?t "task/status" "backlog"]]`);
  if (!tasks?.length) {
    pushBot(c, 'Бэклог пуст.', [[{ text: '📆 Создать задачу', cb: 'tasks:create' }], [{ text: '◀️ Задачи', cb: 'tasks:hub' }]]);
    return;
  }
  const lines = tasks.map((t, i) => {
    const prog = t['task/progress'];
    const ps = prog ? ` (${Math.round(prog * 100)}%)` : '';
    return `${i + 1}. ${t['db/name']}${ps}`;
  });
  pushBot(c, `Бэклог:\n\n${lines.join('\n')}`, [
    ...tasks.slice(0, 8).map(t => [{ text: `▶ ${(t['db/name'] || '?').slice(0, 25)}`, cb: `task:select:${t[':db/id']}` }]),
    [{ text: '◀️ Задачи', cb: 'tasks:hub' }],
  ]);
}

function showBacklogSelect(c) {
  showBacklogList(c);
}

function showProjectsForTask(c) {
  const projects = db.q(`[:find [(pull ?e [":db/id", "db/name"]) ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${c.chatId}] [?a "assignment/engagement" ?e] [?e "engagement/is-project?" true]]`);
  const btns = projects?.slice(0, 8).map(p => [{ text: (p['db/name'] || '?').slice(0, 25), cb: `task:proj:${p[':db/id']}` }]) || [];
  btns.push([{ text: '❌ Без проекта', cb: 'task:proj:none' }]);
  btns.push([{ text: '◀️ Задачи', cb: 'tasks:hub' }]);
  pushBot(c, 'Выберите проект для задачи:', btns);
}

function routeTask(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'select':
      if (id) startTask(c, id);
      return;
    case 'proj':
      transition(c.chatId, 'input', { action: 'create-task', project: args[0] === 'none' ? null : id });
      pushBot(c, 'Введите название задачи:\n\n(или /cancel для отмены)');
      return;
    default: pushBot(c, 'task: unknown');
  }
}

function startTask(c, taskId) {
  const cur = currentTask(c.chatId);
  if (cur) {
    db.transact([[':db/add', cur, 'task/status', 'backlog']]);
  }
  db.transact([[':db/add', taskId, 'task/status', 'in-progress']]);
  const t = db.pull('["db/name"]', taskId);
  pushBot(c, `Задача взята в работу:\n"${t?.['db/name']}"`);
  showMainMenu(c);
}

function routeAction(c, action) {
  switch (action) {
    case 'done': {
      const task = currentTask(c.chatId);
      if (task) {
        db.transact([[':db/add', task, 'task/status', 'done']]);
        pushBot(c, '✅ Задача завершена!');
        showMainMenu(c);
      }
      return;
    }
    case 'return':
      pushBot(c, 'Укажите прогресс выполнения:', [
        [{ text: '10%', cb: 'progress:10' }, { text: '30%', cb: 'progress:30' }, { text: '50%', cb: 'progress:50' }],
        [{ text: '70%', cb: 'progress:70' }, { text: '80%', cb: 'progress:80' }, { text: '90%', cb: 'progress:90' }],
        [{ text: '◀️ Назад', cb: 'tasks:hub' }],
      ]);
      return;
    case 'urgent': {
      const userId = db.currentUser(c.chatId);
      const ts = new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
      const cur = currentTask(c.chatId);
      if (cur) {
        db.transact([[':db/add', cur, 'task/status', 'backlog']]);
      }
      db.transact([{ 'db/entity-type': 'task', 'db/name': `Звонок/Встреча ${ts}`, 'task/status': 'in-progress', 'task/assigned-to': userId, 'task/owner': userId }]);
      pushBot(c, `🏃 Срочная задача создана: "Звонок/Встреча ${ts}"`);
      showMainMenu(c);
      return;
    }
  }
}

function handleProgress(c, val) {
  const task = currentTask(c.chatId);
  if (task) {
    const p = parseInt(val) / 100;
    db.transact([
      [':db/add', task, 'task/progress', p],
      [':db/add', task, 'task/status', 'backlog'],
    ]);
    pushBot(c, `Задача возвращена в очередь (прогресс: ${val}%)`);
    showMainMenu(c);
  }
}

// ======================================================================
// PROJECTS
// ======================================================================
function routeProjects(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'my': return showProjectsList(c);
    case 'card': return showProjectCard(c, id);
    case 'create':
      transition(c.chatId, 'input', { action: 'create-project' });
      pushBot(c, 'Введите название проекта:\n\n(или /cancel для отмены)');
      return;
  }
}

function showProjectsList(c) {
  const projects = db.q(`[:find [(pull ?e [":db/id", "db/name", "engagement/phase"]) ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${c.chatId}] [?a "assignment/engagement" ?e] [?e "engagement/is-project?" true]]`);
  const icons = { won: '🏆', requirements: '📝', planning: '📐', execution: '⚙️', closing: '📦' };
  if (!projects?.length) {
    pushBot(c, '📂 У вас нет проектов.', [[{ text: '📂 Новый проект', cb: 'proj:create' }], [{ text: '◀️ Задачи', cb: 'tasks:hub' }]]);
    return;
  }
  const lines = projects.map((p, i) => {
    const phase = p['engagement/phase'] || 'won';
    return `${i + 1}. ${p['db/name']} ${icons[phase] || ''} [${phase}]`;
  });
  const btns = projects.slice(0, 8).map(p => {
    const icon = icons[p['engagement/phase']] || '';
    return [{ text: `${icon} ${(p['db/name'] || '?').slice(0, 20)}`, cb: `proj:card:${p[':db/id']}` }];
  });
  btns.push([{ text: '📂 Новый проект', cb: 'proj:create' }]);
  btns.push([{ text: '◀️ Задачи', cb: 'tasks:hub' }]);
  pushBot(c, `📂 Мои проекты (${projects.length}):\n\n${lines.join('\n')}`, btns);
}

function showProjectCard(c, eid) {
  const e = db.pull('["*"]', eid);
  const name = e?.['db/name'] || '?';
  const phase = e?.['engagement/phase'] || '?';
  const entity = e?.['engagement/contact-entity'] || '—';
  const scope = e?.['engagement/scope'] || '—';
  const risks = e?.['engagement/risks'] || '—';
  // Team count
  const teamCount = db.q('[:find (count ?a) . :in $ ?e :where [?a "assignment/engagement" ?e]]', eid) || 0;
  // Milestones
  const msTotal = db.q('[:find (count ?w) . :in $ ?e :where [?w "wbs/engagement" ?e]]', eid) || 0;
  const msDone = db.q('[:find (count ?w) . :in $ ?e :where [?w "wbs/engagement" ?e] [?w "wbs/completed?" true]]', eid) || 0;
  // Initiative
  const initRef = e?.['engagement/initiative'];
  let initName = '—';
  if (initRef) {
    const initId = typeof initRef === 'object' ? initRef[':db/id'] : initRef;
    const init = db.pull('["db/name"]', initId);
    initName = init?.['db/name'] || '—';
  }

  pushBot(c, 
    `📂 Проект: ${name}\n` +
    `Клиент: ${entity}\n` +
    `Фаза: ${phase}\n` +
    `Инициатива: ${initName}\n` +
    `Скоуп: ${scope}\n` +
    `Риски: ${risks}\n` +
    `Команда: ${teamCount} чел.\n` +
    `Майлстоуны: ${msDone}/${msTotal}`,
    [
      [{ text: '✏️ Редактировать', cb: `pedit:menu:${eid}` }],
      [{ text: '👥 Команда', cb: `tmember:view:${eid}` }, { text: '📋 Майлстоуны', cb: `milestone:list:${eid}` }],
      [{ text: '📄 Договор', cb: `ct:list:${eid}` }, { text: '💰 Финансы', cb: `acc:card:${eid}` }],
      [{ text: '◀️ Проекты', cb: 'proj:my' }],
    ]
  );
}

function routeProjectEdit(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'menu':
      pushBot(c, 'Выберите поле для редактирования:', [
        [{ text: 'Название', cb: `pedit:name:${id}` }],
        [{ text: 'Скоуп', cb: `pedit:scope:${id}` }, { text: 'Риски', cb: `pedit:risks:${id}` }],
        [{ text: 'Коммуникации', cb: `pedit:comms:${id}` }, { text: 'Инициатива', cb: `pedit:initiative:${id}` }],
        [{ text: '◀️ Назад', cb: `proj:card:${id}` }],
      ]);
      return;
    case 'name': case 'scope': case 'risks': case 'comms': {
      const attrs = { name: 'db/name', scope: 'engagement/scope', risks: 'engagement/risks', comms: 'engagement/communications' };
      const labels = { name: 'название', scope: 'скоуп', risks: 'риски', comms: 'план коммуникаций' };
      transition(c.chatId, 'input', { action: 'edit-field', id, attr: attrs[action], returnTo: 'project-card', returnId: id });
      pushBot(c, `Введите ${labels[action]}:`);
      return;
    }
    case 'initiative':
      const inits = db.q('[:find [(pull ?i [":db/id", "db/name"]) ...] :where [?i "db/entity-type" "strategic-initiative"]]');
      const btns = (inits || []).slice(0, 10).map(i => [{ text: (i['db/name'] || '?').slice(0, 30), cb: `pedit:init:${i[':db/id']}:${id}` }]);
      btns.push([{ text: '— Без инициативы —', cb: `pedit:init:none:${id}` }]);
      btns.push([{ text: '◀️ Назад', cb: `pedit:menu:${id}` }]);
      pushBot(c, 'Выберите стратегическую инициативу:', btns);
      return;
    case 'init':
      const initId = args[0] === 'none' ? null : parseInt(args[0]);
      const engId = parseInt(args[1]);
      if (initId) {
        db.transact([[':db/add', engId, 'engagement/initiative', initId]]);
      }
      pushBot(c, 'Сохранено.');
      showProjectCard(c, engId);
      return;
  }
}

// ======================================================================
// MILESTONES
// ======================================================================
function routeMilestones(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'list': return showMilestones(c, id);
    case 'add':
      transition(c.chatId, 'input', { action: 'milestone-name', engId: id });
      pushBot(c, 'Введите название майлстоуна:');
      return;
    case 'toggle':
      const ms = db.pull('["wbs/completed?", "wbs/engagement"]', id);
      const done = ms?.['wbs/completed?'];
      db.transact([[':db/add', id, 'wbs/completed?', !done]]);
      const engRef = ms?.['wbs/engagement'];
      const engId = typeof engRef === 'object' ? engRef[':db/id'] : engRef;
      showMilestones(c, engId);
      return;
  }
}

function showMilestones(c, eid) {
  const milestones = db.q('[:find [(pull ?w [":db/id", "db/name", "wbs/completed?", "wbs/due-date", "wbs/order"]) ...] :in $ ?e :where [?w "wbs/engagement" ?e]]', eid);
  const sorted = (milestones || []).sort((a, b) => (a['wbs/order'] || 0) - (b['wbs/order'] || 0));
  const eName = db.pull('["db/name"]', eid)?.['db/name'] || '?';

  if (!sorted.length) {
    pushBot(c, `📋 Майлстоуны: ${eName}\n\n(пусто)`, [
      [{ text: '➕ Добавить', cb: `milestone:add:${eid}` }],
      [{ text: '◀️ Назад', cb: `proj:card:${eid}` }],
    ]);
    return;
  }

  const lines = sorted.map((m, i) => {
    const icon = m['wbs/completed?'] ? '✅' : '⬜';
    const due = m['wbs/due-date'] ? ` — ${m['wbs/due-date']}` : '';
    return `${i + 1}. ${icon} ${m['db/name']}${due}`;
  });

  const btns = sorted.map(m => [{ text: `${m['wbs/completed?'] ? '✅' : '⬜'} ${m['db/name'] || '?'}`, cb: `milestone:toggle:${m[':db/id']}` }]);
  btns.push([{ text: '➕ Добавить', cb: `milestone:add:${eid}` }]);
  btns.push([{ text: '◀️ Назад', cb: `proj:card:${eid}` }]);
  pushBot(c, `📋 Майлстоуны: ${eName}\n\n${lines.join('\n')}`, btns);
}

// ======================================================================
// TEAM
// ======================================================================
function routeTeam(c, action, args) {
  switch (action) {
    case 'view': return showTeam(c, parseInt(args[0]));
    case 'add': return showTeamAddPicker(c, parseInt(args[0]));
    case 'pick': {
      const partyId = parseInt(args[0]);
      const engId = parseInt(args[1]);
      db.transact([{ 'assignment/party': partyId, 'assignment/engagement': engId, 'assignment/raci': 'informed' }]);
      pushBot(c, 'Добавлен в команду.');
      const engName = db.pull('["db/name"]', engId)?.['db/name'] || '?';
      maybeSpawnUser(c.chatId, partyId, `👥 Вас добавили в команду: ${engName}`);
      showTeam(c, engId);
      return;
    }
    case 'edit': {
      const aid = parseInt(args[0]);
      const eid = parseInt(args[1]);
      const a = db.pull('["assignment/party", "assignment/raci"]', aid);
      const pRef = a?.['assignment/party'];
      const pid = typeof pRef === 'object' ? pRef[':db/id'] : pRef;
      const pName = db.pull('["db/name"]', pid)?.['db/name'] || '?';
      pushBot(c, `Роль для ${pName}:`, [
        [{ text: 'R — Responsible', cb: `tmember:raci:responsible:${aid}:${eid}` }],
        [{ text: 'A — Accountable', cb: `tmember:raci:accountable:${aid}:${eid}` }],
        [{ text: 'C — Consulted', cb: `tmember:raci:consulted:${aid}:${eid}` }],
        [{ text: 'I — Informed', cb: `tmember:raci:informed:${aid}:${eid}` }],
        [{ text: '🗑 Убрать', cb: `tmember:remove:${aid}:${eid}` }],
        [{ text: '◀️ Назад', cb: `tmember:view:${eid}` }],
      ]);
      return;
    }
    case 'raci': {
      const raci = args[0];
      const aid = parseInt(args[1]);
      const eid = parseInt(args[2]);
      db.transact([[':db/add', aid, 'assignment/raci', raci]]);
      pushBot(c, 'Роль обновлена.');
      showTeam(c, eid);
      return;
    }
    case 'remove': {
      const aid = parseInt(args[0]);
      const eid = parseInt(args[1]);
      db.transact([[':db.fn/retractEntity', aid]]);
      pushBot(c, 'Убран из команды.');
      showTeam(c, eid);
      return;
    }
  }
}

function showTeam(c, eid) {
  const assignments = db.q('[:find [(pull ?a [":db/id", "assignment/party", "assignment/raci"]) ...] :in $ ?e :where [?a "assignment/engagement" ?e]]', eid);
  const eName = db.pull('["db/name"]', eid)?.['db/name'] || '?';
  const raciLabels = { responsible: 'R', accountable: 'A', consulted: 'C', informed: 'I' };

  const lines = (assignments || []).map(a => {
    const pRef = a['assignment/party'];
    const pid = typeof pRef === 'object' ? pRef[':db/id'] : pRef;
    const pName = db.pull('["db/name"]', pid)?.['db/name'] || '?';
    const raci = raciLabels[a['assignment/raci']] || '?';
    return `• ${pName} [${raci}]`;
  });

  const btns = (assignments || []).slice(0, 8).map(a => {
    const pRef = a['assignment/party'];
    const pid = typeof pRef === 'object' ? pRef[':db/id'] : pRef;
    const pName = db.pull('["db/name"]', pid)?.['db/name'] || '?';
    const raci = raciLabels[a['assignment/raci']] || '?';
    return [{ text: `${pName} [${raci}]`, cb: `tmember:edit:${a[':db/id']}:${eid}` }];
  });
  btns.push([{ text: '➕ Добавить', cb: `tmember:add:${eid}` }]);
  // Show both project and engagement back buttons
  const isProject = db.pull('["engagement/is-project?"]', eid)?.['engagement/is-project?'];
  if (isProject) {
    btns.push([{ text: '◀️ Проект', cb: `proj:card:${eid}` }, { text: '📋 Лид', cb: `eng:card:${eid}` }]);
  } else {
    btns.push([{ text: '◀️ Лид', cb: `eng:card:${eid}` }]);
  }
  pushBot(c, `👥 Команда: ${eName}\n\n${lines.length ? lines.join('\n') : '(пусто)'}`, btns);
}

function showTeamAddPicker(c, eid) {
  const parties = db.q('[:find [(pull ?p [":db/id", "db/name"]) ...] :where [?p "party/type" "internal"]]');
  const btns = (parties || []).slice(0, 10).map(p => [{ text: (p['db/name'] || '?').slice(0, 25), cb: `tmember:pick:${p[':db/id']}:${eid}` }]);
  btns.push([{ text: '◀️ Назад', cb: `tmember:view:${eid}` }]);
  pushBot(c, 'Кого добавить в команду?', btns);
}

// ======================================================================
// ENGAGEMENTS / LEADS
// ======================================================================
function routeEngagement(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'hub': return showLeadsHub(c);
    case 'my': return showMyLeads(c);
    case 'pipeline': return showPipeline(c);
    case 'card': return showLeadCard(c, id);
    case 'leads': return showUnassignedLeads(c);
    case 'edit': return showLeadEditMenu(c, id);
    case 'newlead':
      transition(c.chatId, 'input', { action: 'create-lead' });
      pushBot(c, 'Введите имя лида/клиента:\n\n(или /cancel для отмены)');
      return;
    case 'team': return showTeam(c, id);
    case 'lost': {
      db.transact([[':db/add', id, 'engagement/phase', 'lost']]);
      pushBot(c, 'Лид потерян.');
      showMyLeads(c);
      return;
    }
    case 'hold': {
      db.transact([[':db/add', id, 'engagement/status-flag', 'yellow']]);
      pushBot(c, 'Лид на паузе.');
      showLeadCard(c, id);
      return;
    }
    case 'resume': return showResumePhaseSelect(c, id);
    case 'resumeto': {
      const phase = args[1];
      if (phase) db.transact([[':db/add', id, 'engagement/phase', phase]]);
      pushBot(c, `Фаза обновлена: ${phase}`);
      showLeadCard(c, id);
      return;
    }
    case 'call': {
      // Start Go/No-Go scoring
      startScoring(c, id, 'go-no-go');
      return;
    }
    case 'deal': {
      // Start Qualification scoring
      startScoring(c, id, 'qualification');
      return;
    }
    case 'take': {
      // Take unassigned lead
      const userId = db.currentUser(c.chatId);
      db.transact([{ 'assignment/party': userId, 'assignment/engagement': id, 'assignment/raci': 'responsible' }]);
      pushBot(c, 'Лид принят.');
      showLeadCard(c, id);
      return;
    }
    case 'advance': {
      const nextPhase = args[1];
      if (nextPhase) db.transact([[':db/add', id, 'engagement/phase', nextPhase]]);
      pushBot(c, `Фаза: ${nextPhase}`);
      showLeadCard(c, id);
      return;
    }
    case 'phase': {
      // Show all leads in a specific phase (from pipeline)
      const phase = args[0];
      const leads = db.q(`[:find [(pull ?e [":db/id", "db/name", "engagement/contact-name"]) ...] :in $ ?ph :where [?e "db/entity-type" "engagement"] [?e "engagement/phase" ?ph]]`, phase);
      if (!leads?.length) {
        pushBot(c, `Нет лидов в фазе: ${phase}`, [[{ text: '◀️ Воронка', cb: 'eng:pipeline' }]]);
        return;
      }
      const btns = leads.slice(0, 10).map(l => [{ text: (l['engagement/contact-name'] || l['db/name'] || '?').slice(0, 25), cb: `eng:card:${l[':db/id']}` }]);
      btns.push([{ text: '◀️ Воронка', cb: 'eng:pipeline' }]);
      pushBot(c, `${phase} — лиды (${leads.length}):`, btns);
      return;
    }
  }
}

function showLeadsHub(c) {
  const unassigned = db.q('[:find (count ?e) . :where [?e "engagement/phase" ?p] (or [?e "engagement/phase" "lead"] [?e "engagement/phase" "knocking"] [?e "engagement/phase" "opportunity"]) (not-join [?e] [?a "assignment/engagement" ?e])]') || 0;
  pushBot(c, '📨 Лиды', [
    [{ text: '📋 Мои лиды', cb: 'eng:my' }],
    ...(unassigned > 0 ? [[{ text: `📨 Непринятые (${unassigned})`, cb: 'eng:leads' }]] : []),
    [{ text: '➕ Новый лид', cb: 'eng:newlead' }, { text: '📊 Воронка', cb: 'eng:pipeline' }],
    [{ text: '🔄 Передать лид', cb: 'flow:start:assign-lead' }],
  ]);
}

function showMyLeads(c) {
  const leads = db.q(`[:find [(pull ?e [":db/id", "db/name", "engagement/phase", "engagement/contact-name"]) ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${c.chatId}] [?a "assignment/engagement" ?e] [?e "engagement/phase" ?ph] (not [?e "engagement/is-project?" true]) (or [?e "engagement/phase" "lead"] [?e "engagement/phase" "knocking"] [?e "engagement/phase" "opportunity"] [?e "engagement/phase" "proposal"] [?e "engagement/phase" "negotiation"])]`);
  const icons = { lead: '📨', knocking: '🚪', opportunity: '💎', proposal: '📄', negotiation: '🤝' };
  if (!leads?.length) {
    pushBot(c, 'У вас нет активных лидов.', [[{ text: '➕ Новый лид', cb: 'eng:newlead' }], [{ text: '◀️ Лиды', cb: 'eng:hub' }]]);
    return;
  }
  const lines = leads.map((l, i) => `${i + 1}. ${l['engagement/contact-name'] || l['db/name']} ${icons[l['engagement/phase']] || ''} [${l['engagement/phase']}]`);
  const btns = leads.slice(0, 8).map(l => [{ text: `${icons[l['engagement/phase']] || ''} ${(l['engagement/contact-name'] || l['db/name'] || '?').slice(0, 18)}`, cb: `eng:card:${l[':db/id']}` }]);
  btns.push([{ text: '➕ Новый лид', cb: 'eng:newlead' }]);
  btns.push([{ text: '◀️ Лиды', cb: 'eng:hub' }]);
  pushBot(c, `Мои лиды (${leads.length}):\n\n${lines.join('\n')}`, btns);
}

function showLeadCard(c, eid) {
  const e = db.pull('["*"]', eid);
  const name = e?.['db/name'] || '?';
  const phase = e?.['engagement/phase'] || '?';
  const entity = e?.['engagement/contact-entity'] || '—';
  const phone = e?.['engagement/contact-phone'] || '—';
  const est = e?.['engagement/estimation-kzt'];
  const prob = e?.['engagement/probability'];
  const notes = e?.['db/notes'];

  // Services
  const svcRefs = e?.['engagement/services'];
  let svcNames = '—';
  if (svcRefs) {
    const svcList = Array.isArray(svcRefs) ? svcRefs : [svcRefs];
    svcNames = svcList.map(r => db.pull('["db/name"]', refId(r))?.['db/name'] || '?').join(', ');
  }

  // Scoring status
  const gng = getGoNoGoStatus(eid);
  const qual = getQualificationStatus(eid);
  let scoringLine = '';
  if (gng.answered > 0) scoringLine += `Go/No-Go: ${gng.score}/30 (${gng.answered}/${gng.total}) ${gng.isGo && gng.answered === gng.total ? '✅ GO' : ''}`;
  if (qual.answered > 0) scoringLine += `${scoringLine ? '\n' : ''}Квалификация: ${qual.score} (${qual.answered}/${qual.total})`;

  let text = `📋 Лид: ${name}\n` +
    `Клиент: ${entity}\nТелефон: ${phone}\n` +
    `Услуги: ${svcNames}\n` +
    `Оценка: ${est ? `${est.toLocaleString()} ₸` : '—'}`;
  if (prob) text += `\nВероятность: ${Math.round(prob * 100)}%`;
  text += `\nФаза: ${phase}`;
  if (scoringLine) text += `\n\n${scoringLine}`;
  if (notes) text += `\n\nЗаметки: ${notes}`;

  const btns = [];

  // Phase-specific buttons
  const phaseOrder = ['lead', 'knocking', 'opportunity', 'proposal', 'negotiation', 'won'];
  const phaseIdx = phaseOrder.indexOf(phase);

  if (phase === 'lead' || phase === 'knocking') {
    btns.push([{ text: '📞 Go/No-Go', cb: `eng:call:${eid}` }]);
  }
  if (phase === 'opportunity' || phase === 'proposal') {
    btns.push([{ text: '📊 Квалификация', cb: `eng:deal:${eid}` }]);
  }
  if (phaseIdx >= 0 && phaseIdx < phaseOrder.length - 1) {
    btns.push([{ text: `→ ${phaseOrder[phaseIdx + 1]}`, cb: `eng:advance:${eid}:${phaseOrder[phaseIdx + 1]}` }]);
  }

  btns.push([{ text: '✏️ Редактировать', cb: `ledit:menu:${eid}` }]);
  btns.push([{ text: '👥 Команда', cb: `eng:team:${eid}` }]);

  if (phase !== 'lost' && phase !== 'won') {
    btns.push([{ text: '⏸ Пауза', cb: `eng:hold:${eid}` }, { text: '❌ Потерян', cb: `eng:lost:${eid}` }]);
  }
  if (phase === 'lost') {
    btns.push([{ text: '🔄 Возобновить', cb: `eng:resume:${eid}` }]);
  }

  btns.push([{ text: '◀️ Мои лиды', cb: 'eng:my' }]);

  pushBot(c, text, btns);
}

function showResumePhaseSelect(c, eid) {
  const phases = ['lead', 'knocking', 'opportunity', 'proposal', 'negotiation'];
  const btns = phases.map(p => [{ text: p, cb: `eng:resumeto:${eid}:${p}` }]);
  btns.push([{ text: '◀️ Назад', cb: `eng:card:${eid}` }]);
  pushBot(c, 'Выберите фазу для возобновления:', btns);
}

function showPipeline(c) {
  const all = db.q('[:find [(pull ?e [":db/id", "engagement/phase"]) ...] :where [?e "db/entity-type" "engagement"] [?e "engagement/phase" ?p] (not [?e "engagement/is-project?" true]) (or [?e "engagement/phase" "lead"] [?e "engagement/phase" "knocking"] [?e "engagement/phase" "opportunity"] [?e "engagement/phase" "proposal"] [?e "engagement/phase" "negotiation"] [?e "engagement/phase" "won"] [?e "engagement/phase" "lost"])]');
  const grouped = {};
  (all || []).forEach(e => { const p = e['engagement/phase']; grouped[p] = (grouped[p] || 0) + 1; });
  const order = ['lead', 'knocking', 'opportunity', 'proposal', 'negotiation', 'won', 'lost'];
  const labels = { lead: '📨 Lead', knocking: '🚪 Knocking', opportunity: '💎 Opportunity', proposal: '📄 Proposal', negotiation: '🤝 Negotiation', won: '🏆 Won', lost: '❌ Lost' };
  const total = all?.length || 0;
  const lines = order.map(p => `${labels[p]}: ${grouped[p] || 0}`);
  const btns = order.filter(p => grouped[p] > 0).map(p => [{ text: `${labels[p]} (${grouped[p]})`, cb: `eng:phase:${p}` }]);
  btns.push([{ text: '◀️ Лиды', cb: 'eng:hub' }]);
  pushBot(c, `📊 Воронка продаж\n\n${lines.join('\n')}\n\nВсего: ${total}`, btns);
}

function showUnassignedLeads(c) {
  const leads = db.q('[:find [(pull ?e [":db/id", "db/name", "engagement/contact-name", "engagement/phase", "engagement/contact-entity"]) ...] :where [?e "db/entity-type" "engagement"] [?e "engagement/phase" ?p] (or [?e "engagement/phase" "lead"] [?e "engagement/phase" "knocking"] [?e "engagement/phase" "opportunity"]) (not-join [?e] [?a "assignment/engagement" ?e])]');
  if (!leads?.length) {
    pushBot(c, '📨 Нет непринятых лидов.', [[{ text: '◀️ Лиды', cb: 'eng:hub' }]]);
    return;
  }
  const lines = leads.map((l, i) => `${i + 1}. ${l['engagement/contact-name'] || l['db/name']} — ${l['engagement/contact-entity'] || '?'}`);
  const btns = leads.slice(0, 8).map(l => [{ text: `📨 ${(l['engagement/contact-name'] || l['db/name'] || '?').slice(0, 20)}`, cb: `eng:take:${l[':db/id']}` }]);
  btns.push([{ text: '◀️ Лиды', cb: 'eng:hub' }]);
  pushBot(c, `📨 Непринятые лиды (${leads.length}):\n\n${lines.join('\n')}`, btns);
}

// ======================================================================
// INITIATIVES
// ======================================================================
function routeInitiatives(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'hub': return showInitiativesList(c);
    case 'card': return showInitiativeCard(c, id);
    case 'create':
      transition(c.chatId, 'input', { action: 'create-initiative' });
      pushBot(c, 'Введите название инициативы:\n\n(или /cancel для отмены)');
      return;
    case 'score': return startInitiativeScoring(c, id);
    case 'edit': return showInitiativeEditMenu(c, id);
    case 'projects': return showInitiativeProjects(c, id);
  }
}

function showInitiativesList(c) {
  const inits = db.q('[:find [(pull ?i [":db/id", "db/name"]) ...] :where [?i "db/entity-type" "strategic-initiative"]]');
  const criteria = db.q('[:find [(pull ?c [":db/id", "initiative-criterion/weight"]) ...] :where [?c "db/entity-type" "initiative-criterion"]]');
  const maxPossible = (criteria || []).reduce((sum, c) => sum + 3 * (c['initiative-criterion/weight'] || 1), 0);

  const scores = {};
  (inits || []).forEach(init => {
    const s = db.q('[:find [(pull ?s ["initiative-score/criterion", "initiative-score/value"]) ...] :in $ ?i :where [?s "initiative-score/initiative" ?i]]', init[':db/id']);
    const answered = s?.length || 0;
    const weighted = (s || []).reduce((sum, sc) => {
      const cRef = sc['initiative-score/criterion'];
      const cid = typeof cRef === 'object' ? cRef[':db/id'] : cRef;
      const crit = db.pull('["initiative-criterion/weight"]', cid);
      return sum + (sc['initiative-score/value'] || 0) * (crit?.['initiative-criterion/weight'] || 1);
    }, 0);
    const norm = maxPossible > 0 ? Math.round(weighted / maxPossible * 100) : 0;
    scores[init[':db/id']] = { normalized: norm, answered, total: criteria?.length || 0 };
  });

  if (!inits?.length) {
    pushBot(c, '🎯 Стратегические инициативы:\n\n(пусто)', [[{ text: '➕ Новая', cb: 'si:create' }], [{ text: '◀️ Меню', cb: 'menu:main' }]]);
    return;
  }

  const lines = inits.map((init, i) => {
    const s = scores[init[':db/id']];
    const str = s.answered > 0 ? `${s.normalized}%${s.answered < s.total ? ` (${s.answered}/${s.total})` : ''}` : 'не оценена';
    return `${i + 1}. ${init['db/name']} — ${str}`;
  });

  const btns = inits.slice(0, 10).map(init => [{ text: (init['db/name'] || '?').slice(0, 28), cb: `si:card:${init[':db/id']}` }]);
  btns.push([{ text: '➕ Новая', cb: 'si:create' }]);
  btns.push([{ text: '◀️ Меню', cb: 'menu:main' }]);
  pushBot(c, `🎯 Стратегические инициативы:\n\n${lines.join('\n')}`, btns);
}

function showInitiativeCard(c, initId) {
  const init = db.pull('["*"]', initId);
  const name = init?.['db/name'] || '?';
  const desc = init?.['strategic-initiative/description'];

  const criteria = db.q('[:find [(pull ?c [":db/id", "initiative-criterion/weight"]) ...] :where [?c "db/entity-type" "initiative-criterion"]]');
  const maxPossible = (criteria || []).reduce((sum, c) => sum + 3 * (c['initiative-criterion/weight'] || 1), 0);
  const scoreEntities = db.q('[:find [(pull ?s ["initiative-score/criterion", "initiative-score/value"]) ...] :in $ ?i :where [?s "initiative-score/initiative" ?i]]', initId);
  const answered = scoreEntities?.length || 0;
  const weighted = (scoreEntities || []).reduce((sum, sc) => {
    const cRef = sc['initiative-score/criterion'];
    const cid = typeof cRef === 'object' ? cRef[':db/id'] : cRef;
    const crit = db.pull('["initiative-criterion/weight"]', cid);
    return sum + (sc['initiative-score/value'] || 0) * (crit?.['initiative-criterion/weight'] || 1);
  }, 0);
  const norm = maxPossible > 0 ? Math.round(weighted / maxPossible * 100) : 0;

  const projectCount = db.q('[:find (count ?e) . :in $ ?i :where [?e "engagement/initiative" ?i] [?e "engagement/is-project?" true]]', initId) || 0;

  pushBot(c, 
    `🎯 ${name}\n\n${desc ? desc + '\n\n' : ''}` +
    `Проекты: ${projectCount}\n` +
    `Оценка: ${answered > 0 ? `${norm}% (${answered}/${criteria?.length || 0} критериев)` : 'не оценена'}`,
    [
      [{ text: '📊 Оценить', cb: `si:score:${initId}` }],
      [{ text: '✏️ Редактировать', cb: `si:edit:${initId}` }],
      [{ text: '📂 Проекты', cb: `si:projects:${initId}` }],
      [{ text: '◀️ Назад', cb: 'si:hub' }],
    ]
  );
}

/** Query: sorted initiative criteria list. */
function getSortedInitiativeCriteria() {
  const criteria = db.q('[:find [(pull ?c [":db/id", "db/name", "initiative-criterion/name-rus", "initiative-criterion/weight", "initiative-criterion/order", "initiative-criterion/priority-group", "initiative-criterion/score-0", "initiative-criterion/score-1", "initiative-criterion/score-2", "initiative-criterion/score-3"]) ...] :where [?c "db/entity-type" "initiative-criterion"]]');
  return (criteria || []).sort((a, b) => (a['initiative-criterion/order'] || 0) - (b['initiative-criterion/order'] || 0));
}

function startInitiativeScoring(c, initId) {
  const sorted = getSortedInitiativeCriteria();

  const existing = db.q('[:find ?c ?v :in $ ?i :where [?s "initiative-score/initiative" ?i] [?s "initiative-score/criterion" ?c] [?s "initiative-score/value" ?v]]', initId);
  const answeredIds = new Set((existing || []).map(([c]) => c));

  const idx = sorted.findIndex(c => !answeredIds.has(c[':db/id']));
  if (idx === -1) {
    pushBot(c, 'Все критерии оценены!', [[{ text: '📋 Карточка', cb: `si:card:${initId}` }]]);
    return;
  }

  showScoringQuestion(c, initId, sorted[idx], idx, sorted.length);
}

function showScoringQuestion(c, initId, crit, idx, total) {
  const nameRus = crit['initiative-criterion/name-rus'] || crit['db/name'];
  const weight = crit['initiative-criterion/weight'] || 1;
  const group = crit['initiative-criterion/priority-group'] || '';
  const s0 = crit['initiative-criterion/score-0'];
  const s1 = crit['initiative-criterion/score-1'];
  const s2 = crit['initiative-criterion/score-2'];
  const s3 = crit['initiative-criterion/score-3'];

  const btns = [];
  if (s0) btns.push([{ text: `⚖ ${s0.slice(0, 35)} (0)`, cb: `siscore:${initId}:0:${idx}` }]);
  if (s1) btns.push([{ text: `🛴 ${s1.slice(0, 35)} (1)`, cb: `siscore:${initId}:1:${idx}` }]);
  if (s2) btns.push([{ text: `👌 ${s2.slice(0, 33)} (2)`, cb: `siscore:${initId}:2:${idx}` }]);
  if (s3) btns.push([{ text: `🚀 ${s3.slice(0, 33)} (3)`, cb: `siscore:${initId}:3:${idx}` }]);
  btns.push([{ text: 'Позже ◀️', cb: `si:card:${initId}` }]);

  pushBot(c, `(${idx + 1}/${total})${group ? ` [${group}]` : ''}\n${nameRus}\n\nВес: ${weight}`, btns);
}

function routeInitiativeScore(c, parts) {
  const initId = parseInt(parts[1]);
  const value = parseInt(parts[2]);
  const idx = parseInt(parts[3]);
  const criteria = getSortedInitiativeCriteria();
  const crit = criteria[idx];
  if (!crit) return;

  db.transact([{ 'initiative-score/initiative': initId, 'initiative-score/criterion': crit[':db/id'], 'initiative-score/value': value }]);

  // Find next unanswered
  const existing = db.q('[:find ?c :in $ ?i :where [?s "initiative-score/initiative" ?i] [?s "initiative-score/criterion" ?c]]', initId);
  const answeredIds = new Set((existing || []).map(([c]) => c));
  const nextIdx = criteria.findIndex((c, i) => i > idx && !answeredIds.has(c[':db/id']));
  const wrapIdx = nextIdx === -1 ? criteria.findIndex(c => !answeredIds.has(c[':db/id'])) : nextIdx;

  if (wrapIdx === -1) {
    const allScores = db.q('[:find [(pull ?s ["initiative-score/criterion", "initiative-score/value"]) ...] :in $ ?i :where [?s "initiative-score/initiative" ?i]]', initId);
    const maxPossible = criteria.reduce((sum, cr) => sum + 3 * (cr['initiative-criterion/weight'] || 1), 0);
    const weighted = (allScores || []).reduce((sum, sc) => {
      const cRef = sc['initiative-score/criterion'];
      const cid = typeof cRef === 'object' ? cRef[':db/id'] : cRef;
      const cr = criteria.find(x => x[':db/id'] === cid);
      return sum + (sc['initiative-score/value'] || 0) * (cr?.['initiative-criterion/weight'] || 1);
    }, 0);
    const norm = maxPossible > 0 ? Math.round(weighted / maxPossible * 100) : 0;
    pushBot(c, `📊 Оценка завершена!\n\nРезультат: ${norm}%\nБаллы: ${weighted}/${maxPossible}\nКритерии: ${criteria.length}/${criteria.length}`, [
      [{ text: '📋 Карточка', cb: `si:card:${initId}` }],
      [{ text: '◀️ Инициативы', cb: 'si:hub' }],
    ]);
  } else {
    showScoringQuestion(c, initId, criteria[wrapIdx], wrapIdx, criteria.length);
  }
}

function showInitiativeEditMenu(c, initId) {
  pushBot(c, 'Выберите поле для редактирования:', [
    [{ text: 'Название', cb: `siedit:name:${initId}` }],
    [{ text: 'Описание', cb: `siedit:desc:${initId}` }],
    [{ text: '◀️ Назад', cb: `si:card:${initId}` }],
  ]);
}

function routeInitiativeEdit(c, action, args) {
  const id = parseInt(args[0]);
  const attrs = { name: 'db/name', desc: 'strategic-initiative/description' };
  const labels = { name: 'название', desc: 'описание' };
  transition(c.chatId, 'input', { action: 'edit-field', id, attr: attrs[action], returnTo: 'initiative-card', returnId: id });
  pushBot(c, `Введите ${labels[action]}:`);
}

function showInitiativeProjects(c, initId) {
  const projects = db.q('[:find [(pull ?e [":db/id", "db/name", "engagement/phase"]) ...] :in $ ?i :where [?e "engagement/initiative" ?i] [?e "engagement/is-project?" true]]', initId);
  const initName = db.pull('["db/name"]', initId)?.['db/name'] || '?';
  if (!projects?.length) {
    pushBot(c, `📂 Проекты инициативы "${initName}":\n\n(пусто)`, [[{ text: '◀️ Назад', cb: `si:card:${initId}` }]]);
    return;
  }
  const btns = projects.map(p => [{ text: (p['db/name'] || '?').slice(0, 28), cb: `proj:card:${p[':db/id']}` }]);
  btns.push([{ text: '◀️ Назад', cb: `si:card:${initId}` }]);
  pushBot(c, `📂 Проекты: ${initName}\n\n${projects.map((p, i) => `${i + 1}. ${p['db/name']}`).join('\n')}`, btns);
}

// ======================================================================
// CONTRACTS
// ======================================================================
function routeContracts(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'hub': return showContractsHub(c);
    case 'list': return showContractList(c, id);
    case 'card': return showContractCard(c, id);
    case 'new': return showContractTypePicker(c, id);
    case 'type': {
      const eid = parseInt(args[0]);
      const type = args[1];
      const r = db.transact([{ 'db/entity-type': 'contract', 'contract/engagement': eid, 'contract/type': type, 'contract/status': 'draft', 'contract/currency': 'KZT' }]);
      const cid = r.tempids[Object.keys(r.tempids)[0]];
      pushBot(c, 'Договор создан.');
      showContractCard(c, cid);
      return;
    }
    case 'status': {
      const cid = parseInt(args[0]);
      const status = args[1];
      const txn = [[':db/add', cid, 'contract/status', status]];
      // Auto set signed-date when signing
      if (status === 'signed') {
        txn.push([':db/add', cid, 'contract/signed-date', new Date().toISOString().slice(0, 10)]);
      }
      db.transact(txn);
      pushBot(c, `Статус обновлён: ${status}`);
      showContractCard(c, cid);
      return;
    }
  }
}

function showContractsHub(c) {
  const projects = db.q(`[:find [(pull ?e [":db/id", "db/name"]) ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${c.chatId}] [?a "assignment/engagement" ?e] [?e "engagement/is-project?" true]]`);
  const btns = (projects || []).slice(0, 8).map(p => [{ text: `📄 ${(p['db/name'] || '?').slice(0, 22)}`, cb: `ct:list:${p[':db/id']}` }]);
  btns.push([{ text: '◀️ Меню', cb: 'menu:main' }]);
  pushBot(c, '📄 Договоры\n\nВыберите проект:', btns);
}

function showContractList(c, eid) {
  const contracts = db.q('[:find [(pull ?c [":db/id", "contract/type", "contract/status", "contract/amount"]) ...] :in $ ?e :where [?c "contract/engagement" ?e]]', eid);
  const eName = db.pull('["db/name"]', eid)?.['db/name'] || '?';
  const statusIcon = { draft: '📝', 'in-review': '🔄', approved: '✅', signed: '✍️', cancelled: '❌' };
  const typeLabel = { service: 'Услуги', supply: 'Поставка', subcontract: 'Субподряд', other: 'Иное' };

  if (!contracts?.length) {
    pushBot(c, `📄 Договоры: ${eName}\n\n(пусто)`, [[{ text: '➕ Новый', cb: `ct:new:${eid}` }], [{ text: '◀️ Назад', cb: `proj:card:${eid}` }]]);
    return;
  }

  const lines = contracts.map((c, i) => {
    const amt = c['contract/amount'];
    return `${i + 1}. ${typeLabel[c['contract/type']] || '?'}${amt ? ` — ${Math.round(amt).toLocaleString()} ₸` : ''} — ${statusIcon[c['contract/status']] || ''} ${c['contract/status']}`;
  });
  const btns = contracts.slice(0, 8).map(c => [{ text: typeLabel[c['contract/type']] || '?', cb: `ct:card:${c[':db/id']}` }]);
  btns.push([{ text: '➕ Новый', cb: `ct:new:${eid}` }]);
  btns.push([{ text: '◀️ Назад', cb: `proj:card:${eid}` }]);
  pushBot(c, `📄 Договоры: ${eName}\n\n${lines.join('\n')}`, btns);
}

function showContractCard(c, cid) {
  const ct = db.pull('["*"]', cid);
  const eRef = ct?.['contract/engagement'];
  const eid = typeof eRef === 'object' ? eRef[':db/id'] : eRef;
  const eName = eid ? db.pull('["db/name"]', eid)?.['db/name'] : '?';
  const statusIcon = { draft: '📝', 'in-review': '🔄', approved: '✅', signed: '✍️', cancelled: '❌' };
  const statusLabel = { draft: 'Черновик', 'in-review': 'На согласовании', approved: 'Утверждён', signed: 'Подписан', cancelled: 'Отменён' };
  const typeLabel = { service: 'Услуги', supply: 'Поставка', subcontract: 'Субподряд', other: 'Иное' };
  const status = ct?.['contract/status'] || 'draft';
  const amt = ct?.['contract/amount'];

  // Approval steps
  const steps = db.q('[:find (count ?s) . :in $ ?c :where [?s "approval-step/contract" ?c]]', cid) || 0;
  const done = db.q('[:find (count ?s) . :in $ ?c :where [?s "approval-step/contract" ?c] [?s "approval-step/completed?" true]]', cid) || 0;

  const btns = [[{ text: '📋 Согласование', cb: `ctappr:list:${cid}` }]];
  if (status === 'draft') btns.push([{ text: '🔄 На согласование', cb: `ct:status:${cid}:in-review` }]);
  if (status === 'in-review') btns.push([{ text: '✅ Утвердить', cb: `ct:status:${cid}:approved` }]);
  if (status === 'approved') btns.push([{ text: '✍️ Подписан', cb: `ct:status:${cid}:signed` }]);
  btns.push([{ text: '✏️ Редактировать', cb: `ctedit:menu:${cid}` }]);
  if (status !== 'cancelled' && status !== 'signed') {
    btns.push([{ text: '❌ Отменить', cb: `ct:status:${cid}:cancelled` }]);
  }
  if (eid) btns.push([{ text: '◀️ Назад', cb: `ct:list:${eid}` }]);

  pushBot(c,
    `📄 ${typeLabel[ct?.['contract/type']] || 'Договор'}: ${eName}\n\n` +
    `Сумма: ${amt ? `${Math.round(amt).toLocaleString()} ${ct?.['contract/currency'] || '₸'}` : '—'}\n` +
    `Статус: ${statusIcon[status] || ''} ${statusLabel[status] || ''}\n` +
    `Подписан: ${ct?.['contract/signed-date'] || '—'}\n` +
    `Действует до: ${ct?.['contract/valid-until'] || '—'}\n` +
    `\nСогласование: ${done}/${steps} шагов` +
    (ct?.['contract/notes'] ? `\n\nПримечание: ${ct['contract/notes']}` : ''),
    btns
  );
}

function showContractTypePicker(c, eid) {
  pushBot(c, 'Выберите тип договора:', [
    [{ text: '🏢 Услуги', cb: `ct:type:${eid}:service` }, { text: '📦 Поставка', cb: `ct:type:${eid}:supply` }],
    [{ text: '🤝 Субподряд', cb: `ct:type:${eid}:subcontract` }, { text: '📝 Иное', cb: `ct:type:${eid}:other` }],
    [{ text: '◀️ Отмена', cb: `ct:list:${eid}` }],
  ]);
}

function routeContractEdit(c, action, args) {
  const cid = parseInt(args[0]);
  switch (action) {
    case 'menu':
      pushBot(c, 'Выберите поле:', [
        [{ text: '💰 Сумма', cb: `ctedit:amt:${cid}` }, { text: '💱 Валюта', cb: `ctedit:cur:${cid}` }],
        [{ text: '📅 Срок до', cb: `ctedit:date:${cid}` }, { text: '📝 Примечание', cb: `ctedit:note:${cid}` }],
        [{ text: '◀️ Назад', cb: `ct:card:${cid}` }],
      ]);
      return;
    case 'amt':
      transition(c.chatId, 'input', { action: 'edit-number', id: cid, attr: 'contract/amount', returnTo: 'contract-card', returnId: cid });
      pushBot(c, 'Введите сумму договора:');
      return;
    case 'note':
      transition(c.chatId, 'input', { action: 'edit-field', id: cid, attr: 'contract/notes', returnTo: 'contract-card', returnId: cid });
      pushBot(c, 'Введите примечание:');
      return;
    case 'cur':
      pushBot(c, 'Выберите валюту:', [
        [{ text: '🇰🇿 KZT', cb: `ctedit:setcur:${cid}:KZT` }, { text: '🇺🇸 USD', cb: `ctedit:setcur:${cid}:USD` }],
        [{ text: '🇪🇺 EUR', cb: `ctedit:setcur:${cid}:EUR` }, { text: '🇷🇺 RUB', cb: `ctedit:setcur:${cid}:RUB` }],
        [{ text: '◀️ Назад', cb: `ctedit:menu:${cid}` }],
      ]);
      return;
    case 'setcur': {
      const currency = args[1];
      db.transact([[':db/add', cid, 'contract/currency', currency]]);
      pushBot(c, `Валюта: ${currency}`);
      showContractCard(c, cid);
      return;
    }
    case 'date':
      transition(c.chatId, 'input', { action: 'edit-field', id: cid, attr: 'contract/valid-until', returnTo: 'contract-card', returnId: cid });
      pushBot(c, 'Введите дату окончания (ГГГГ-ММ-ДД):');
      return;
  }
}

// ======================================================================
// APPROVAL STEPS
// ======================================================================
function routeApproval(c, action, args) {
  const id = parseInt(args[0]);
  switch (action) {
    case 'list': return showApprovalList(c, id);
    case 'toggle': {
      const step = db.pull('["approval-step/completed?", "approval-step/contract"]', id);
      const wasCompleted = step?.['approval-step/completed?'];
      const userId = db.currentUser(c.chatId);
      const now = new Date().toISOString().slice(0, 10);
      if (!wasCompleted) {
        db.transact([
          [':db/add', id, 'approval-step/completed?', true],
          [':db/add', id, 'approval-step/completed-by', userId],
          [':db/add', id, 'approval-step/completed-at', now],
        ]);
      } else {
        db.transact([[':db/add', id, 'approval-step/completed?', false]]);
      }
      const cRef = step?.['approval-step/contract'];
      const cid = refId(cRef);

      // Auto-approve: if all steps completed → set contract to approved
      if (!wasCompleted) {
        const allSteps = db.q('[:find (count ?s) . :in $ ?c :where [?s "approval-step/contract" ?c]]', cid) || 0;
        const doneSteps = db.q('[:find (count ?s) . :in $ ?c :where [?s "approval-step/contract" ?c] [?s "approval-step/completed?" true]]', cid) || 0;
        if (allSteps > 0 && doneSteps === allSteps) {
          db.transact([[':db/add', cid, 'contract/status', 'approved']]);
          pushBot(c, 'Все шаги завершены — договор утверждён.');
        }
      }
      showApprovalList(c, cid);
      return;
    }
    case 'add': {
      transition(c.chatId, 'input', { action: 'create-approval-step', contractId: id });
      pushBot(c, 'Введите название шага согласования:');
      return;
    }
    case 'note': {
      const stepId = parseInt(args[0]);
      const cid = parseInt(args[1]);
      transition(c.chatId, 'input', { action: 'edit-field', id: stepId, attr: 'approval-step/notes', returnTo: 'approval-list', returnId: cid });
      pushBot(c, 'Введите примечание к шагу:');
      return;
    }
    case 'del': {
      const stepId = parseInt(args[0]);
      const cid = parseInt(args[1]);
      db.transact([[':db.fn/retractEntity', stepId]]);
      pushBot(c, 'Шаг удалён.');
      showApprovalList(c, cid);
      return;
    }
  }
}

function showApprovalList(c, cid) {
  const steps = db.q('[:find [(pull ?s [":db/id", "approval-step/name", "approval-step/completed?", "approval-step/order", "approval-step/completed-by", "approval-step/completed-at", "approval-step/notes"]) ...] :in $ ?c :where [?s "approval-step/contract" ?c]]', cid);
  const sorted = (steps || []).sort((a, b) => (a['approval-step/order'] || 0) - (b['approval-step/order'] || 0));

  if (!sorted.length) {
    pushBot(c, `📋 Согласование\n\n(пусто)`, [[{ text: '➕ Шаг', cb: `ctappr:add:${cid}` }], [{ text: '◀️ Назад', cb: `ct:card:${cid}` }]]);
    return;
  }

  const lines = sorted.map((s, i) => {
    const icon = s['approval-step/completed?'] ? '✅' : '⬜';
    let line = `${i + 1}. ${icon} ${s['approval-step/name']}`;
    if (s['approval-step/completed?'] && s['approval-step/completed-by']) {
      const byRef = s['approval-step/completed-by'];
      const byId = refId(byRef);
      const byName = db.pull('["db/name"]', byId)?.['db/name'] || '?';
      line += ` — ${byName}`;
      if (s['approval-step/completed-at']) line += ` (${s['approval-step/completed-at']})`;
    }
    if (s['approval-step/notes']) line += `\n   💬 ${s['approval-step/notes']}`;
    return line;
  });

  const btns = [];
  sorted.forEach(s => {
    btns.push([
      { text: `${s['approval-step/completed?'] ? '✅' : '⬜'} ${(s['approval-step/name'] || '?').slice(0, 18)}`, cb: `ctappr:toggle:${s[':db/id']}` },
      { text: '💬', cb: `ctappr:note:${s[':db/id']}:${cid}` },
      { text: '🗑', cb: `ctappr:del:${s[':db/id']}:${cid}` },
    ]);
  });
  btns.push([{ text: '➕ Шаг', cb: `ctappr:add:${cid}` }]);
  btns.push([{ text: '◀️ Назад', cb: `ct:card:${cid}` }]);
  pushBot(c, `📋 Согласование\n\n${lines.join('\n')}`, btns);
}

// ======================================================================
// ACCOUNTING
// ======================================================================
function routeAccounting(c, action, args) {
  const id = args[0] ? parseInt(args[0]) : null;
  switch (action) {
    case 'hub': return showAccountingHub(c);
    case 'card': return showFinancialCard(c, id);
    case 'amt': case 'paid': case 'sched':
      return editFinancialField(c, action, id);
  }
}

function showAccountingHub(c) {
  const projects = db.q(`[:find [(pull ?e [":db/id", "db/name"]) ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${c.chatId}] [?a "assignment/engagement" ?e] [?e "engagement/is-project?" true]]`);

  // Upcoming tax deadlines
  const upcoming = db.q('[:find [(pull ?t ["tax-period/type", "tax-period/deadline"]) ...] :where [?t "tax-period/status" "upcoming"]]');
  const soon = (upcoming || []).filter(t => {
    const dl = t['tax-period/deadline'];
    if (!dl) return false;
    const diff = (new Date(dl) - new Date()) / (1000 * 60 * 60 * 24);
    return diff <= 30 && diff >= 0;
  });

  let text = '💰 Бухгалтерия\n';
  if (soon.length > 0) {
    text += `\n⚠️ Ближайшие дедлайны:\n`;
    soon.forEach(t => { text += `  ${t['tax-period/type']} — ${t['tax-period/deadline']}\n`; });
  }
  text += '\nВыберите проект:';

  const btns = (projects || []).slice(0, 8).map(p => [{ text: `💰 ${(p['db/name'] || '?').slice(0, 22)}`, cb: `acc:card:${p[':db/id']}` }]);
  btns.push([{ text: '📅 Налоговый календарь', cb: 'tax:hub' }]);
  btns.push([{ text: '◀️ Меню', cb: 'menu:main' }]);
  pushBot(c, text, btns);
}

function showFinancialCard(c, eid) {
  const eName = db.pull('["db/name"]', eid)?.['db/name'] || '?';
  // Sum from contracts
  const contracts = db.q('[:find [(pull ?c ["contract/amount", "contract/payment-received", "contract/payment-schedule"]) ...] :in $ ?e :where [?c "contract/engagement" ?e]]', eid);
  const totalAmt = (contracts || []).reduce((s, c) => s + (c['contract/amount'] || 0), 0);
  const totalPaid = (contracts || []).reduce((s, c) => s + (c['contract/payment-received'] || 0), 0);
  const schedule = contracts?.[0]?.['contract/payment-schedule'] || '—';
  const remaining = totalAmt - totalPaid;

  pushBot(c, 
    `💰 Финансы: ${eName}\n\n` +
    `Сумма договора: ${totalAmt ? `${Math.round(totalAmt).toLocaleString()} ₸` : '—'}\n` +
    `Получено: ${totalPaid ? `${Math.round(totalPaid).toLocaleString()} ₸` : '—'}\n` +
    `Остаток: ${totalAmt ? `${Math.round(remaining).toLocaleString()} ₸` : '—'}\n` +
    `График: ${schedule}\n` +
    `\nДоговоры: ${contracts?.length || 0}`,
    [
      [{ text: '💰 Сумма', cb: `acc:amt:${eid}` }, { text: '💳 Оплата', cb: `acc:paid:${eid}` }, { text: '📅 График', cb: `acc:sched:${eid}` }],
      [{ text: '📄 Договоры', cb: `ct:list:${eid}` }],
      [{ text: '◀️ Назад', cb: `proj:card:${eid}` }],
    ]
  );
}

function editFinancialField(c, action, eid) {
  const contracts = db.q('[:find [(pull ?c [":db/id", "contract/status"]) ...] :in $ ?e :where [?c "contract/engagement" ?e]]', eid);
  const signed = contracts?.find(c => c['contract/status'] === 'signed') || contracts?.[0];
  if (!signed) {
    pushBot(c, 'Нет договора для редактирования.', [[{ text: '◀️ Назад', cb: `acc:card:${eid}` }]]);
    return;
  }
  const cid = signed[':db/id'];
  const attrs = { amt: 'contract/amount', paid: 'contract/payment-received', sched: 'contract/payment-schedule' };
  const labels = { amt: 'сумму договора', paid: 'сумму полученных платежей', sched: 'график платежей' };
  const inputAction = action === 'sched' ? 'edit-field' : 'edit-number';
  transition(c.chatId, 'input', { action: inputAction, id: cid, attr: attrs[action], returnTo: 'financial-card', returnId: eid });
  pushBot(c, `Введите ${labels[action]}:`);
}

// ======================================================================
// UTILITY HELPERS
// ======================================================================
function refId(ref) {
  if (typeof ref !== 'object') return ref;
  return ref[':db/id'] ?? ref['id'] ?? ref;
}

function editField(c, id, attr, label, returnTo) {
  transition(c.chatId, 'input', { action: 'edit-field', id, attr, returnTo, returnId: id });
  pushBot(c, `Введите ${label}:`);
}

// ======================================================================
// FLOW DSL ENGINE
// ======================================================================
const FLOWS = {
  'assign-task': {
    title: 'Назначить задачу',
    steps: [
      { id: 'task', type: 'option-select', label: 'Выберите задачу:', query: 'my-backlog-tasks' },
      { id: 'person', type: 'person-picker', label: 'Кому назначить?', query: 'active-parties' },
      { id: 'confirm', type: 'confirm', label: (ctx) => `Назначить "${ctx.taskName}" → ${ctx.personName}?` },
    ],
    action: 'reassign',
  },
  'assign-lead': {
    title: 'Передать лид',
    steps: [
      { id: 'lead', type: 'option-select', label: 'Выберите лид:', query: 'my-active-leads' },
      { id: 'person', type: 'person-picker', label: 'Кому передать?', query: 'active-parties' },
      { id: 'confirm', type: 'confirm', label: (ctx) => `Передать "${ctx.leadName}" → ${ctx.personName}?` },
    ],
    action: 'transfer',
  },
  'create-task-for': {
    title: 'Создать задачу для другого',
    steps: [
      { id: 'person', type: 'person-picker', label: 'Для кого создать задачу?', query: 'active-parties' },
      { id: 'name', type: 'text-input', label: 'Введите название задачи:' },
      { id: 'confirm', type: 'confirm', label: (ctx) => `Создать "${ctx.name}" для ${ctx.personName}?` },
    ],
    action: 'create-for',
  },
  'add-team-member': {
    title: 'Добавить в команду',
    steps: [
      { id: 'person', type: 'person-picker', label: 'Кого добавить?', query: 'project-team-or-all' },
    ],
    action: 'new-party',
  },
};

const FLOW_QUERIES = {
  'my-backlog-tasks': (c) => {
    const tasks = db.q(`[:find [(pull ?t [":db/id", "db/name"]) ...] :where [?t "task/assigned-to" ?p] [?p "party/chat-id" ${c.chatId}] [?t "task/status" "backlog"]]`);
    return (tasks || []).map(t => ({ id: t[':db/id'], label: t['db/name'] || '?' }));
  },
  'active-parties': (c) => {
    const parties = db.q(`[:find [(pull ?p [":db/id", "db/name"]) ...] :where [?p "party/type" "internal"] [?p "party/chat-id" _] (not [?p "party/terminated?" true]) (not [?p "party/chat-id" ${c.chatId}])]`);
    return (parties || []).map(p => ({ id: p[':db/id'], label: p['db/name'] || '?' }));
  },
  'my-active-leads': (c) => {
    const leads = db.q(`[:find [(pull ?e [":db/id", "db/name", "engagement/contact-name"]) ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${c.chatId}] [?a "assignment/engagement" ?e] [?e "engagement/phase" ?ph] (not [?e "engagement/is-project?" true]) (or [?e "engagement/phase" "lead"] [?e "engagement/phase" "knocking"] [?e "engagement/phase" "opportunity"] [?e "engagement/phase" "proposal"] [?e "engagement/phase" "negotiation"])]`);
    return (leads || []).map(l => ({ id: l[':db/id'], label: l['engagement/contact-name'] || l['db/name'] || '?' }));
  },
  'project-team-or-all': (c) => {
    const { ctx: fc } = fsmGet(c.chatId);
    const engId = fc.flowCtx?.engId;
    if (engId) {
      const team = db.q('[:find [(pull ?p [":db/id", "db/name"]) ...] :in $ ?e :where [?a "assignment/engagement" ?e] [?a "assignment/party" ?p]]', engId);
      if (team?.length) return team.map(p => ({ id: p[':db/id'], label: p['db/name'] || '?' }));
    }
    return FLOW_QUERIES['active-parties'](c);
  },
};

const FLOW_ACTIONS = {
  'reassign': (c, flowCtx) => {
    db.transact([[':db/add', flowCtx.task, 'task/assigned-to', flowCtx.person]]);
    pushBot(c, `Задача назначена на ${flowCtx.personName}.`);
    const taskName = db.pull('["db/name"]', flowCtx.task)?.['db/name'] || 'задача';
    maybeSpawnUser(c.chatId, flowCtx.person, `📋 Вам назначена задача: ${taskName}`);
    showTasksHub(c);
  },
  'transfer': (c, flowCtx) => {
    const oldAssignment = db.q('[:find ?a . :in $ ?e ?p :where [?a "assignment/engagement" ?e] [?a "assignment/party" ?p]]', flowCtx.lead, db.currentUser(c.chatId));
    if (oldAssignment) db.transact([[':db/add', oldAssignment, 'assignment/raci', 'consulted']]);
    db.transact([{ 'assignment/party': flowCtx.person, 'assignment/engagement': flowCtx.lead, 'assignment/raci': 'responsible' }]);
    pushBot(c, `Лид передан ${flowCtx.personName}.`);
    const leadName = db.pull('["db/name"]', flowCtx.lead)?.['db/name'] || 'лид';
    maybeSpawnUser(c.chatId, flowCtx.person, `📨 Вам передан лид: ${leadName}`);
    showMyLeads(c);
  },
  'create-for': (c, flowCtx) => {
    db.transact([{ 'db/entity-type': 'task', 'db/name': flowCtx.name, 'task/status': 'backlog', 'task/assigned-to': flowCtx.person, 'task/owner': db.currentUser(c.chatId) }]);
    pushBot(c, `Задача "${flowCtx.name}" создана для ${flowCtx.personName}.`);
    maybeSpawnUser(c.chatId, flowCtx.person, `📋 Вам назначена задача: ${flowCtx.name}`);
    showTasksHub(c);
  },
  'new-party': (c, flowCtx) => {
    const engId = flowCtx.engId;
    if (engId) {
      db.transact([{ 'assignment/party': flowCtx.person, 'assignment/engagement': engId, 'assignment/raci': 'informed' }]);
      pushBot(c, `${flowCtx.personName} добавлен(а) в команду.`);
      const projName = db.pull('["db/name"]', engId)?.['db/name'] || 'проект';
      maybeSpawnUser(c.chatId, flowCtx.person, `👥 Вас добавили в команду: ${projName}`);
      showTeam(c, engId);
    }
  },
};

function startFlow(c, flowId) {
  const flow = FLOWS[flowId];
  if (!flow) { pushBot(c, 'Неизвестный flow.'); return; }
  const flowCtx = {};
  transition(c.chatId, 'flow', { flowId, step: 0, flowCtx });
  showFlowStep(c, flowId, 0, flowCtx);
}

function showFlowStep(c, flowId, idx, flowCtx) {
  const flow = FLOWS[flowId];
  if (!flow || idx >= flow.steps.length) return;
  const step = flow.steps[idx];

  switch (step.type) {
    case 'option-select':
    case 'person-picker': {
      const queryFn = FLOW_QUERIES[step.query];
      const items = queryFn ? queryFn(c) : [];
      if (!items.length) {
        idle(c.chatId);
        pushBot(c, 'Список пуст.', [[{ text: '◀️ Отмена', cb: 'menu:main' }]]);
        return;
      }
      const btns = items.slice(0, 10).map(item =>
        [{ text: item.label.slice(0, 28), cb: `flow:select:${flowId}:${idx}:${item.id}` }]
      );
      btns.push([{ text: '◀️ Отмена', cb: 'menu:main' }]);
      pushBot(c, step.label, btns);
      return;
    }
    case 'text-input': {
      transition(c.chatId, 'input', { action: 'flow-text', flowId, step: idx, flowCtx });
      pushBot(c, step.label);
      return;
    }
    case 'confirm': {
      const label = typeof step.label === 'function' ? step.label(flowCtx) : step.label;
      pushBot(c, label, [
        [{ text: '✅ Да', cb: `flow:confirm:${flowId}:${idx}` }, { text: '❌ Отмена', cb: 'menu:main' }],
      ]);
      return;
    }
  }
}

function routeFlow(c, action, rest) {
  const flowId = rest[0];
  const idx = rest[1] ? parseInt(rest[1]) : 0;
  const value = rest[2];

  switch (action) {
    case 'start':
      startFlow(c, flowId);
      return;
    case 'select': {
      const { ctx: fc } = fsmGet(c.chatId);
      const flow = FLOWS[flowId];
      if (!flow) return;
      const step = flow.steps[idx];
      const itemId = parseInt(value);
      const itemName = db.pull('["db/name", "engagement/contact-name"]', itemId);
      const flowCtx = { ...(fc.flowCtx || {}) };
      flowCtx[step.id] = itemId;
      flowCtx[step.id + 'Name'] = itemName?.['engagement/contact-name'] || itemName?.['db/name'] || '?';
      const nextStep = idx + 1;
      if (nextStep < flow.steps.length) {
        transition(c.chatId, 'flow', { flowId, step: nextStep, flowCtx });
        showFlowStep(c, flowId, nextStep, flowCtx);
      } else {
        idle(c.chatId);
        FLOW_ACTIONS[flow.action]?.(c, flowCtx);
      }
      return;
    }
    case 'confirm': {
      const { ctx: fc } = fsmGet(c.chatId);
      const flow = FLOWS[flowId];
      if (!flow) return;
      idle(c.chatId);
      FLOW_ACTIONS[flow.action]?.(c, fc.flowCtx || {});
      return;
    }
    default:
      pushBot(c, 'Flow: неизвестная команда');
  }
}

// ======================================================================
// LEAD SCORING
// ======================================================================
function getCriteriaForPhase(phase) {
  const criteria = db.q('[:find [(pull ?c [":db/id", "db/name", "lead-criterion/label", "lead-criterion/order", "lead-criterion/phase", "lead-criterion/category"]) ...] :in $ ?phase :where [?c "lead-criterion/phase" ?phase]]', phase);
  return (criteria || []).sort((a, b) => (a['lead-criterion/order'] || 0) - (b['lead-criterion/order'] || 0));
}

function getAnswersForCriterion(criterionId) {
  const answers = db.q('[:find [(pull ?a [":db/id", "criterion-answer/text", "criterion-answer/score", "criterion-answer/order", "criterion-answer/comments-required", "criterion-answer/criterion"]) ...] :in $ ?c :where [?a "criterion-answer/criterion" ?c]]', criterionId);
  return (answers || []).sort((a, b) => (a['criterion-answer/order'] || 0) - (b['criterion-answer/order'] || 0));
}

function getExistingScores(engId, phase) {
  const criteria = getCriteriaForPhase(phase);
  const criteriaIds = new Set(criteria.map(c => c[':db/id']));
  const scores = db.q('[:find [(pull ?s [":db/id", "engagement-score/criterion", "engagement-score/value", "engagement-score/answer"]) ...] :in $ ?e :where [?s "engagement-score/engagement" ?e]]', engId);
  return (scores || []).filter(s => criteriaIds.has(refId(s['engagement-score/criterion'])));
}

function saveScore(engId, criterionId, answerId, value) {
  // Check if score already exists for this engagement+criterion
  const existing = db.q('[:find ?s . :in $ ?e ?c :where [?s "engagement-score/engagement" ?e] [?s "engagement-score/criterion" ?c]]', engId, criterionId);
  if (existing) {
    db.transact([
      [':db/add', existing, 'engagement-score/answer', answerId],
      [':db/add', existing, 'engagement-score/value', value],
    ]);
  } else {
    db.transact([{ 'engagement-score/engagement': engId, 'engagement-score/criterion': criterionId, 'engagement-score/answer': answerId, 'engagement-score/value': value }]);
  }
}

function getGoNoGoStatus(engId) {
  const criteria = getCriteriaForPhase('go-no-go');
  const scores = getExistingScores(engId, 'go-no-go');
  const total = scores.reduce((s, sc) => s + (sc['engagement-score/value'] || 0), 0);
  return { answered: scores.length, total: criteria.length, score: total, threshold: 25, isGo: total > 25 };
}

function getQualificationStatus(engId) {
  const criteria = getCriteriaForPhase('qualification');
  const scores = getExistingScores(engId, 'qualification');
  const total = scores.reduce((s, sc) => s + (sc['engagement-score/value'] || 0), 0);
  return { answered: scores.length, total: criteria.length, score: total };
}

function startScoring(c, engId, phase) {
  const criteria = getCriteriaForPhase(phase);
  if (!criteria.length) { pushBot(c, 'Критерии не найдены.'); return; }
  transition(c.chatId, 'scoring-lead', { engId, phase });

  pushBot(c, `Оценка: ${phase === 'go-no-go' ? 'Go/No-Go' : 'Квалификация'}\n${criteria.length} вопросов`, [
    [{ text: '▶️ По порядку', cb: `scoremode:seq:${engId}` }],
    [{ text: '📋 Выборочно', cb: `scoremode:sel:${engId}` }],
    [{ text: '◀️ Назад', cb: `eng:card:${engId}` }],
  ]);
}

function routeScore(c, action, rest) {
  const engId = parseInt(rest[0]);
  switch (action) {
    case 'gng': return startScoring(c, engId, 'go-no-go');
    case 'qual': return startScoring(c, engId, 'qualification');
  }
}

function routeScoreMode(c, action, rest) {
  const engId = parseInt(rest[0]);
  const { ctx: fc } = fsmGet(c.chatId);
  const phase = fc.phase;
  if (!phase) return;
  const criteria = getCriteriaForPhase(phase);

  // Store mode in FSM so advanceScoring knows how to proceed
  transition(c.chatId, 'scoring-lead', { engId, phase, mode: action });

  if (action === 'seq') {
    const scores = getExistingScores(engId, phase);
    const answeredCIds = new Set(scores.map(s => refId(s['engagement-score/criterion'])));
    const idx = criteria.findIndex(c => !answeredCIds.has(c[':db/id']));
    if (idx === -1) {
      idle(c.chatId);
      showScoringResult(c, engId, phase);
      return;
    }
    showLeadScoringQuestion(c, engId, criteria[idx], idx, criteria.length);
  } else {
    showScoringList(c, engId, phase);
  }
}

function showScoringList(c, engId, phase) {
  const criteria = getCriteriaForPhase(phase);
  const scores = getExistingScores(engId, phase);
  const scoreMap = {};
  scores.forEach(s => { scoreMap[refId(s['engagement-score/criterion'])] = s['engagement-score/value']; });

  const btns = criteria.map((cr, i) => {
    const val = scoreMap[cr[':db/id']];
    const icon = val !== undefined ? `✅ (${val})` : '⬜';
    return [{ text: `${icon} ${(cr['lead-criterion/label'] || cr['db/name']).slice(0, 28)}`, cb: `scoreq:pick:${i}` }];
  });
  btns.push([{ text: '📊 Результат', cb: `scoreq:result:${engId}` }]);
  btns.push([{ text: '◀️ Назад', cb: `eng:card:${engId}` }]);
  pushBot(c, `${phase === 'go-no-go' ? 'Go/No-Go' : 'Квалификация'} — выберите вопрос:`, btns);
}

function showLeadScoringQuestion(c, engId, crit, idx, total) {
  const label = crit['lead-criterion/label'] || crit['db/name'];

  // Get answers for this criterion
  const answers = getAnswersForCriterion(crit[':db/id']);
  if (!answers.length) {
    pushBot(c, `Нет вариантов ответа для: ${label}`, [[{ text: '◀️ Назад', cb: `eng:card:${engId}` }]]);
    return;
  }

  const btns = answers.map(a => {
    // CRITICAL: criterion-id comes from session criteria, not from answer entity
    return [{ text: `${a['criterion-answer/text']} (${a['criterion-answer/score']})`, cb: `scoreq:ans:${a[':db/id']}:${idx}` }];
  });
  btns.push([{ text: '⏩ Пропустить', cb: `scoreq:skip:${idx}` }]);
  btns.push([{ text: '◀️ Назад', cb: `eng:card:${engId}` }]);

  pushBot(c, `(${idx + 1}/${total}) ${label}`, btns);
}

function routeScoreQuestion(c, action, rest) {
  const { ctx: fc } = fsmGet(c.chatId);
  const engId = fc.engId;
  const phase = fc.phase;
  if (!engId || !phase) return;
  const criteria = getCriteriaForPhase(phase);

  switch (action) {
    case 'pick': {
      const idx = parseInt(rest[0]);
      showLeadScoringQuestion(c, engId, criteria[idx], idx, criteria.length);
      return;
    }
    case 'ans': {
      const answerId = parseInt(rest[0]);
      const idx = parseInt(rest[1]);
      const crit = criteria[idx];
      const answer = db.pull('["criterion-answer/score", "criterion-answer/comments-required", "criterion-answer/criterion"]', answerId);
      const score = answer?.['criterion-answer/score'] || 0;

      saveScore(engId, crit[':db/id'], answerId, score);

      if (answer?.['criterion-answer/comments-required']) {
        transition(c.chatId, 'input', { action: 'scoring-comment', engId, criterionId: crit[':db/id'], idx, phase });
        pushBot(c, 'Пожалуйста, добавьте комментарий:');
        return;
      }

      advanceScoring(c, engId, idx, phase);
      return;
    }
    case 'skip': {
      const idx = parseInt(rest[0]);
      advanceScoring(c, engId, idx, phase);
      return;
    }
    case 'result': {
      idle(c.chatId);
      showScoringResult(c, parseInt(rest[0]), phase);
      return;
    }
  }
}

function advanceScoring(c, engId, currentIdx, phase) {
  const { ctx: fc } = fsmGet(c.chatId);
  const mode = fc.mode || 'seq';

  // In selective mode, return to the question list after each answer
  if (mode === 'sel') {
    transition(c.chatId, 'scoring-lead', { engId, phase, mode });
    showScoringList(c, engId, phase);
    return;
  }

  // Sequential mode: advance to next unanswered question
  const criteria = getCriteriaForPhase(phase);
  const scores = getExistingScores(engId, phase);
  const answeredCIds = new Set(scores.map(s => refId(s['engagement-score/criterion'])));

  let nextIdx = -1;
  for (let i = currentIdx + 1; i < criteria.length; i++) {
    if (!answeredCIds.has(criteria[i][':db/id'])) { nextIdx = i; break; }
  }
  if (nextIdx === -1) {
    for (let i = 0; i <= currentIdx; i++) {
      if (!answeredCIds.has(criteria[i][':db/id'])) { nextIdx = i; break; }
    }
  }

  if (nextIdx === -1) {
    idle(c.chatId);
    showScoringResult(c, engId, phase);
  } else {
    transition(c.chatId, 'scoring-lead', { engId, phase, mode });
    showLeadScoringQuestion(c, engId, criteria[nextIdx], nextIdx, criteria.length);
  }
}

function showScoringResult(c, engId, phase) {
  const criteria = getCriteriaForPhase(phase);
  const scores = getExistingScores(engId, phase);
  const total = scores.reduce((s, sc) => s + (sc['engagement-score/value'] || 0), 0);

  let resultText = '';
  if (phase === 'go-no-go') {
    const isGo = total > 25;
    resultText = `📊 Go/No-Go результат\n\nБаллы: ${total}/30\nПорог: >25\nРешение: ${isGo ? '✅ GO' : '❌ NO GO'}\nОтветы: ${scores.length}/${criteria.length}`;

    // Auto-advance on GO
    if (isGo && scores.length === criteria.length) {
      const e = db.pull('["engagement/phase"]', engId);
      if (e?.['engagement/phase'] === 'lead' || e?.['engagement/phase'] === 'knocking') {
        db.transact([[':db/add', engId, 'engagement/phase', 'opportunity']]);
        resultText += '\n\n→ Фаза обновлена: opportunity';
      }
    }
  } else {
    resultText = `📊 Квалификация\n\nБаллы: ${total}\nОтветы: ${scores.length}/${criteria.length}`;
  }

  pushBot(c, resultText, [
    [{ text: '📋 Карточка лида', cb: `eng:card:${engId}` }],
    [{ text: '◀️ Мои лиды', cb: 'eng:my' }],
  ]);
}

// ======================================================================
// LEAD EDIT + PHASE TRANSITIONS
// ======================================================================
function showLeadEditMenu(c, eid) {
  pushBot(c, 'Выберите поле для редактирования:', [
    [{ text: 'Имя', cb: `ledit:name:${eid}` }, { text: 'Компания', cb: `ledit:entity:${eid}` }],
    [{ text: 'Услуги', cb: `ledit:services:${eid}` }, { text: 'Оценка', cb: `ledit:estimation:${eid}` }],
    [{ text: 'Телефон', cb: `ledit:phone:${eid}` }, { text: 'Заметки', cb: `ledit:notes:${eid}` }],
    [{ text: 'Вероятность', cb: `ledit:prob:${eid}` }],
    [{ text: '◀️ Назад', cb: `eng:card:${eid}` }],
  ]);
}

function routeLeadEdit(c, action, rest) {
  const id = parseInt(rest[0]);
  switch (action) {
    case 'menu': return showLeadEditMenu(c, id);
    case 'name': return editField(c, id, 'engagement/contact-name', 'имя контакта', 'lead-card');
    case 'entity': return editField(c, id, 'engagement/contact-entity', 'название компании', 'lead-card');
    case 'phone': return editField(c, id, 'engagement/contact-phone', 'телефон', 'lead-card');
    case 'notes': return editField(c, id, 'db/notes', 'заметки', 'lead-card');
    case 'estimation':
      transition(c.chatId, 'input', { action: 'edit-number', id, attr: 'engagement/estimation-kzt', returnTo: 'lead-card', returnId: id });
      pushBot(c, 'Введите оценку (тенге):');
      return;
    case 'prob':
      transition(c.chatId, 'input', { action: 'edit-percent', id, attr: 'engagement/probability', returnTo: 'lead-card', returnId: id });
      pushBot(c, 'Введите вероятность (0-100%):');
      return;
    case 'services': return showServicePicker(c, id);
  }
}

function showServicePicker(c, engId) {
  const services = db.q('[:find [(pull ?s [":db/id", "db/name"]) ...] :where [?s "db/entity-type" "service"]]');
  const current = db.pull('["engagement/services"]', engId);
  const currentIds = new Set((current?.['engagement/services'] || []).map(r => refId(r)));

  const btns = (services || []).map(s => {
    const selected = currentIds.has(s[':db/id']);
    return [{ text: `${selected ? '✅' : '⬜'} ${s['db/name']}`, cb: `svc:toggle:${s[':db/id']}:${engId}` }];
  });
  btns.push([{ text: '✅ Готово', cb: `svc:done:${engId}` }]);
  pushBot(c, 'Выберите услуги:', btns);
}

function routeServicePicker(c, action, rest) {
  if (action === 'toggle') {
    const svcId = parseInt(rest[0]);
    const engId = parseInt(rest[1]);
    const current = db.pull('["engagement/services"]', engId);
    const currentIds = (current?.['engagement/services'] || []).map(r => refId(r));
    const idx = currentIds.indexOf(svcId);
    if (idx >= 0) {
      // Remove — retract
      db.transact([[':db/retract', engId, 'engagement/services', svcId]]);
    } else {
      // Add
      db.transact([[':db/add', engId, 'engagement/services', svcId]]);
    }
    showServicePicker(c, engId);
    return;
  }
  if (action === 'done') {
    const engId = parseInt(rest[0]);
    pushBot(c, 'Услуги обновлены.');
    showLeadCard(c, engId);
    return;
  }
}

// ======================================================================
// TYPICAL TASKS
// ======================================================================
function showTypicalTasks(c) {
  const userId = db.currentUser(c.chatId);
  const tasks = db.q('[:find [(pull ?t [":db/id", "db/name", "typical-task/name", "typical-task/slot", "typical-task/engagement"]) ...] :in $ ?p :where [?t "typical-task/party" ?p]]', userId);
  const sorted = (tasks || []).sort((a, b) => (a['typical-task/slot'] || 0) - (b['typical-task/slot'] || 0));

  if (!sorted.length) {
    pushBot(c, 'Типовые задачи\n\n(пусто)', [
      [{ text: '➕ Добавить', cb: 'typical:create' }],
      [{ text: '◀️ Задачи', cb: 'tasks:hub' }],
    ]);
    return;
  }

  const lines = sorted.map((t, i) => `${i + 1}. ${t['typical-task/name'] || t['db/name']}`);
  const btns = sorted.slice(0, 5).map(t =>
    [{ text: `▶ ${(t['typical-task/name'] || t['db/name'] || '?').slice(0, 25)}`, cb: `typical:exec:${t[':db/id']}` }]
  );
  if (sorted.length < 5) btns.push([{ text: '➕ Добавить', cb: 'typical:create' }]);
  btns.push([{ text: '◀️ Задачи', cb: 'tasks:hub' }]);
  pushBot(c, `⭐ Типовые задачи:\n\n${lines.join('\n')}`, btns);
}

function executeTypicalTask(c, typicalId) {
  const tt = db.pull('["typical-task/name", "typical-task/engagement"]', typicalId);
  const name = tt?.['typical-task/name'] || 'Задача';
  const engRef = tt?.['typical-task/engagement'];
  const engId = engRef ? refId(engRef) : null;
  const userId = db.currentUser(c.chatId);

  const cur = currentTask(c.chatId);
  if (cur) {
    db.transact([[':db/add', cur, 'task/status', 'backlog']]);
  }

  const datom = { 'db/entity-type': 'task', 'db/name': name, 'task/status': 'in-progress', 'task/assigned-to': userId, 'task/owner': userId };
  if (engId) datom['task/engagement'] = engId;
  db.transact([datom]);
  pushBot(c, `Задача создана и взята в работу:\n"${name}"`);
  showMainMenu(c);
}

function routeTypicalTasks(c, action, rest) {
  switch (action) {
    case 'list': return showTypicalTasks(c);
    case 'exec': return executeTypicalTask(c, parseInt(rest[0]));
    case 'create':
      transition(c.chatId, 'input', { action: 'create-typical-task' });
      pushBot(c, 'Введите название типовой задачи:\n\n(или /cancel для отмены)');
      return;
  }
}

// ======================================================================
// TAX CALENDAR
// ======================================================================
function showTaxCalendar(c) {
  const periods = db.q('[:find [(pull ?t [":db/id", "tax-period/type", "tax-period/year", "tax-period/quarter", "tax-period/deadline", "tax-period/status", "tax-period/submitted-at"]) ...] :where [?t "db/entity-type" "tax-period"]]');
  if (!periods?.length) {
    pushBot(c, '📅 Налоговый календарь\n\n(пусто)', [[{ text: '◀️ Назад', cb: 'acc:hub' }]]);
    return;
  }

  // Group by quarter
  const grouped = {};
  (periods || []).forEach(p => {
    const key = `Q${p['tax-period/quarter']} ${p['tax-period/year']}`;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(p);
  });

  const statusIcon = { upcoming: '🔵', submitted: '✅', overdue: '🔴' };
  let text = '📅 Налоговый календарь\n';
  const btns = [];

  Object.keys(grouped).sort().forEach(key => {
    text += `\n${key}:\n`;
    grouped[key].sort((a, b) => (a['tax-period/deadline'] || '').localeCompare(b['tax-period/deadline'] || '')).forEach(p => {
      const icon = statusIcon[p['tax-period/status']] || '⬜';
      text += `  ${icon} ${p['tax-period/type']} — ${p['tax-period/deadline'] || '?'}`;
      if (p['tax-period/submitted-at']) text += ` (сдано ${p['tax-period/submitted-at'].slice(0, 10)})`;
      text += '\n';
      if (p['tax-period/status'] !== 'submitted') {
        btns.push([{ text: `✅ ${p['tax-period/type']} ${key}`, cb: `tax:mark:${p[':db/id']}` }]);
      }
    });
  });

  btns.push([{ text: '◀️ Бухгалтерия', cb: 'acc:hub' }]);
  pushBot(c, text, btns);
}

function routeTax(c, action, rest) {
  switch (action) {
    case 'hub': return showTaxCalendar(c);
    case 'mark': {
      const id = parseInt(rest[0]);
      const now = new Date().toISOString().slice(0, 10);
      db.transact([
        [':db/add', id, 'tax-period/status', 'submitted'],
        [':db/add', id, 'tax-period/submitted-at', now],
      ]);
      pushBot(c, 'Отмечено как сданное.');
      showTaxCalendar(c);
      return;
    }
    case 'note': {
      const id = parseInt(rest[0]);
      transition(c.chatId, 'input', { action: 'edit-field', id, attr: 'tax-period/notes', returnTo: 'tax-calendar' });
      pushBot(c, 'Введите примечание:');
      return;
    }
  }
}

// ======================================================================
// SETTINGS
// ======================================================================
function showSettingsMenu(c) {
  const userId = db.currentUser(c.chatId);
  const lang = userId ? (db.pull('["party/language"]', userId)?.['party/language'] || 'ru') : 'ru';
  pushBot(c, '⚙️ Настройки', [
    [{ text: `🌐 Язык: ${lang.toUpperCase()}`, cb: 'settings:lang' }],
    [{ text: '◀️ Меню', cb: 'menu:main' }],
  ]);
}

function showLanguagePicker(c) {
  const userId = db.currentUser(c.chatId);
  const current = userId ? (db.pull('["party/language"]', userId)?.['party/language'] || 'ru') : 'ru';
  const langs = [
    { code: 'ru', label: '🇷🇺 Русский' },
    { code: 'en', label: '🇬🇧 English' },
    { code: 'kz', label: '🇰🇿 Қазақша' },
  ];
  const btns = langs.map(l => [{ text: `${l.code === current ? '✅ ' : ''}${l.label}`, cb: `settings:setlang:${l.code}` }]);
  btns.push([{ text: '◀️ Назад', cb: 'settings:menu' }]);
  pushBot(c, 'Выберите язык:', btns);
}

function routeSettings(c, action, rest) {
  switch (action) {
    case 'menu': return showSettingsMenu(c);
    case 'lang': return showLanguagePicker(c);
    case 'setlang': {
      const lang = rest[0];
      const userId = db.currentUser(c.chatId);
      if (userId) db.transact([[':db/add', userId, 'party/language', lang]]);
      pushBot(c, `Язык изменён: ${lang.toUpperCase()}`);
      showSettingsMenu(c);
      return;
    }
  }
}

// ======================================================================
// MISC
// ======================================================================
function handleLanguage(c, lang) { pushBot(c, `Язык: ${lang}`); }
