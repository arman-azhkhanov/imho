<script>
  import { onMount, onDestroy } from 'svelte';
  import * as db from '../lib/db.js';

  let tree = $state('');
  let lastTxEntity = $state(null);

  function refId(ref) {
    return typeof ref === 'object' ? ref[':db/id'] : ref;
  }

  function countTasksByStatus(engIds) {
    const result = {};
    if (!engIds.length) return result;
    // Include ?t in :find so each task row is unique (DataScript returns sets)
    const allTasks = db.q('[:find ?t ?e ?s :where [?t "db/entity-type" "task"] [?t "task/engagement" ?e] [?t "task/status" ?s]]');
    const idSet = new Set(engIds);
    (allTasks || []).forEach(([_tid, eid, status]) => {
      if (idSet.has(eid)) {
        result[status] = (result[status] || 0) + 1;
      }
    });
    return result;
  }

  const STATUS_ORDER = ['backlog', 'in-progress', 'done'];

  function statusLines(counts) {
    return STATUS_ORDER.map((k, i) => {
      const last = i === STATUS_ORDER.length - 1;
      return `${last ? '└' : '├'}─ ${k}: ${counts[k] || 0}`;
    });
  }

  function buildTree() {
    // Current user
    const userId = db.q('[:find ?e . :where [?e "party/chat-id" 100001]]');
    const userName = userId ? (db.pull('["db/name"]', userId)?.['db/name'] || '?') : '?';

    // Leads (non-project engagements in pipeline)
    const leadIds = db.q('[:find [?e ...] :where [?e "db/entity-type" "engagement"] [?e "engagement/phase" ?p] (not [?e "engagement/is-project?" true])]') || [];
    const leadTasks = countTasksByStatus(leadIds);
    const leadTaskTotal = Object.values(leadTasks).reduce((a, b) => a + b, 0);

    // Projects
    const projIds = db.q('[:find [?e ...] :where [?e "engagement/is-project?" true]]') || [];
    const projTasks = countTasksByStatus(projIds);
    const projTaskTotal = Object.values(projTasks).reduce((a, b) => a + b, 0);

    // Build ASCII
    let s = '';
    s += `Свод\n`;
    s += ` ├─ 👤 ${userName}\n`;
    s += ` │\n`;
    s += ` └─ 📨 pipeline\n`;
    s += `    ├─ 📥 leads: ${leadIds.length}\n`;
    if (leadTaskTotal > 0) {
      s += `    │  └─ ✅ tasks: ${leadTaskTotal}\n`;
      statusLines(leadTasks).forEach(l => { s += `    │          ${l}\n`; });
    }
    s += `    │\n`;
    s += `    └─ 📁 projects: ${projIds.length}\n`;
    if (projTaskTotal > 0) {
      s += `       └─ ✅ tasks: ${projTaskTotal}\n`;
      statusLines(projTasks).forEach(l => { s += `               ${l}\n`; });
    }

    tree = s.trimEnd();
  }

  function onTx(report) {
    // Highlight last changed entity
    const datoms = report?.['tx-data'];
    if (datoms?.length) {
      const eid = datoms[0]?.e;
      if (eid) {
        const e = db.pull('["db/name", "db/entity-type"]', eid);
        lastTxEntity = {
          id: eid,
          name: e?.['db/name'] || null,
          type: e?.['db/entity-type'] || null,
        };
      }
    }
    buildTree();
  }

  onMount(() => {
    buildTree();
    db.listen('tree', onTx);
  });

  onDestroy(() => {
    db.unlisten('tree');
  });
</script>

<div class="db-tree">
  <div class="db-tree-header">db state</div>
  <pre class="db-tree-content">{tree}</pre>
  {#if lastTxEntity}
    <div class="db-tree-tx">
      <span class="tx-dot"></span>
      tx → {lastTxEntity.type || 'e'}{lastTxEntity.name ? `: ${lastTxEntity.name}` : ` #${lastTxEntity.id}`}
    </div>
  {/if}
</div>

<style>
  .db-tree {
    width: 260px;
    flex-shrink: 0;
    font-family: 'JetBrains Mono', 'SF Mono', 'Menlo', monospace;
  }

  .db-tree-header {
    color: #4a5568;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    margin-bottom: 8px;
  }

  .db-tree-content {
    color: #5a6a7a;
    font-size: 11.5px;
    line-height: 1.55;
    margin: 0;
    white-space: pre;
    overflow: hidden;
  }

  .db-tree-tx {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid #1a2332;
    color: #3d8b6e;
    font-size: 10.5px;
    line-height: 1.4;
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tx-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #3d8b6e;
    flex-shrink: 0;
    animation: pulse 1.5s ease-in-out;
  }

  @keyframes pulse {
    0% { opacity: 1; box-shadow: 0 0 6px #3d8b6e; }
    100% { opacity: 0.6; box-shadow: none; }
  }
</style>
