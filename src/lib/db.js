// =============================================================================
// DataScript Database — Connection + Seed Data
// =============================================================================
import datascript from 'datascript';
import schema from './schema.js';

// --- Connection ---
export const conn = datascript.create_conn(schema);

// --- Helpers ---
export function db() { return datascript.db(conn); }
export function q(query, ...args) {
  // DataScript inline pull does not return entity IDs. Detect collection-pull
  // queries and rewrite them so the entity ID is returned alongside the pull,
  // then merge it back as ':db/id' so callers can use [':db/id'] uniformly.
  const m = query.match(/\[:find\s+\[\(pull\s+(\?\w+)\s+(\[[^\]]*\])\)\s*\.\.\.\]/);
  if (m) {
    const v = m[1];
    const rewritten = query.replace(
      /\[:find\s+\[\(pull\s+\?\w+\s+\[[^\]]*\]\)\s*\.\.\.\]/,
      `[:find ${v} (pull ${v} ${m[2]})`
    );
    const rows = datascript.q(rewritten, db(), ...args);
    if (!Array.isArray(rows)) return rows;
    return rows.map(row => {
      if (Array.isArray(row) && row.length === 2 && row[1] && typeof row[1] === 'object') {
        row[1][':db/id'] = row[0];
        return row[1];
      }
      return row;
    });
  }
  return datascript.q(query, db(), ...args);
}
export function entity(id) { return datascript.entity(db(), id); }
export function transact(datoms) { return datascript.transact(conn, datoms); }
export function pull(pattern, id) { return datascript.pull(db(), pattern, id); }
export function listen(key, fn) { datascript.listen(conn, key, fn); }
export function unlisten(key) { datascript.unlisten(conn, key); }

// --- Seed ---
let _seeded = false;
export function seed() {
  // Guard: only seed once (survives HMR, not full page reload)
  if (_seeded) return;
  // Guard: check if data already exists in DB
  const existing = q('[:find ?e . :where [?e "party/chat-id" 100001]]');
  if (existing) { _seeded = true; return; }
  _seeded = true;
  transact([
    // =========================================================================
    // PARTIES (people)
    // =========================================================================
    { ':db/id': -1, 'db/entity-type': 'party', 'db/name': 'Арман Сулейменов',
      'party/type': 'internal', 'party/phone': '+77017001234', 'party/chat-id': 100001,
      'party/branch': 'iqs', 'party/office': 'almaty', 'party/title-rus': 'Управляющий партнёр' },

    { ':db/id': -2, 'db/entity-type': 'party', 'db/name': 'Мадина Касымова',
      'party/type': 'internal', 'party/phone': '+77017005678', 'party/chat-id': 100002,
      'party/branch': 'iqs', 'party/office': 'almaty', 'party/title-rus': 'Менеджер проектов' },

    { ':db/id': -3, 'db/entity-type': 'party', 'db/name': 'Бекзат Нуржанов',
      'party/type': 'internal', 'party/phone': '+77017009012', 'party/chat-id': 100003,
      'party/branch': 'iqse', 'party/office': 'astana', 'party/title-rus': 'Старший консультант' },

    { ':db/id': -4, 'db/entity-type': 'party', 'db/name': 'Алия Тулегенова',
      'party/type': 'internal', 'party/phone': '+77017003456', 'party/chat-id': 100004,
      'party/branch': 'iqs', 'party/office': 'almaty', 'party/title-rus': 'Аудитор' },

    { ':db/id': -5, 'db/entity-type': 'party', 'db/name': 'Даурен Ахметов',
      'party/type': 'internal', 'party/phone': '+77017007890', 'party/chat-id': 100005,
      'party/branch': 'iqse', 'party/office': 'atyrau', 'party/title-rus': 'Налоговый консультант' },

    // =========================================================================
    // SERVICES
    // =========================================================================
    { ':db/id': -50, 'db/entity-type': 'service', 'db/name': 'Аудит', 'service/category': 'assurance', 'service/order': 1 },
    { ':db/id': -51, 'db/entity-type': 'service', 'db/name': 'Налоги', 'service/category': 'tax', 'service/order': 2 },
    { ':db/id': -52, 'db/entity-type': 'service', 'db/name': 'Консалтинг', 'service/category': 'advisory', 'service/order': 3 },
    { ':db/id': -53, 'db/entity-type': 'service', 'db/name': 'Оценка', 'service/category': 'valuation', 'service/order': 4 },
    { ':db/id': -54, 'db/entity-type': 'service', 'db/name': 'Due Diligence', 'service/category': 'advisory', 'service/order': 5 },

    // =========================================================================
    // STRATEGIC INITIATIVES
    // =========================================================================
    { ':db/id': -10, 'db/entity-type': 'strategic-initiative', 'db/name': 'Цифровая трансформация',
      'strategic-initiative/description': 'Внедрение цифровых инструментов управления проектами, автоматизация рутинных процессов, переход на электронный документооборот.' },

    { ':db/id': -11, 'db/entity-type': 'strategic-initiative', 'db/name': 'Развитие HR-практики',
      'strategic-initiative/description': 'Создание HR-консалтинговой практики: организационный дизайн, оценка персонала, talent management.' },

    { ':db/id': -12, 'db/entity-type': 'strategic-initiative', 'db/name': 'Расширение в регионы',
      'strategic-initiative/description': 'Открытие офисов в Шымкенте и Актау, привлечение локальных команд, развитие клиентской базы в регионах.' },

    { ':db/id': -13, 'db/entity-type': 'strategic-initiative', 'db/name': 'ESG и устойчивое развитие',
      'strategic-initiative/description': 'Развитие ESG-практики: карбоновый аудит, нефинансовая отчётность, GRI стандарты.' },

    // =========================================================================
    // INITIATIVE CRITERIA
    // =========================================================================
    { ':db/id': -20, 'db/entity-type': 'initiative-criterion', 'db/name': 'Revenue Impact',
      'initiative-criterion/name-rus': 'Влияние на выручку', 'initiative-criterion/weight': 3,
      'initiative-criterion/order': 1, 'initiative-criterion/priority-group': 'Financial',
      'initiative-criterion/score-0': 'Нет влияния на выручку',
      'initiative-criterion/score-1': 'Потенциал до 5% роста',
      'initiative-criterion/score-2': 'Потенциал 5-15% роста',
      'initiative-criterion/score-3': 'Потенциал >15% роста выручки' },

    { ':db/id': -21, 'db/entity-type': 'initiative-criterion', 'db/name': 'Strategic Alignment',
      'initiative-criterion/name-rus': 'Стратегическое соответствие', 'initiative-criterion/weight': 3,
      'initiative-criterion/order': 2, 'initiative-criterion/priority-group': 'Strategic',
      'initiative-criterion/score-0': 'Не соответствует стратегии',
      'initiative-criterion/score-1': 'Косвенная связь со стратегией',
      'initiative-criterion/score-2': 'Соответствует одному направлению',
      'initiative-criterion/score-3': 'Ключевой элемент стратегии' },

    { ':db/id': -22, 'db/entity-type': 'initiative-criterion', 'db/name': 'Resource Availability',
      'initiative-criterion/name-rus': 'Доступность ресурсов', 'initiative-criterion/weight': 2,
      'initiative-criterion/order': 3, 'initiative-criterion/priority-group': 'Operational',
      'initiative-criterion/score-0': 'Нет доступных ресурсов',
      'initiative-criterion/score-1': 'Нужен найм / обучение',
      'initiative-criterion/score-2': 'Частично есть команда',
      'initiative-criterion/score-3': 'Команда полностью готова' },

    { ':db/id': -23, 'db/entity-type': 'initiative-criterion', 'db/name': 'Client Demand',
      'initiative-criterion/name-rus': 'Клиентский спрос', 'initiative-criterion/weight': 2,
      'initiative-criterion/order': 4, 'initiative-criterion/priority-group': 'Market',
      'initiative-criterion/score-0': 'Нет подтверждённого спроса',
      'initiative-criterion/score-1': 'Единичные запросы',
      'initiative-criterion/score-2': 'Устойчивый поток запросов',
      'initiative-criterion/score-3': 'Высокий спрос, очередь клиентов' },

    { ':db/id': -24, 'db/entity-type': 'initiative-criterion', 'db/name': 'Implementation Risk',
      'initiative-criterion/name-rus': 'Сложность реализации', 'initiative-criterion/weight': 1,
      'initiative-criterion/order': 5, 'initiative-criterion/priority-group': 'Risk',
      'initiative-criterion/score-0': 'Критически сложно',
      'initiative-criterion/score-1': 'Высокая сложность',
      'initiative-criterion/score-2': 'Умеренная сложность',
      'initiative-criterion/score-3': 'Простая реализация' },

    // =========================================================================
    // INITIATIVE SCORES (pre-scored: Digital Transformation)
    // =========================================================================
    { 'initiative-score/initiative': -10, 'initiative-score/criterion': -20, 'initiative-score/value': 2 },
    { 'initiative-score/initiative': -10, 'initiative-score/criterion': -21, 'initiative-score/value': 3 },
    { 'initiative-score/initiative': -10, 'initiative-score/criterion': -22, 'initiative-score/value': 2 },
    { 'initiative-score/initiative': -10, 'initiative-score/criterion': -23, 'initiative-score/value': 3 },
    { 'initiative-score/initiative': -10, 'initiative-score/criterion': -24, 'initiative-score/value': 2 },
    // HR Practice: partially scored
    { 'initiative-score/initiative': -11, 'initiative-score/criterion': -20, 'initiative-score/value': 1 },
    { 'initiative-score/initiative': -11, 'initiative-score/criterion': -21, 'initiative-score/value': 2 },

    // =========================================================================
    // ENGAGEMENTS — PROJECTS (is-project? = true)
    // =========================================================================
    { ':db/id': -100, 'db/entity-type': 'engagement', 'db/name': 'Аудит АО КазМунайГаз',
      'engagement/phase': 'execution', 'engagement/is-project?': true,
      'engagement/engagement-code': 'ENG-2026-001',
      'engagement/contact-entity': 'АО КазМунайГаз', 'engagement/contact-name': 'Серик Алиев',
      'engagement/contact-phone': '+77012345001', 'engagement/estimation-kzt': 45000000,
      'engagement/status-flag': 'green', 'engagement/start-date': '2026-01-15',
      'engagement/due-date': '2026-06-30', 'engagement/initiative': -10,
      'engagement/services': [-50],
      'engagement/scope': 'Обязательный аудит финансовой отчётности по МСФО за 2025 год',
      'engagement/risks': 'Задержка предоставления документов клиентом, кадровая нехватка Q2',
      'engagement/communications': 'Еженедельный статус-колл (ПН 10:00), monthly steering committee' },

    { ':db/id': -101, 'db/entity-type': 'engagement', 'db/name': 'Внедрение SAP Кашаган',
      'engagement/phase': 'planning', 'engagement/is-project?': true,
      'engagement/engagement-code': 'ENG-2026-002',
      'engagement/contact-entity': 'NCOC', 'engagement/contact-name': 'Рустем Жумагулов',
      'engagement/contact-phone': '+77012345002', 'engagement/estimation-kzt': 120000000,
      'engagement/status-flag': 'yellow', 'engagement/start-date': '2026-03-01',
      'engagement/initiative': -10,
      'engagement/services': [-52],
      'engagement/scope': 'Консалтинг по внедрению модулей SAP S/4HANA: FI, CO, MM',
      'engagement/risks': 'Зависимость от вендора, интеграция с legacy-системами' },

    { ':db/id': -102, 'db/entity-type': 'engagement', 'db/name': 'Due Diligence ТОО Алма',
      'engagement/phase': 'requirements', 'engagement/is-project?': true,
      'engagement/engagement-code': 'ENG-2026-003',
      'engagement/contact-entity': 'ТОО Алма Групп', 'engagement/contact-name': 'Айгуль Серикова',
      'engagement/contact-phone': '+77012345003', 'engagement/estimation-kzt': 18000000,
      'engagement/status-flag': 'green',
      'engagement/services': [-54, -50],
      'engagement/scope': 'Финансовый и юридический due diligence для M&A сделки' },

    // =========================================================================
    // ENGAGEMENTS — LEADS (is-project? = false/nil)
    // =========================================================================
    { ':db/id': -110, 'db/entity-type': 'engagement', 'db/name': 'Консультация ТОО Ардагер',
      'engagement/phase': 'lead', 'engagement/source-type': 'website-form',
      'engagement/contact-name': 'Канат Сейтов', 'engagement/contact-phone': '+77015551234',
      'engagement/contact-entity': 'ТОО Ардагер', 'engagement/contact-city': 'Шымкент',
      'engagement/inquiry-message': 'Интересует аудит за 2025 год, прошу связаться.',
      'engagement/submitted-at': '2026-02-10T09:30:00' },

    { ':db/id': -111, 'db/entity-type': 'engagement', 'db/name': 'Налоговое сопровождение',
      'engagement/phase': 'knocking', 'engagement/source-type': 'referral',
      'engagement/contact-name': 'Марат Усенов', 'engagement/contact-phone': '+77015555678',
      'engagement/contact-entity': 'ИП Усенов', 'engagement/estimation-kzt': 5000000,
      'engagement/status-flag': 'green',
      'engagement/services': [-51] },

    { ':db/id': -112, 'db/entity-type': 'engagement', 'db/name': 'ESG отчётность Казатомпром',
      'engagement/phase': 'opportunity', 'engagement/source-type': 'cold-call',
      'engagement/contact-name': 'Динара Мусина', 'engagement/contact-phone': '+77015559012',
      'engagement/contact-entity': 'АО Казатомпром', 'engagement/estimation-kzt': 35000000,
      'engagement/probability': 0.6, 'engagement/status-flag': 'yellow',
      'engagement/initiative': -13,
      'engagement/services': [-52] },

    // =========================================================================
    // ASSIGNMENTS (team RACI)
    // =========================================================================
    // KMG Audit team
    { 'assignment/party': -1, 'assignment/engagement': -100, 'assignment/raci': 'accountable' },
    { 'assignment/party': -2, 'assignment/engagement': -100, 'assignment/raci': 'responsible' },
    { 'assignment/party': -4, 'assignment/engagement': -100, 'assignment/raci': 'consulted' },
    // SAP team
    { 'assignment/party': -1, 'assignment/engagement': -101, 'assignment/raci': 'accountable' },
    { 'assignment/party': -3, 'assignment/engagement': -101, 'assignment/raci': 'responsible' },
    // DD team
    { 'assignment/party': -2, 'assignment/engagement': -102, 'assignment/raci': 'responsible' },
    { 'assignment/party': -4, 'assignment/engagement': -102, 'assignment/raci': 'consulted' },
    // Leads
    { 'assignment/party': -5, 'assignment/engagement': -111, 'assignment/raci': 'responsible' },
    { 'assignment/party': -1, 'assignment/engagement': -112, 'assignment/raci': 'responsible' },

    // =========================================================================
    // WBS / MILESTONES
    // =========================================================================
    // KMG Audit
    { ':db/id': -200, 'db/name': 'Планирование аудита', 'wbs/engagement': -100, 'wbs/order': 1, 'wbs/completed?': true, 'wbs/due-date': '2026-02-01' },
    { ':db/id': -201, 'db/name': 'Промежуточный аудит', 'wbs/engagement': -100, 'wbs/order': 2, 'wbs/completed?': true, 'wbs/due-date': '2026-03-15' },
    { ':db/id': -202, 'db/name': 'Основной аудит', 'wbs/engagement': -100, 'wbs/order': 3, 'wbs/completed?': false, 'wbs/due-date': '2026-05-01' },
    { ':db/id': -203, 'db/name': 'Выпуск заключения', 'wbs/engagement': -100, 'wbs/order': 4, 'wbs/completed?': false, 'wbs/due-date': '2026-06-15' },
    // SAP
    { ':db/id': -210, 'db/name': 'Анализ требований', 'wbs/engagement': -101, 'wbs/order': 1, 'wbs/completed?': false, 'wbs/due-date': '2026-04-01' },
    { ':db/id': -211, 'db/name': 'Проектирование', 'wbs/engagement': -101, 'wbs/order': 2, 'wbs/completed?': false, 'wbs/due-date': '2026-06-01' },
    { ':db/id': -212, 'db/name': 'Миграция данных', 'wbs/engagement': -101, 'wbs/order': 3, 'wbs/completed?': false, 'wbs/due-date': '2026-09-01' },
    // DD
    { ':db/id': -220, 'db/name': 'Сбор документов', 'wbs/engagement': -102, 'wbs/order': 1, 'wbs/completed?': false, 'wbs/due-date': '2026-03-01' },
    { ':db/id': -221, 'db/name': 'Финансовый анализ', 'wbs/engagement': -102, 'wbs/order': 2, 'wbs/completed?': false, 'wbs/due-date': '2026-03-20' },

    // =========================================================================
    // TASKS
    // =========================================================================
    // In-progress (current user = Арман)
    { ':db/id': -300, 'db/entity-type': 'task', 'db/name': 'Ревью рабочих бумаг Q1',
      'task/status': 'in-progress', 'task/engagement': -100, 'task/assigned-to': -1, 'task/owner': -1,
      'task/started-at': '2026-02-13T09:00:00', 'task/progress': 0.3 },
    // Backlog
    { ':db/id': -301, 'db/entity-type': 'task', 'db/name': 'Подготовить письмо руководству',
      'task/status': 'backlog', 'task/engagement': -100, 'task/assigned-to': -1, 'task/owner': -2,
      'task/progress': 0 },
    { ':db/id': -302, 'db/entity-type': 'task', 'db/name': 'Согласовать план аудита',
      'task/status': 'backlog', 'task/engagement': -100, 'task/assigned-to': -1, 'task/owner': -2,
      'task/progress': 0.5 },
    { ':db/id': -303, 'db/entity-type': 'task', 'db/name': 'Звонок клиенту по SAP',
      'task/status': 'backlog', 'task/engagement': -101, 'task/assigned-to': -1, 'task/owner': -3 },
    { ':db/id': -304, 'db/entity-type': 'task', 'db/name': 'Запросить документы Алма',
      'task/status': 'backlog', 'task/engagement': -102, 'task/assigned-to': -2, 'task/owner': -2 },
    // Done
    { ':db/id': -305, 'db/entity-type': 'task', 'db/name': 'Вводная встреча КМГ',
      'task/status': 'done', 'task/engagement': -100, 'task/assigned-to': -1, 'task/owner': -1,
      'task/completed-at': '2026-01-20T17:00:00' },
    // Other people's tasks
    { ':db/id': -310, 'db/entity-type': 'task', 'db/name': 'Тестирование контролей',
      'task/status': 'in-progress', 'task/engagement': -100, 'task/assigned-to': -4, 'task/owner': -2,
      'task/started-at': '2026-02-12T10:00:00' },
    { ':db/id': -311, 'db/entity-type': 'task', 'db/name': 'Анализ налоговых рисков',
      'task/status': 'backlog', 'task/engagement': -111, 'task/assigned-to': -5, 'task/owner': -5 },

    // =========================================================================
    // CONTRACTS
    // =========================================================================
    { ':db/id': -400, 'db/entity-type': 'contract', 'db/name': 'Договор аудита КМГ',
      'contract/engagement': -100, 'contract/type': 'service', 'contract/status': 'signed',
      'contract/amount': 45000000, 'contract/currency': 'KZT',
      'contract/signed-date': '2026-01-10', 'contract/valid-until': '2026-12-31',
      'contract/payment-received': 15000000, 'contract/payment-schedule': '33/33/34 — ежеквартально' },

    { ':db/id': -401, 'db/entity-type': 'contract', 'db/name': 'Рамочный SAP',
      'contract/engagement': -101, 'contract/type': 'service', 'contract/status': 'in-review',
      'contract/amount': 120000000, 'contract/currency': 'KZT' },

    // =========================================================================
    // APPROVAL STEPS
    // =========================================================================
    { 'approval-step/contract': -400, 'approval-step/name': 'Юрист', 'approval-step/order': 1, 'approval-step/completed?': true, 'approval-step/completed-by': -2, 'approval-step/completed-at': '2026-01-08' },
    { 'approval-step/contract': -400, 'approval-step/name': 'Финансовый директор', 'approval-step/order': 2, 'approval-step/completed?': true, 'approval-step/completed-by': -1, 'approval-step/completed-at': '2026-01-09' },
    { 'approval-step/contract': -400, 'approval-step/name': 'Управляющий партнёр', 'approval-step/order': 3, 'approval-step/completed?': true, 'approval-step/completed-by': -1, 'approval-step/completed-at': '2026-01-10' },
    { 'approval-step/contract': -401, 'approval-step/name': 'Юрист', 'approval-step/order': 1, 'approval-step/completed?': false },
    { 'approval-step/contract': -401, 'approval-step/name': 'Риск-менеджер', 'approval-step/order': 2, 'approval-step/completed?': false },
    { 'approval-step/contract': -401, 'approval-step/name': 'Управляющий партнёр', 'approval-step/order': 3, 'approval-step/completed?': false },

    // =========================================================================
    // UNASSIGNED LEAD (for intake demo)
    // =========================================================================
    { ':db/id': -113, 'db/entity-type': 'engagement', 'db/name': 'Аудит ТОО Caspian Energy',
      'engagement/phase': 'lead', 'engagement/source-type': 'website-form',
      'engagement/contact-name': 'Ержан Байменов', 'engagement/contact-phone': '+77019998877',
      'engagement/contact-entity': 'ТОО Caspian Energy', 'engagement/contact-city': 'Атырау',
      'engagement/inquiry-message': 'Нужен обязательный аудит за 2025 год, срочно.',
      'engagement/submitted-at': '2026-02-12T14:20:00' },

    // =========================================================================
    // LEAD CRITERIA — Go-no-go (6 criteria)
    // =========================================================================
    { ':db/id': -500, 'db/entity-type': 'lead-criterion', 'db/name': 'Интерес ЛПР',
      'lead-criterion/label': 'Есть ли заинтересованность ЛПР?',
      'lead-criterion/order': 23, 'lead-criterion/phase': 'go-no-go', 'lead-criterion/category': 'decision' },
    { ':db/id': -501, 'db/entity-type': 'lead-criterion', 'db/name': 'Бюджет',
      'lead-criterion/label': 'Выделен ли бюджет?',
      'lead-criterion/order': 24, 'lead-criterion/phase': 'go-no-go', 'lead-criterion/category': 'financial' },
    { ':db/id': -502, 'db/entity-type': 'lead-criterion', 'db/name': 'Сроки',
      'lead-criterion/label': 'Определены ли сроки проекта?',
      'lead-criterion/order': 25, 'lead-criterion/phase': 'go-no-go', 'lead-criterion/category': 'timeline' },
    { ':db/id': -503, 'db/entity-type': 'lead-criterion', 'db/name': 'Ресурсы',
      'lead-criterion/label': 'Есть ли у нас ресурсы?',
      'lead-criterion/order': 26, 'lead-criterion/phase': 'go-no-go', 'lead-criterion/category': 'capacity' },
    { ':db/id': -504, 'db/entity-type': 'lead-criterion', 'db/name': 'Конфликт интересов',
      'lead-criterion/label': 'Нет конфликта интересов?',
      'lead-criterion/order': 27, 'lead-criterion/phase': 'go-no-go', 'lead-criterion/category': 'compliance' },
    { ':db/id': -505, 'db/entity-type': 'lead-criterion', 'db/name': 'Соответствие стратегии',
      'lead-criterion/label': 'Соответствует стратегии компании?',
      'lead-criterion/order': 28, 'lead-criterion/phase': 'go-no-go', 'lead-criterion/category': 'strategic' },

    // =========================================================================
    // LEAD CRITERIA — Qualification (6 criteria)
    // =========================================================================
    { ':db/id': -510, 'db/entity-type': 'lead-criterion', 'db/name': 'Масштаб проекта',
      'lead-criterion/label': 'Масштаб и сложность проекта?',
      'lead-criterion/order': 1, 'lead-criterion/phase': 'qualification', 'lead-criterion/category': 'scope' },
    { ':db/id': -511, 'db/entity-type': 'lead-criterion', 'db/name': 'Отрасль клиента',
      'lead-criterion/label': 'Знакомая ли отрасль?',
      'lead-criterion/order': 2, 'lead-criterion/phase': 'qualification', 'lead-criterion/category': 'expertise' },
    { ':db/id': -512, 'db/entity-type': 'lead-criterion', 'db/name': 'Репутация клиента',
      'lead-criterion/label': 'Репутация клиента на рынке?',
      'lead-criterion/order': 3, 'lead-criterion/phase': 'qualification', 'lead-criterion/category': 'client' },
    { ':db/id': -513, 'db/entity-type': 'lead-criterion', 'db/name': 'Потенциал повторных продаж',
      'lead-criterion/label': 'Вероятность повторных проектов?',
      'lead-criterion/order': 4, 'lead-criterion/phase': 'qualification', 'lead-criterion/category': 'growth' },
    { ':db/id': -514, 'db/entity-type': 'lead-criterion', 'db/name': 'Маржинальность',
      'lead-criterion/label': 'Ожидаемая маржинальность?',
      'lead-criterion/order': 5, 'lead-criterion/phase': 'qualification', 'lead-criterion/category': 'financial' },
    { ':db/id': -515, 'db/entity-type': 'lead-criterion', 'db/name': 'Команда клиента',
      'lead-criterion/label': 'Готовность команды клиента?',
      'lead-criterion/order': 6, 'lead-criterion/phase': 'qualification', 'lead-criterion/category': 'readiness' },

    // =========================================================================
    // CRITERION ANSWERS — Go-no-go (shared across go-no-go criteria)
    // =========================================================================
    { ':db/id': -600, 'criterion-answer/criterion': -500, 'criterion-answer/text': 'Нет', 'criterion-answer/score': 0, 'criterion-answer/order': 1 },
    { ':db/id': -601, 'criterion-answer/criterion': -500, 'criterion-answer/text': 'Скорее нет', 'criterion-answer/score': 1, 'criterion-answer/order': 2 },
    { ':db/id': -602, 'criterion-answer/criterion': -500, 'criterion-answer/text': 'Скорее да', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -603, 'criterion-answer/criterion': -500, 'criterion-answer/text': 'Да', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    // Answers for criterion -501 (shared pattern)
    { ':db/id': -604, 'criterion-answer/criterion': -501, 'criterion-answer/text': 'Нет', 'criterion-answer/score': 0, 'criterion-answer/order': 1 },
    { ':db/id': -605, 'criterion-answer/criterion': -501, 'criterion-answer/text': 'Скорее нет', 'criterion-answer/score': 1, 'criterion-answer/order': 2 },
    { ':db/id': -606, 'criterion-answer/criterion': -501, 'criterion-answer/text': 'Скорее да', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -607, 'criterion-answer/criterion': -501, 'criterion-answer/text': 'Да', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    { ':db/id': -608, 'criterion-answer/criterion': -502, 'criterion-answer/text': 'Нет', 'criterion-answer/score': 0, 'criterion-answer/order': 1 },
    { ':db/id': -609, 'criterion-answer/criterion': -502, 'criterion-answer/text': 'Скорее нет', 'criterion-answer/score': 1, 'criterion-answer/order': 2 },
    { ':db/id': -610, 'criterion-answer/criterion': -502, 'criterion-answer/text': 'Скорее да', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -611, 'criterion-answer/criterion': -502, 'criterion-answer/text': 'Да', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    { ':db/id': -612, 'criterion-answer/criterion': -503, 'criterion-answer/text': 'Нет', 'criterion-answer/score': 0, 'criterion-answer/order': 1 },
    { ':db/id': -613, 'criterion-answer/criterion': -503, 'criterion-answer/text': 'Скорее нет', 'criterion-answer/score': 1, 'criterion-answer/order': 2 },
    { ':db/id': -614, 'criterion-answer/criterion': -503, 'criterion-answer/text': 'Скорее да', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -615, 'criterion-answer/criterion': -503, 'criterion-answer/text': 'Да', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    { ':db/id': -616, 'criterion-answer/criterion': -504, 'criterion-answer/text': 'Нет', 'criterion-answer/score': 0, 'criterion-answer/order': 1 },
    { ':db/id': -617, 'criterion-answer/criterion': -504, 'criterion-answer/text': 'Скорее нет', 'criterion-answer/score': 1, 'criterion-answer/order': 2 },
    { ':db/id': -618, 'criterion-answer/criterion': -504, 'criterion-answer/text': 'Скорее да', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -619, 'criterion-answer/criterion': -504, 'criterion-answer/text': 'Да', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    { ':db/id': -620, 'criterion-answer/criterion': -505, 'criterion-answer/text': 'Нет', 'criterion-answer/score': 0, 'criterion-answer/order': 1 },
    { ':db/id': -621, 'criterion-answer/criterion': -505, 'criterion-answer/text': 'Скорее нет', 'criterion-answer/score': 1, 'criterion-answer/order': 2 },
    { ':db/id': -622, 'criterion-answer/criterion': -505, 'criterion-answer/text': 'Скорее да', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -623, 'criterion-answer/criterion': -505, 'criterion-answer/text': 'Да', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    // =========================================================================
    // CRITERION ANSWERS — Qualification (4-level scale per criterion)
    // =========================================================================
    { ':db/id': -630, 'criterion-answer/criterion': -510, 'criterion-answer/text': 'Мелкий', 'criterion-answer/score': 1, 'criterion-answer/order': 1 },
    { ':db/id': -631, 'criterion-answer/criterion': -510, 'criterion-answer/text': 'Средний', 'criterion-answer/score': 2, 'criterion-answer/order': 2 },
    { ':db/id': -632, 'criterion-answer/criterion': -510, 'criterion-answer/text': 'Крупный', 'criterion-answer/score': 3, 'criterion-answer/order': 3 },
    { ':db/id': -633, 'criterion-answer/criterion': -510, 'criterion-answer/text': 'Стратегический', 'criterion-answer/score': 5, 'criterion-answer/order': 4 },

    { ':db/id': -634, 'criterion-answer/criterion': -511, 'criterion-answer/text': 'Новая отрасль', 'criterion-answer/score': 1, 'criterion-answer/order': 1 },
    { ':db/id': -635, 'criterion-answer/criterion': -511, 'criterion-answer/text': 'Есть опыт', 'criterion-answer/score': 3, 'criterion-answer/order': 2 },
    { ':db/id': -636, 'criterion-answer/criterion': -511, 'criterion-answer/text': 'Сильная экспертиза', 'criterion-answer/score': 5, 'criterion-answer/order': 3 },

    { ':db/id': -637, 'criterion-answer/criterion': -512, 'criterion-answer/text': 'Неизвестен', 'criterion-answer/score': 1, 'criterion-answer/order': 1 },
    { ':db/id': -638, 'criterion-answer/criterion': -512, 'criterion-answer/text': 'Средняя', 'criterion-answer/score': 3, 'criterion-answer/order': 2 },
    { ':db/id': -639, 'criterion-answer/criterion': -512, 'criterion-answer/text': 'Отличная', 'criterion-answer/score': 5, 'criterion-answer/order': 3 },

    { ':db/id': -640, 'criterion-answer/criterion': -513, 'criterion-answer/text': 'Разовый проект', 'criterion-answer/score': 1, 'criterion-answer/order': 1 },
    { ':db/id': -641, 'criterion-answer/criterion': -513, 'criterion-answer/text': 'Возможны повторные', 'criterion-answer/score': 3, 'criterion-answer/order': 2 },
    { ':db/id': -642, 'criterion-answer/criterion': -513, 'criterion-answer/text': 'Постоянный клиент', 'criterion-answer/score': 5, 'criterion-answer/order': 3 },

    { ':db/id': -643, 'criterion-answer/criterion': -514, 'criterion-answer/text': 'Низкая (<15%)', 'criterion-answer/score': 1, 'criterion-answer/order': 1 },
    { ':db/id': -644, 'criterion-answer/criterion': -514, 'criterion-answer/text': 'Средняя (15-30%)', 'criterion-answer/score': 3, 'criterion-answer/order': 2 },
    { ':db/id': -645, 'criterion-answer/criterion': -514, 'criterion-answer/text': 'Высокая (>30%)', 'criterion-answer/score': 5, 'criterion-answer/order': 3 },

    { ':db/id': -646, 'criterion-answer/criterion': -515, 'criterion-answer/text': 'Не готова', 'criterion-answer/score': 1, 'criterion-answer/order': 1 },
    { ':db/id': -647, 'criterion-answer/criterion': -515, 'criterion-answer/text': 'Частично готова', 'criterion-answer/score': 3, 'criterion-answer/order': 2 },
    { ':db/id': -648, 'criterion-answer/criterion': -515, 'criterion-answer/text': 'Полностью готова', 'criterion-answer/score': 5, 'criterion-answer/order': 3 },

    // =========================================================================
    // PRE-EXISTING ENGAGEMENT SCORES (lead -111 has some go-no-go scores)
    // =========================================================================
    { 'engagement-score/engagement': -111, 'engagement-score/criterion': -500, 'engagement-score/answer': -603, 'engagement-score/value': 5 },
    { 'engagement-score/engagement': -111, 'engagement-score/criterion': -501, 'engagement-score/answer': -606, 'engagement-score/value': 3 },
    { 'engagement-score/engagement': -111, 'engagement-score/criterion': -502, 'engagement-score/answer': -610, 'engagement-score/value': 3 },

    // =========================================================================
    // TYPICAL TASKS (for party -1, Арман)
    // =========================================================================
    { ':db/id': -700, 'db/entity-type': 'typical-task', 'db/name': 'Утренний статус-колл',
      'typical-task/party': -1, 'typical-task/name': 'Утренний статус-колл', 'typical-task/slot': 1, 'typical-task/engagement': -100 },
    { ':db/id': -701, 'db/entity-type': 'typical-task', 'db/name': 'Проверка почты и документов',
      'typical-task/party': -1, 'typical-task/name': 'Проверка почты и документов', 'typical-task/slot': 2 },
    { ':db/id': -702, 'db/entity-type': 'typical-task', 'db/name': 'Ревью рабочих бумаг',
      'typical-task/party': -1, 'typical-task/name': 'Ревью рабочих бумаг', 'typical-task/slot': 3, 'typical-task/engagement': -100 },

    // =========================================================================
    // TAX PERIODS (2026 Q1 + Q2, mixed statuses)
    // =========================================================================
    { ':db/id': -800, 'db/entity-type': 'tax-period', 'db/name': 'НДС Q1 2026',
      'tax-period/type': 'НДС', 'tax-period/year': 2026, 'tax-period/quarter': 1,
      'tax-period/deadline': '2026-05-15', 'tax-period/status': 'upcoming' },
    { ':db/id': -801, 'db/entity-type': 'tax-period', 'db/name': 'КПН Q1 2026',
      'tax-period/type': 'КПН', 'tax-period/year': 2026, 'tax-period/quarter': 1,
      'tax-period/deadline': '2026-04-15', 'tax-period/status': 'upcoming' },
    { ':db/id': -802, 'db/entity-type': 'tax-period', 'db/name': 'ИПН Q1 2026',
      'tax-period/type': 'ИПН', 'tax-period/year': 2026, 'tax-period/quarter': 1,
      'tax-period/deadline': '2026-03-25', 'tax-period/status': 'submitted',
      'tax-period/submitted-at': '2026-03-20' },
    { ':db/id': -803, 'db/entity-type': 'tax-period', 'db/name': 'Соц.налог Q1 2026',
      'tax-period/type': 'Соц.налог', 'tax-period/year': 2026, 'tax-period/quarter': 1,
      'tax-period/deadline': '2026-03-25', 'tax-period/status': 'submitted',
      'tax-period/submitted-at': '2026-03-22' },
    { ':db/id': -804, 'db/entity-type': 'tax-period', 'db/name': 'НДС Q2 2026',
      'tax-period/type': 'НДС', 'tax-period/year': 2026, 'tax-period/quarter': 2,
      'tax-period/deadline': '2026-08-15', 'tax-period/status': 'upcoming' },
    { ':db/id': -805, 'db/entity-type': 'tax-period', 'db/name': 'КПН Q2 2026',
      'tax-period/type': 'КПН', 'tax-period/year': 2026, 'tax-period/quarter': 2,
      'tax-period/deadline': '2026-07-15', 'tax-period/status': 'upcoming' },
    { ':db/id': -806, 'db/entity-type': 'tax-period', 'db/name': 'Пенсионные Q1 2026',
      'tax-period/type': 'Пенсионные', 'tax-period/year': 2026, 'tax-period/quarter': 1,
      'tax-period/deadline': '2026-03-25', 'tax-period/status': 'submitted',
      'tax-period/submitted-at': '2026-03-21' },
    { ':db/id': -807, 'db/entity-type': 'tax-period', 'db/name': 'ОСМС Q1 2026',
      'tax-period/type': 'ОСМС', 'tax-period/year': 2026, 'tax-period/quarter': 1,
      'tax-period/deadline': '2026-03-25', 'tax-period/status': 'upcoming' },
  ]);
}

// Current user = Арман (chat-id 100001)
export const CURRENT_USER_CHAT_ID = 100001;

export function currentUser(chatId = 100001) {
  return q(`[:find ?e . :where [?e "party/chat-id" ${chatId}]]`);
}
