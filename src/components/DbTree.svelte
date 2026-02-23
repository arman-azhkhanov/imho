<script>
  import { onMount, onDestroy } from 'svelte';
  import * as db from '../lib/db.js';
  import * as engine from '../lib/engine.svelte.js';

  let { resetKey = 0 } = $props();

  let tree = $state('');
  let lastTxEntity = $state(null);
  let lastTxTime = $state(null);
  let agoText = $state('');
  let isFresh = $state(false);
  let isFlashing = $state(false);
  let agoInterval = null;

  function countTasksByStatus(engIds) {
    const result = {};
    if (!engIds.length) return result;
    const allTasks = db.q('[:find ?t ?e ?s :where [?t "db/entity-type" "task"] [?t "task/engagement" ?e] [?t "task/status" ?s]]');
    const idSet = new Set(engIds);
    (allTasks || []).forEach(([_tid, eid, status]) => {
      if (idSet.has(eid)) {
        result[status] = (result[status] || 0) + 1;
      }
    });
    return result;
  }

  function sumCounts(c) {
    return Object.values(c).reduce((a, b) => a + b, 0);
  }

  const STATUS_ORDER = ['backlog', 'in-progress', 'done'];

  function getUserData(chatId) {
    const viaAssign = db.q(`[:find [?e ...] :where [?a "assignment/party" ?p] [?p "party/chat-id" ${chatId}] [?a "assignment/engagement" ?e]]`) || [];
    const viaTask = db.q(`[:find [?e ...] :where [?t "db/entity-type" "task"] [?t "task/assigned-to" ?p] [?p "party/chat-id" ${chatId}] [?t "task/engagement" ?e]]`) || [];
    const allEngIds = [...new Set([...viaAssign, ...viaTask])];

    const leadIds = [];
    const lostIds = [];
    const projIds = [];

    for (const eid of allEngIds) {
      const e = db.pull('["engagement/is-project?", "engagement/phase"]', eid);
      if (e?.['engagement/is-project?']) {
        projIds.push(eid);
      } else if (e?.['engagement/phase'] === 'lost') {
        lostIds.push(eid);
      } else {
        leadIds.push(eid);
      }
    }

    const leadTasks = countTasksByStatus(leadIds);
    const projTasks = countTasksByStatus(projIds);
    const leadTaskTotal = sumCounts(leadTasks);
    const projTaskTotal = sumCounts(projTasks);

    const total = leadIds.length + lostIds.length + projIds.length;
    const convRate = total > 0 ? Math.round(projIds.length / total * 100) : 0;

    let strategicCount = 0;
    for (const eid of projIds) {
      const e = db.pull('["engagement/initiative"]', eid);
      if (e?.['engagement/initiative']) strategicCount++;
    }

    // Standalone tasks (assigned to user, no engagement link)
    const standaloneTasks = db.q(`[:find ?t ?s :where [?t "db/entity-type" "task"] [?t "task/assigned-to" ?p] [?p "party/chat-id" ${chatId}] [?t "task/status" ?s] (not [?t "task/engagement" _])]`) || [];
    const soloTasks = {};
    for (const [, status] of standaloneTasks) {
      soloTasks[status] = (soloTasks[status] || 0) + 1;
    }
    const soloTaskTotal = sumCounts(soloTasks);

    return {
      leads: leadIds.length,
      projects: projIds.length,
      convRate,
      strategicCount,
      leadTasks,
      projTasks,
      leadTaskTotal,
      projTaskTotal,
      soloTasks,
      soloTaskTotal,
      hasData: leadIds.length > 0 || projIds.length > 0 || soloTaskTotal > 0,
    };
  }

  function buildTree() {
    const spawned = engine.getSpawnedUsers();

    const mainName = db.q('[:find ?n . :where [?e "party/chat-id" 100001] [?e "db/name" ?n]]') || '?';
    const mainData = getUserData(100001);

    const colleagues = spawned
      .map(chatId => ({
        chatId,
        name: db.q(`[:find ?n . :where [?e "party/chat-id" ${chatId}] [?e "db/name" ?n]]`) || '?',
        data: getUserData(chatId),
      }))
      .filter(c => c.data.hasData);

    const users = [
      { name: mainName, data: mainData },
      ...colleagues,
    ];

    let s = 'Свод\n';

    for (let i = 0; i < users.length; i++) {
      const { name, data } = users[i];
      const isLast = i === users.length - 1;
      const ub = isLast ? '└' : '├';
      const uc = isLast ? ' ' : '│';

      s += ' │\n';
      s += ` 👤 ${name}\n`;

      const hasLeads = data.leads > 0;
      const hasProjs = data.projects > 0;
      const hasPipeline = hasLeads || hasProjs;
      const hasSolo = data.soloTaskTotal > 0;

      if (!hasPipeline && !hasSolo) continue;

      if (hasPipeline) {
        const pb = hasSolo ? '├' : '└';
        const pc = hasSolo ? '│' : ' ';
        s += ` ${pb}─ 📨 pipeline\n`;

        if (hasLeads) {
          const lb = hasProjs ? '├' : '└';
          const lc = hasProjs ? '│' : ' ';

          let ll = ` ${pc}  ${lb}─ 📥 leads: ${data.leads}`;
          if (data.convRate > 0) ll += ` 🤝${data.convRate}%`;
          s += ll + '\n';

          if (data.leadTaskTotal > 0) {
            s += ` ${pc}  ${lc}  └─ ✅ tasks: ${data.leadTaskTotal}\n`;
            const nz = STATUS_ORDER.filter(k => (data.leadTasks[k] || 0) > 0);
            nz.forEach((k, j) => {
              const sl = j === nz.length - 1 ? '└' : '├';
              s += ` ${pc}  ${lc}     ${sl}─ ${k}: ${data.leadTasks[k]}\n`;
            });
          }

          if (hasProjs) s += ` ${pc}  │\n`;
        }

        if (hasProjs) {
          let pl = ` ${pc}  └─ 📁 projects: ${data.projects}`;
          if (data.strategicCount > 0) pl += ` 🎯${data.strategicCount}`;
          s += pl + '\n';

          if (data.projTaskTotal > 0) {
            s += ` ${pc}     └─ ✅ tasks: ${data.projTaskTotal}\n`;
            const nz = STATUS_ORDER.filter(k => (data.projTasks[k] || 0) > 0);
            nz.forEach((k, j) => {
              const sl = j === nz.length - 1 ? '└' : '├';
              s += ` ${pc}        ${sl}─ ${k}: ${data.projTasks[k]}\n`;
            });
          }
        }
      }

      if (hasSolo) {
        s += ` └─ ✅ tasks: ${data.soloTaskTotal}\n`;
        const nz = STATUS_ORDER.filter(k => (data.soloTasks[k] || 0) > 0);
        nz.forEach((k, j) => {
          const sl = j === nz.length - 1 ? '└' : '├';
          s += `    ${sl}─ ${k}: ${data.soloTasks[k]}\n`;
        });
      }
    }

    tree = s.trimEnd();
  }

  function updateAgo() {
    if (!lastTxTime) { agoText = ''; return; }
    const diff = Math.floor((Date.now() - lastTxTime) / 1000);
    if (diff < 5) agoText = 'just now';
    else if (diff < 60) agoText = `${diff}s ago`;
    else if (diff < 3600) agoText = `${Math.floor(diff / 60)}m ago`;
    else agoText = `${Math.floor(diff / 3600)}h ago`;
  }

  function onTx(report) {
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
    lastTxTime = Date.now();
    isFresh = true;
    isFlashing = true;
    updateAgo();
    setTimeout(() => { isFresh = false; }, 2000);
    setTimeout(() => { isFlashing = false; }, 600);
    buildTree();
  }

  // Rebuild when parent signals a DB reset (belt-and-suspenders alongside db.listen)
  $effect(() => {
    resetKey;
    buildTree();
  });

  onMount(() => {
    buildTree();
    db.listen('tree', onTx);
    agoInterval = setInterval(updateAgo, 5000);
  });

  onDestroy(() => {
    db.unlisten('tree');
    if (agoInterval) clearInterval(agoInterval);
  });
</script>

<div class="db-tree">
  <div class="db-tree-header">
    <span class="db-tree-header-label">ascii bi</span>
    <span class="db-tree-header-status" class:is-live={lastTxEntity}>
      <span class="status-dot" class:status-dot-idle={!lastTxEntity} class:status-dot-fresh={isFresh}></span>
      {lastTxEntity ? 'live' : 'idle'}
    </span>
  </div>
  <pre class="db-tree-content" class:tree-flash={isFlashing}>{tree}</pre>
  <div class="db-tree-footer">
    {#if lastTxEntity}
      <span class="tx-entity">tx → {lastTxEntity.type || 'e'}{lastTxEntity.name ? `: ${lastTxEntity.name}` : ` #${lastTxEntity.id}`}</span>
      {#if agoText}
        <span class="tx-ago">{agoText}</span>
      {/if}
    {:else}
      <span class="tx-entity tx-idle">listening for changes…</span>
    {/if}
  </div>
</div>

<style>
  .db-tree {
    width: 250px;
    flex-shrink: 0;
    font-family: 'JetBrains Mono', 'SF Mono', 'Menlo', monospace;
  }

  .db-tree-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .db-tree-header-label {
    color: var(--tree-header);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    transition: color 0.3s ease;
  }

  .db-tree-header-status {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--tree-header);
    opacity: 0.6;
    transition: color 0.3s ease, opacity 0.3s ease;
  }

  .db-tree-header-status.is-live {
    color: var(--tree-tx);
    opacity: 0.8;
  }

  .status-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--tree-tx);
    flex-shrink: 0;
    transition: background 0.3s ease, box-shadow 0.3s ease;
  }

  .status-dot-idle {
    background: var(--tree-header);
    animation: idle-breathe 3s ease-in-out infinite;
  }

  @keyframes idle-breathe {
    0%, 100% { opacity: 0.3; }
    50% { opacity: 0.7; }
  }

  .status-dot-fresh {
    animation: dot-burst 2s ease-out forwards;
  }

  @keyframes dot-burst {
    0% { box-shadow: 0 0 8px 3px var(--tree-tx); }
    100% { box-shadow: none; }
  }

  .db-tree-content {
    color: var(--tree-content);
    font-size: 11.5px;
    line-height: 1.55;
    margin: 0;
    white-space: pre;
    overflow: hidden;
    border-radius: 4px;
    transition: color 0.3s ease;
  }

  .tree-flash {
    animation: tree-highlight 0.7s ease-out;
  }

  @keyframes tree-highlight {
    0% { background: rgba(184, 150, 12, 0.07); box-shadow: inset 0 0 0 1px rgba(184, 150, 12, 0.12); }
    100% { background: transparent; box-shadow: inset 0 0 0 1px transparent; }
  }

  .db-tree-footer {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--tree-border);
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    transition: border-color 0.3s ease;
  }

  .tx-entity {
    color: var(--tree-tx);
    font-size: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    transition: color 0.3s ease;
  }

  .tx-idle {
    color: var(--tree-header);
    opacity: 0.5;
  }

  .tx-ago {
    margin-left: auto;
    flex-shrink: 0;
    color: var(--tree-header);
    opacity: 0.5;
    font-size: 9.5px;
    transition: color 0.3s ease;
  }
</style>
