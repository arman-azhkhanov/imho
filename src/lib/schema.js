// =============================================================================
// Clean DataScript Schema for Demo
// =============================================================================
//
// Rich Hickey Analysis — what was removed from the 30-PART Datomic schema:
//
// DEAD WEIGHT (migration artifacts, Datomic additive = can't delete):
//   staff/*          → absorbed into party/*
//   contact/*        → absorbed into party/*
//   pipeline/*       → absorbed into engagement/*
//   project/*        → engagement/is-project? flag
//   form/*           → engagement intake (source-type)
//   task/assigned-to → task/assigned-to-party (now just task/assigned-to)
//   task/owner       → task/owner-party (now just task/owner)
//   task/project     → task/engagement
//   wbs/project      → wbs/engagement
//   assignment/staff → assignment/party
//   assignment/project → assignment/engagement
//   engagement/contract-amount → contract/amount
//   engagement/payment-*      → contract/payment-*
//
// DESIGN PRINCIPLES (for demo schema):
//   1. ONE name for each concept (no old/new pairs)
//   2. Refs always point to the unified entity (party, engagement)
//   3. No compat layer needed — clean from the start
//   4. DataScript-compatible (no composite tuples, no bigdec)
//
// ENTITY MODEL:
//   Party (person)  ──→  Assignment (RACI)  ──→  Engagement (lead OR project)
//                                                       │
//                                                 ┌─────┴─────┐
//                                                 ↓           ↓
//                                              Task        WBS/Milestone
//                                                           ↓
//                                                      Contract → ApprovalStep
//
//   Initiative ──→ InitiativeCriterion ──→ InitiativeScore
// =============================================================================

const schema = {
  // --- Common ---
  'db/entity-type': {},
  'db/name':        {},
  'db/notes':       {},
  'db/created-at':  {},

  // --- Party (unified person: internal staff + external contact) ---
  'party/type':      {},           // "internal" | "external"
  'party/phone':     {},
  'party/email':     {},
  'party/chat-id':   { ':db/unique': ':db.unique/identity' },
  'party/branch':    {},           // "iqs" | "iqse"
  'party/office':    {},           // "almaty" | "astana"
  'party/title-rus': {},
  'party/title-eng': {},
  'party/terminated?': {},

  // --- Service Taxonomy ---
  'service/category': {},
  'service/order':    {},

  // --- Engagement (unified lead + project lifecycle) ---
  'engagement/phase':           { ':db/index': true },
  'engagement/engagement-code': { ':db/unique': ':db.unique/identity' },
  'engagement/is-project?':     {},
  'engagement/source-type':     {},           // "website-form" | "telegram" | "referral"
  'engagement/contact-name':    {},
  'engagement/contact-phone':   {},
  'engagement/contact-entity':  {},
  'engagement/contact-city':    {},
  'engagement/inquiry-message': {},
  'engagement/estimation-kzt':  {},
  'engagement/status-flag':     {},           // "green" | "yellow" | "red"
  'engagement/probability':     {},
  'engagement/fee':             {},
  'engagement/hours-budget':    {},
  'engagement/start-date':      {},
  'engagement/due-date':        {},
  'engagement/submitted-at':    {},
  'engagement/account':         { ':db/valueType': ':db.type/ref' },
  'engagement/services':        { ':db/valueType': ':db.type/ref', ':db/cardinality': ':db.cardinality/many' },
  'engagement/initiative':      { ':db/valueType': ':db.type/ref' },
  'engagement/scope':           {},
  'engagement/risks':           {},
  'engagement/communications':  {},

  // --- Task ---
  'task/status':       { ':db/index': true },  // "backlog" | "in-progress" | "blocked" | "done" | "archived"
  'task/progress':     {},                      // 0.0 - 1.0
  'task/engagement':   { ':db/valueType': ':db.type/ref' },
  'task/assigned-to':  { ':db/valueType': ':db.type/ref' },
  'task/owner':        { ':db/valueType': ':db.type/ref' },
  'task/started-at':   {},
  'task/completed-at': {},

  // --- Assignment (party ↔ engagement with RACI role) ---
  'assignment/party':        { ':db/valueType': ':db.type/ref' },
  'assignment/engagement':   { ':db/valueType': ':db.type/ref' },
  'assignment/raci':         {},  // "responsible" | "accountable" | "consulted" | "informed"
  'assignment/contribution': {},

  // --- WBS / Milestones ---
  'wbs/engagement':  { ':db/valueType': ':db.type/ref' },
  'wbs/order':       {},
  'wbs/completed?':  {},
  'wbs/due-date':    {},

  // --- Strategic Initiative ---
  'strategic-initiative/description': {},

  // --- Initiative Criterion ---
  'initiative-criterion/weight':          {},
  'initiative-criterion/order':           {},
  'initiative-criterion/priority-group':  {},
  'initiative-criterion/name-rus':        {},
  'initiative-criterion/score-0':         {},
  'initiative-criterion/score-1':         {},
  'initiative-criterion/score-2':         {},
  'initiative-criterion/score-3':         {},

  // --- Initiative Score ---
  'initiative-score/initiative': { ':db/valueType': ':db.type/ref' },
  'initiative-score/criterion':  { ':db/valueType': ':db.type/ref' },
  'initiative-score/value':      {},

  // --- Contract ---
  'contract/engagement':       { ':db/valueType': ':db.type/ref' },
  'contract/type':             {},  // "service" | "supply" | "subcontract"
  'contract/status':           {},  // "draft" | "in-review" | "approved" | "signed" | "cancelled"
  'contract/amount':           {},
  'contract/currency':         {},
  'contract/signed-date':      {},
  'contract/valid-until':      {},
  'contract/notes':            {},
  'contract/payment-received': {},
  'contract/payment-schedule': {},

  // --- Approval Step ---
  'approval-step/contract':     { ':db/valueType': ':db.type/ref' },
  'approval-step/name':         {},
  'approval-step/order':        {},
  'approval-step/completed?':   {},
  'approval-step/completed-by': { ':db/valueType': ':db.type/ref' },
  'approval-step/completed-at': {},
  'approval-step/notes':        {},

  // --- Lead Criterion ---
  'lead-criterion/label':    {},
  'lead-criterion/order':    {},
  'lead-criterion/phase':    {},  // "go-no-go" | "qualification"
  'lead-criterion/category': {},

  // --- Criterion Answer ---
  'criterion-answer/criterion':        { ':db/valueType': ':db.type/ref' },
  'criterion-answer/text':             {},
  'criterion-answer/score':            {},
  'criterion-answer/order':            {},
  'criterion-answer/comments-required': {},

  // --- Engagement Score ---
  'engagement-score/engagement': { ':db/valueType': ':db.type/ref' },
  'engagement-score/criterion':  { ':db/valueType': ':db.type/ref' },
  'engagement-score/answer':     { ':db/valueType': ':db.type/ref' },
  'engagement-score/value':      {},
  'engagement-score/notes':      {},

  // --- Typical Task ---
  'typical-task/party':      { ':db/valueType': ':db.type/ref' },
  'typical-task/name':       {},
  'typical-task/slot':       {},
  'typical-task/engagement': { ':db/valueType': ':db.type/ref' },

  // --- Tax Period ---
  'tax-period/type':         {},  // "НДС" | "КПН" | "ИПН" | ...
  'tax-period/year':         {},
  'tax-period/quarter':      {},
  'tax-period/deadline':     {},
  'tax-period/status':       {},  // "upcoming" | "submitted" | "overdue"
  'tax-period/submitted-at': {},
  'tax-period/notes':        {},

  // --- Party extras ---
  'party/language':          {},  // "ru" | "en" | "kz"

  // --- User Session (FSM state — single source of truth) ---
  'session/chat-id': { ':db/unique': ':db.unique/identity' },
  'session/state':   {},  // "idle" | "input" | "flow" | "scoring-init" | "scoring-lead"
  'session/ctx':     {},  // JSON string — state-specific context
};

export default schema;
