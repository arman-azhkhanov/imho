# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interactive browser-based demo of "Imho Bot" — a consulting firm CRM/project management system that mimics Telegram's UI. All data lives client-side using DataScript (immutable in-browser database). No backend or API calls. Language throughout the UI is Russian.

## Commands

- `npm run dev` — Start Vite dev server
- `npm run build` — Production build to `dist/`
- `npm run preview` — Preview production build

No test runner or linter is configured.

## Tech Stack

- **Svelte 5** with runes (`$state`, `$derived`) — not Svelte 4 stores
- **Vite 6** with `base: './'` for portable builds
- **Tailwind CSS 4** via `@tailwindcss/vite` plugin
- **DataScript** — Clojure-inspired immutable database in JS, queried with Datalog syntax

## Architecture

### Data Layer (`src/lib/`)

- **`schema.js`** — DataScript schema defining entity types: party, engagement, task, assignment, contract, service, strategic initiative, WBS, milestone, lead criteria, tax period
- **`db.js`** — Creates DataScript connection, seeds demo data (parties, services, projects, leads, tasks, contracts). Has HMR guard to prevent re-seeding on hot reload. Exports `conn`, `q()` (query helper), `transact()`, `entity()`

### Chat Engine (`src/lib/engine.svelte.js`)

The largest file (~35k lines). Routes user interactions through namespaced callback prefixes:
- `menu:`, `tasks:`, `action:`, `task:`, `proj:`, `eng:`, `si:`, `ct:`, etc.
- Maintains per-user context via `Map<chatId, EngineCtx>` with messages, session state, and `waitingFor` (for text input flows)
- Renders Telegram-style text responses with inline keyboard buttons
- Can spawn new chat windows when tasks are assigned to other users

### UI Components (`src/components/`)

- **PhoneFrame** — iPhone-styled container with notch
- **ChatWindow** — Scrollable message list
- **Message** — Chat bubble with inline button handling
- **InputBar** — Text input + quick-nav shortcut buttons
- **DbTree** — Real-time DataScript state visualizer
- **GhostPhone** — Placeholder for a second spawned user phone

### Root (`src/App.svelte`)

Calls `seed()` then `engine.init(100001)` (main user: Арман Сулейменов, Managing Partner). Renders main phone + optional second phone + DbTree side panel.

## Key Patterns

- **DataScript queries** use Datalog: `q('[:find ?e . :where [?e "party/chat-id" 100001]]')`
- **Multi-user simulation**: assigning tasks spawns a second phone with a different user's chat context
- **Engagement lifecycle**: single entity with `engagement/is-project?` flag distinguishing leads from projects; phases flow from lead → knocking → opportunity → requirements → planning → execution
- **Theme**: CSS variables in `app.css` define Telegram dark theme colors (`--color-tg-blue`, `--color-tg-dark`, `--color-tg-bg`)
