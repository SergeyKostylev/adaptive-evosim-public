/**
 * Картка прогону: назва, стан, бейджі виживання, дата, покоління, рекорд F.
 *
 * Одна на два місця — список в «Аналітиці» і випадаючий список прогонів над
 * полотном «Симуляції»: прогін має читатися однаково, де б його не вибирали.
 * Обробник кліку додає той, хто картку показує.
 */

export const RUN_STATE_LABELS = {
  RUNNING: 'виконується', PAUSED: 'пауза', STOPPED: 'зупинено', COMPLETED: 'завершено',
};

/** Бейдж частки виживання; колір — за критерієм DoD п.2 етапу 4 (спіймано ≤ 20 %). */
const SURVIVAL_GOOD = 0.8;
const SURVIVAL_MID = 0.5;

export function fmtDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('uk-UA', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function survivalBadge(value, label, title) {
  const b = document.createElement('span');
  if (value == null) {
    b.className = 'surv none';
    b.textContent = label === 'тест' ? '' : 'без хижака';
    b.title = 'у прогоні немає хижака або частки спійманих не записувались (етап 3)';
    return label === 'тест' ? null : b;
  }
  const level = value >= SURVIVAL_GOOD ? 'good' : value >= SURVIVAL_MID ? 'mid' : 'bad';
  b.className = `surv ${level}`;
  b.textContent = `${label} ${Math.round(value * 100)} %`;
  b.title = title;
  return b;
}

/** `<button class="run-item">` для прогону `r` (запис із `GET /api/experiments`). */
export function runCard(r, { selected = false } = {}) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `run-item${selected ? ' selected' : ''}${r.hidden ? ' is-hidden' : ''}`;
  item.title = r.run_id;
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = r.name;
  const state = document.createElement('span');
  state.className = `state ${r.state}`;
  state.textContent = RUN_STATE_LABELS[r.state] ?? r.state;
  const meta = document.createElement('span');
  meta.className = 'meta';
  const best = r.best_fitness == null ? '—' : r.best_fitness.toFixed(3);
  meta.textContent = `${fmtDate(r.created_at)} · пок. ${r.generations_done}/${r.generations_total}`
    + ` · F ${best}${r.archived ? ' · в архіві' : ''}${r.hidden ? ' · приховано' : ''}`;
  const badges = document.createElement('span');
  badges.className = 'badges';
  badges.append(survivalBadge(r.survival_top10, 'виживання',
    'топ-10 за F: частка епізодів без спіймання, середнє останніх 20 поколінь '
    + '(зелений ≥ 80 % — критерій етапу 4; жовтий 50–80 %; червоний < 50 %)'));
  const test = survivalBadge(r.champion_survival, 'тест',
    'чемпіон на 40 тестових епізодах (однакові для всіх кандидатів): частка, яку він пережив');
  if (test) badges.append(test);
  item.append(name, state, badges, meta);
  return item;
}
