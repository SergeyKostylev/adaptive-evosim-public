/**
 * «Аналітика» → режим «Порівняння»: кілька прогонів на одному графіку.
 *
 * Логіка та сама, що в `app/export/compare.py`: кожен прогін згладжується
 * ковзним середнім «назад» (10 поколінь), прогони з однаковим підписом — одна
 * постановка з різними зернами: по групі малюється середнє (лінія) і розкид
 * min–max (смуга), криві обрізаються до найкоротшої. Лише читання
 * `/api/experiments` і `/api/metrics/generations`; вибір і підписи живуть у
 * localStorage цього браузера (зручність, не дані дослідження).
 */

import { listExperiments, getGenerations, ApiError } from '../api.js';
import { baseOptions, line, movingMean, hexAlpha, SERIES, SMOOTH, redrawAnalytics } from './charts.js';

const $ = (s) => document.querySelector(s);

const METRICS = {
  caught_top10: { title: 'Частка спійманих серед 10 найкращих', y: 'Спіймано, % епізодів', scale: 100 },
  caught_all: { title: 'Частка спійманих серед усієї популяції', y: 'Спіймано, % епізодів', scale: 100 },
  best_fitness: { title: 'Найкращий фітнес у поколінні', y: 'Найкращий фітнес F', scale: 1 },
};
/**
 * Перші 5 — ті самі слоти, що в PDF/PNG (`SERIES`); шостий слот `SERIES` (темно-зелений)
 * надто схожий на третій (бірюзовий), тому він останній, а 6-ю і 7-ю йдуть фіолетова й салатова.
 */
const PALETTE = [...SERIES.slice(0, 5), '#8f6bd8', '#9bc53d', '#22b8c9', '#b5b5b5', '#a86a3d', '#e8a3c9', SERIES[5]];
const MODE_KEY = 'evosim.analytics.mode';
const PICK_KEY = 'evosim.analytics.compare';

let runs = [];
/** Вибрані прогони в порядку вибору: [{ run_id, label }]. */
let picks = [];
let metric = 'caught_top10';
let mode = 'runs';
const cache = new Map();      // run_id → rows
let chart = null;

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* лише зручність */ }
}
const persist = () => save(PICK_KEY, { picks, metric });

/** Метрики «спіймано» мають сенс лише там, де був хижак (`survival_top10` = null — без хижака). */
const needsPredator = () => METRICS[metric].scale === 100;
const listed = () => (needsPredator() ? runs.filter((r) => r.survival_top10 != null) : runs);
const listedIds = () => new Set(listed().map((r) => r.run_id));

/** «2 зерна», «5 зерен», «21 зерно». */
function seedsWord(n) {
  const d = n % 10, h = n % 100;
  if (d === 1 && h !== 11) return 'зерно';
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return 'зерна';
  return 'зерен';
}

/** Підпис за замовчуванням: ім'я прогону без суфікса зерна (`-s1`, `-s2`). */
const defaultLabel = (r) => r.name.replace(/-s\d+$/, '');

// --- Режим ----------------------------------------------------------------------
function setMode(m) {
  mode = m;
  save(MODE_KEY, m);
  $('#tab-analytics').classList.toggle('mode-compare', m === 'compare');
  for (const b of document.querySelectorAll('#an-mode button')) b.classList.toggle('active', b.dataset.mode === m);
  if (m === 'compare') { refresh(); } else { redrawAnalytics(); }
}

// --- Список прогонів ------------------------------------------------------------
async function refresh() {
  try {
    runs = (await listExperiments()).runs.filter((r) => r.generations_done > 0);
  } catch (e) {
    note(e instanceof ApiError ? e.message : String(e), 'err');
    return;
  }
  picks = picks.filter((p) => runs.some((r) => r.run_id === p.run_id));
  renderList();
  await draw();
}

function renderList() {
  const box = $('#cmp-runs');
  box.innerHTML = '';
  const list = listed();
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'small muted';
    p.textContent = runs.length ? 'прогонів із хижаком ще немає' : 'прогонів із метриками ще немає';
    box.append(p);
    return;
  }
  for (const r of list) {
    const pick = picks.find((p) => p.run_id === r.run_id);
    const item = document.createElement('label');
    item.className = `cmp-item${pick ? ' on' : ''}`;
    item.title = r.run_id;
    const box1 = document.createElement('input');
    box1.type = 'checkbox';
    box1.checked = !!pick;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = r.name;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = `пок. ${r.generations_done}${r.survival_top10 == null ? ' · без хижака' : ''}`;
    item.append(box1, name, meta);
    if (pick) {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = pick.label;
      input.placeholder = 'підпис на графіку';
      input.title = 'однаковий підпис = одна постановка з різними зернами: середнє + смуга min–max';
      input.addEventListener('click', (e) => e.preventDefault());   // не перемикати галочку
      input.addEventListener('change', () => {
        pick.label = input.value.trim() || defaultLabel(r);
        persist();
        draw();
      });
      item.append(input);
    }
    box1.addEventListener('change', () => {
      if (box1.checked) picks.push({ run_id: r.run_id, label: defaultLabel(r) });
      else picks = picks.filter((p) => p.run_id !== r.run_id);
      persist();
      renderList();
      draw();
    });
    box.append(item);
  }
}

// --- Дані й графік --------------------------------------------------------------
async function rowsOf(runId) {
  if (!cache.has(runId)) cache.set(runId, (await getGenerations(runId)).rows);
  return cache.get(runId);
}

/** Групи в порядку першої появи підпису: [{ label, runIds, gen[], mean[], lo[], hi[] }]. */
async function groups() {
  const order = [];
  const byLabel = new Map();
  const ids = listedIds();
  for (const p of picks.filter((q) => ids.has(q.run_id))) {
    if (!byLabel.has(p.label)) { byLabel.set(p.label, []); order.push(p.label); }
    byLabel.get(p.label).push(p.run_id);
  }
  const { scale } = METRICS[metric];
  const out = [];
  const skipped = [];
  for (const label of order) {
    const curves = [];
    for (const runId of byLabel.get(label)) {
      const rows = await rowsOf(runId);
      if (!rows.length || rows[0][metric] == null) { skipped.push(runId); continue; }
      const raw = rows.map((r) => ({ x: r.generation, y: r[metric] == null ? null : r[metric] * scale }));
      curves.push(movingMean(raw, SMOOTH));
    }
    if (!curves.length) continue;
    const n = Math.min(...curves.map((c) => c.length));
    const at = (i, f) => {
      const v = curves.map((c) => c[i].y).filter((y) => y != null);
      return v.length ? f(v) : null;
    };
    const idx = [...Array(n).keys()];
    out.push({
      label, runs: curves.length,
      mean: idx.map((i) => ({ x: curves[0][i].x, y: at(i, (v) => v.reduce((a, b) => a + b, 0) / v.length) })),
      lo: idx.map((i) => ({ x: curves[0][i].x, y: at(i, (v) => Math.min(...v)) })),
      hi: idx.map((i) => ({ x: curves[0][i].x, y: at(i, (v) => Math.max(...v)) })),
    });
  }
  return { out, skipped };
}

function note(text, cls = 'muted') {
  const el = $('#cmp-note');
  el.textContent = text;
  el.className = `small ${cls}`;
}

async function draw() {
  if (mode !== 'compare' || !$('#tab-analytics').classList.contains('active')) return;
  const m = METRICS[metric];
  $('#cmp-title').textContent = m.title;
  if (!window.Chart) { note('Chart.js не завантажився (немає доступу до cdnjs).', 'warn'); return; }
  let res;
  try {
    res = await groups();
  } catch (e) {
    note(e instanceof ApiError ? e.message : String(e), 'err');
    return;
  }
  const datasets = [];
  res.out.forEach((g, i) => {
    const color = PALETTE[i % PALETTE.length];
    const dash = i >= PALETTE.length ? { borderDash: [6, 4] } : {};
    if (g.runs > 1) {
      datasets.push(line('', g.hi, 'transparent', { helper: true, fill: '+1',
        backgroundColor: hexAlpha(color, 0.18), borderWidth: 0, pointHoverRadius: 0 }));
      datasets.push(line('', g.lo, 'transparent', { helper: true, borderWidth: 0, pointHoverRadius: 0 }));
    }
    // Смуга min–max і середнє пояснюються в підписі рисунка; у легенді — лише кількість зерен
    const label = g.runs > 1 ? `${g.label} (${g.runs} ${seedsWord(g.runs)})` : g.label;
    datasets.push(line(label, g.mean, color, { borderWidth: 2.5, ...dash }));
  });
  const options = baseOptions(m.y, m.scale === 100 ? { min: 0, max: 100 } : {});
  options.plugins.legend.position = 'bottom';
  options.plugins.legend.labels.font = { size: 13 };
  options.plugins.legend.labels.boxWidth = 22;
  chart?.destroy();
  chart = new window.Chart($('#cmp-chart'), { type: 'line', data: { datasets }, options });

  // Під графіком — лише порожній стан і справжні проблеми, без постійних приміток
  const parts = [];
  if (!res.out.length) parts.push('позначте прогони ліворуч');
  if (res.skipped.length) parts.push(`без цієї метрики: ${res.skipped.join(', ')}`);
  note(parts.join(' · '), res.skipped.length ? 'warn' : 'muted');
}

// --- Ініціалізація --------------------------------------------------------------
export function initCompare() {
  const saved = load(PICK_KEY, null);
  if (saved && Array.isArray(saved.picks)) picks = saved.picks.filter((p) => p && p.run_id && p.label);
  if (saved && saved.metric in METRICS) metric = saved.metric;
  $('#cmp-metric').value = metric;
  $('#cmp-metric').addEventListener('change', (e) => { metric = e.target.value; persist(); renderList(); draw(); });
  $('#cmp-clear').addEventListener('click', () => { picks = []; persist(); renderList(); draw(); });
  $('#cmp-all').addEventListener('click', () => {
    for (const r of listed()) {
      if (!picks.some((p) => p.run_id === r.run_id)) picks.push({ run_id: r.run_id, label: defaultLabel(r) });
    }
    persist(); renderList(); draw();
  });
  $('#cmp-refresh').addEventListener('click', () => { cache.clear(); refresh(); });
  for (const b of document.querySelectorAll('#an-mode button')) b.addEventListener('click', () => setMode(b.dataset.mode));
  window.addEventListener('tabchange', (e) => {
    if (e.detail === 'analytics' && mode === 'compare') { cache.clear(); refresh(); }
  });
  setMode(load(MODE_KEY, 'runs') === 'compare' ? 'compare' : 'runs');
}
