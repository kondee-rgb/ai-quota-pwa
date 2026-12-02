const STORAGE_KEY = 'ai_quota_pwa_config_v1';
const DATA_CACHE_KEY = 'ai_quota_pwa_last_data_v1';

let config = loadConfig();
let lastData = loadCachedData();
let activeTab = 'quota';
let activePeriod = 'all';

const modal = document.getElementById('settings-modal');
const inpGist = document.getElementById('inp-gist');
const inpToken = document.getElementById('inp-token');
const inpNtfy = document.getElementById('inp-ntfy');
const btnRefresh = document.getElementById('btn-refresh');

function loadConfig() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveConfig(c) {
  config = c;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
}

function loadCachedData() {
  try {
    return JSON.parse(localStorage.getItem(DATA_CACHE_KEY) || 'null');
  } catch {
    return null;
  }
}

// Parse URL #hash for 1-tap iPhone setup (never sent to server).
// IMPORTANT for iOS: keep #hash in Safari so "Add to Home Screen" bookmarks it;
// only strip #hash once launched as a standalone Home Screen app!
(function parseHashSetup() {
  if (!location.hash || location.hash.length < 2) return;
  const params = new URLSearchParams(location.hash.slice(1));
  const gistId = params.get('gist');
  const token = params.get('token');
  const ntfy = params.get('ntfy');
  if (gistId && token) {
    saveConfig({ gistId, token, ntfy: ntfy || config.ntfy || '' });
    if (window.navigator.standalone === true) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }
})();

function formatTokens(n) {
  if (typeof n !== 'number' || Number.isNaN(n)) return '--';
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
}

function formatUsd(n) {
  return `$${Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCountdown(iso, remainingPct = -1) {
  if (!iso) return 'Resets --';
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) {
    return remainingPct >= 99 ? 'Ready · Starts on next use' : 'Reset due · Syncs on next use';
  }
  const mins = Math.floor(diffMs / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  return d > 0 ? `Resets in ${d}d ${h}h` : `Resets in ${h}h ${m}m`;
}

function applyRemainingBar(barEl, pctEl, remPct) {
  const val = Math.max(0, Math.min(100, Math.round(Number(remPct) || 0)));
  barEl.style.width = `${val}%`;
  let color = '#34d399';
  if (val <= 15) color = '#f87171';
  else if (val <= 40) color = '#fbbf24';
  barEl.style.background = color;
  pctEl.style.color = val <= 40 ? color : '#f4f4f5';
  pctEl.textContent = `${val}% left`;
}

function render(data) {
  if (!data) return;
  lastData = data;

  // Sync / PC status
  const syncAgeSec = data.timestamp ? (Date.now() - new Date(data.timestamp).getTime()) / 1000 : 9999;
  const dot = document.getElementById('status-dot');
  const pill = document.getElementById('sync-pill');
  const tStr = data.timestamp
    ? new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '--';
  if (syncAgeSec < 90) {
    dot.classList.remove('offline');
    pill.textContent = `Live · ${tStr}`;
  } else {
    dot.classList.add('offline');
    pill.textContent = `PC Offline · ${tStr}`;
  }

  // 1. Claude
  let rem5 = 100;
  let rem7 = 100;
  if (data.claude?.ok) {
    const h5 = (data.claude.limits || []).find((l) => l.kind === 'five_hour');
    const d7 = (data.claude.limits || []).find((l) => l.kind === 'seven_day');
    rem5 = Math.max(0, Math.min(100, Math.round(100 - Number(h5?.percentUsed || 0))));
    rem7 = Math.max(0, Math.min(100, Math.round(100 - Number(d7?.percentUsed || 0))));
    applyRemainingBar(document.getElementById('claude-5h-bar'), document.getElementById('claude-5h-pct'), rem5);
    applyRemainingBar(document.getElementById('claude-7d-bar'), document.getElementById('claude-7d-pct'), rem7);
    document.getElementById('claude-5h-reset').textContent = h5 ? formatCountdown(h5.resetsAt, rem5) : 'Ready · Starts on next use';
    document.getElementById('claude-7d-reset').textContent = d7 ? formatCountdown(d7.resetsAt, rem7) : 'No active window';
    if (data.claude.at) {
      const ct = new Date(data.claude.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      document.getElementById('claude-synced').textContent = `Synced ${ct}`;
    }
  }
  const c24 = data.claude?.byPeriod?.['24h']?.totals;
  if (c24) {
    document.getElementById('claude-24h-quick').textContent = `24h: ${formatTokens(c24.processedTokens)} · ${formatUsd(c24.costUsd)}`;
  }

  // 2. Antigravity
  const aq = data.antigravity?.quota;
  if (aq && aq.fiveHour !== undefined && aq.fiveHour !== null) {
    applyRemainingBar(document.getElementById('agy-5h-bar'), document.getElementById('agy-5h-pct'), aq.fiveHour);
  }
  const a5hReset = aq?.fiveHourResetsAt
    ? formatCountdown(aq.fiveHourResetsAt)
    : aq?.fiveHourReset
      ? `Resets in ${aq.fiveHourReset}`
      : '';
  const agy5hResetEl = document.getElementById('agy-5h-reset');
  if (agy5hResetEl) {
    agy5hResetEl.textContent = a5hReset;
    agy5hResetEl.style.display = a5hReset ? 'block' : 'none';
  }
  if (aq && aq.weekly !== undefined && aq.weekly !== null) {
    applyRemainingBar(document.getElementById('agy-wk-bar'), document.getElementById('agy-wk-pct'), aq.weekly);
  }
  if (aq?.at) {
    const atStr = new Date(aq.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    document.getElementById('agy-synced').textContent = `${aq.live ? 'Live' : 'Synced'} ${atStr}`;
  }
  const aWkReset = aq?.weeklyResetsAt
    ? formatCountdown(aq.weeklyResetsAt)
    : aq?.weeklyReset
      ? `Resets in ${aq.weeklyReset}`
      : '';
  const a24 = data.antigravity?.byPeriod?.['24h']?.totals;
  if (a24) {
    document.getElementById('agy-sub-meta').textContent = aWkReset
      ? aWkReset
      : `${a24.sessions} sess · Cache ${Math.round((a24.cacheHitRate || 0) * 100)}%`;
    document.getElementById('agy-24h-quick').textContent = `24h: ${formatTokens(a24.processedTokens)} · ${formatUsd(a24.costUsd)}`;
  }

  // 3. Cost Tab
  const periodLabels = { '24h': '24 Hours', '7d': '7 Days', '30d': '30 Days', '90d': '90 Days', all: 'All Time' };
  document.getElementById('combined-label').textContent = `Combined Total (${periodLabels[activePeriod] || 'All Time'})`;

  const cSel = data.claude?.byPeriod?.[activePeriod]?.totals;
  const aSel = data.antigravity?.byPeriod?.[activePeriod]?.totals;
  const cUsd = Number(cSel?.costUsd || 0);
  const aUsd = Number(aSel?.costUsd || 0);
  const totUsd = cUsd + aUsd;
  const totSav = Number(cSel?.cacheSavingsUsd || 0) + Number(aSel?.cacheSavingsUsd || 0);
  const totTok = Number(cSel?.processedTokens || 0) + Number(aSel?.processedTokens || 0);
  const totSess = Number(cSel?.sessions || 0) + Number(aSel?.sessions || 0);

  document.getElementById('cost-total-usd').textContent = formatUsd(totUsd);
  document.getElementById('cost-savings').textContent = `Cache Saved ${formatUsd(totSav)}`;
  document.getElementById('cost-sub').textContent = `${formatTokens(totTok)} tokens · ${totSess} sessions`;

  const denom = totUsd > 0.001 ? totUsd : 1;
  const cShare = Math.round((cUsd / denom) * 100);
  const aShare = Math.round((aUsd / denom) * 100);

  document.getElementById('app-claude-usd').textContent = `${formatUsd(cUsd)} (${cShare}%)`;
  document.getElementById('app-claude-bar').style.width = `${Math.min(100, (cUsd / denom) * 100)}%`;
  document.getElementById('app-claude-meta').textContent = `${formatTokens(cSel?.processedTokens || 0)} tok · ${cSel?.sessions || 0} sess · Left 5h ${rem5}% / 7d ${rem7}%`;

  document.getElementById('app-agy-usd').textContent = `${formatUsd(aUsd)} (${aShare}%)`;
  document.getElementById('app-agy-bar').style.width = `${Math.min(100, (aUsd / denom) * 100)}%`;
  document.getElementById('app-agy-meta').textContent = `${formatTokens(aSel?.processedTokens || 0)} tok · ${aSel?.sessions || 0} sess · Cache ${Math.round((aSel?.cacheHitRate || 0) * 100)}%`;

  const listEl = document.getElementById('cost-model-list');
  listEl.innerHTML = '';
  const models = data.combinedByPeriod?.[activePeriod]?.models || [];
  const maxCost = Math.max(...models.map((m) => m.costUsd || 0), 0.01);

  models.slice(0, 6).forEach((m) => {
    const isClaude = /claude/i.test(m.label || '');
    const isOpenAI = /gpt|o1|o3|o4/i.test(m.label || '');
    const logoHtml = isClaude
      ? `<svg class="logo-svg-sm claude-color" viewBox="0 0 24 24" fill="currentColor"><path d="M12,1.2 L12.9,8.7 L17.3,2.7 L14.4,9.6 L21.1,6.4 L15.4,11.1 L22.8,12 L15.4,12.9 L21.1,17.6 L14.4,14.4 L17.3,21.3 L12.9,15.3 L12,22.8 L11.1,15.3 L6.7,21.3 L9.6,14.4 L2.9,17.6 L8.6,12.9 L1.2,12 L8.6,11.1 L2.9,6.4 L9.6,9.6 L6.7,2.7 L11.1,8.7 Z"/></svg>`
      : isOpenAI
        ? `<svg class="logo-svg-sm" viewBox="0 0 24 24" fill="#10a37f"><path d="M12,2 L20.6,7 L20.6,17 L12,22 L3.4,17 L3.4,7 Z M12,7.2 L16.2,9.6 L16.2,14.4 L12,16.8 L7.8,14.4 L7.8,9.6 Z"/></svg>`
        : `<img class="logo-img-sm" src="assets/gemini-logo.png" alt="Gemini" />`;

    const pct = Math.max(4, Math.round(((m.costUsd || 0) / maxCost) * 100));
    const row = document.createElement('div');
    row.className = 'model-row';
    row.innerHTML = `
      <div class="model-row-top">
        <div class="model-brand">${logoHtml}<span class="model-name">${m.label}</span></div>
        <span class="bold">${formatUsd(m.costUsd)}</span>
      </div>
      <div class="bar-track sm"><div class="bar-fill ${isClaude ? 'claude-bg' : 'agy-bg'}" style="width:${pct}%"></div></div>
    `;
    listEl.appendChild(row);
  });
}

async function fetchStatus() {
  if (!config.gistId || !config.token) return;
  btnRefresh.classList.add('spinning');
  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(config.gistId)}`, {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${config.token}`,
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const gist = await res.json();
    const raw = gist.files?.['ai-quota-status.json']?.content;
    if (raw) {
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (parsed && parsed.claude) {
        localStorage.setItem(DATA_CACHE_KEY, JSON.stringify(parsed));
        render(parsed);
      } else {
        document.getElementById('sync-pill').textContent = 'Waiting PC Sync...';
      }
    } else {
      document.getElementById('sync-pill').textContent = 'No Gist Data';
    }
  } catch (err) {
    document.getElementById('sync-pill').textContent = err?.message ? `Err: ${err.message}` : 'Sync Error';
  } finally {
    btnRefresh.classList.remove('spinning');
  }
}

// UI Events
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.getElementById('panel-quota').classList.toggle('active', activeTab === 'quota');
    document.getElementById('panel-cost').classList.toggle('active', activeTab === 'cost');
  });
});

document.querySelectorAll('.period-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activePeriod = btn.dataset.period;
    document.querySelectorAll('.period-btn').forEach((b) => b.classList.toggle('active', b === btn));
    if (lastData) render(lastData);
  });
});

btnRefresh.addEventListener('click', fetchStatus);
document.getElementById('btn-settings').addEventListener('click', () => {
  inpGist.value = config.gistId || '';
  inpToken.value = config.token || '';
  inpNtfy.value = config.ntfy || '';
  modal.classList.remove('hidden');
});
document.getElementById('btn-close-modal').addEventListener('click', () => modal.classList.add('hidden'));
document.getElementById('btn-save-settings').addEventListener('click', () => {
  saveConfig({
    gistId: inpGist.value.trim(),
    token: inpToken.value.trim(),
    ntfy: inpNtfy.value.trim(),
  });
  modal.classList.add('hidden');
  fetchStatus();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (lastData) render(lastData);
if (!config.gistId || !config.token) {
  modal.classList.remove('hidden');
} else {
  fetchStatus();
}

setInterval(fetchStatus, 5000);
setInterval(() => {
  if (lastData) render(lastData);
}, 10000);
