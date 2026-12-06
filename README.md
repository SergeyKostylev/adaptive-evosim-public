# Adaptive EvoSim

Еволюція плаваючих істот у 2D в'язкому середовищі: **генетичний алгоритм +
спрощена гідродинаміка**. Істоти вчаться плавати й тікати від хижака без
жодного заданого руху — лише відбором. Магістерське дослідження.

<p>
  <img alt="Python" src="https://img.shields.io/badge/Python-3.12+-3776AB">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-backend-009688">
  <img alt="Pymunk" src="https://img.shields.io/badge/Pymunk-physics-orange">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-Compose_v2-2496ED">
</p>

---

## Швидкий старт

**Потрібно:** Git і [Docker Desktop](https://www.docker.com/products/docker-desktop/)
(Compose v2). Python ставити не треба — усе працює в контейнерах.

**1. Запуск.**

```bash
git clone https://github.com/SergeyKostylev/adaptive-evosim-public.git
cd adaptive-evosim-public
docker compose up --build -d        # або просто: make
```

**2. Відкрийте** <http://localhost:8080>. Перша збірка триває кілька хвилин.

**3. Перевірте, що все живе:**

- вкладка **Аналітика** → виберіть будь-який архівний прогін → з'являться графіки;
- вкладка **Симуляція** → виберіть істоту, сцену й хижака → **Старт** — піде
  навчання, кнопка **Наживо** покаже, як плаває найкраща особина.

Зупинити: `docker compose down` · логи: `docker compose logs backend -f`

---

## Що де в інтерфейсі

| Вкладка | Для чого |
|---|---|
| **Конструктор** | Три сутності зі своїми бібліотеками: **Істота** (тіло й кінцівки), **Хижак** (розмір, швидкості, радіуси), **Сцена** (перешкоди, маршрути, точки появи). Усе тягнеться мишею; **Тест-заплив** — швидка перевірка істоти. |
| **Симуляція** | Збирає прогін зі збережених сутностей, параметри ГА і ваги фітнесу; **Старт / Пауза / Продовжити / Стоп**, прогрес і час до кінця. |
| **Аналітика** | Усі прогони (локальні й архівні), графіки, експорт CSV / PDF / PNG, **Продовжити** перерваний прогін, **В архів**. |

---

## Структура репозиторію

```
backend/app/
  core/          фізика: гідродинаміка, істота, хижак, сенсори, світ (один епізод)
  evolution/     геном, фітнес, ГА, паралельна оцінка (multiprocessing)
  services/      стан симуляції, сховище прогонів, живий стрим
  export/        CSV, графіки для диплому, порівняння сідів, чемпіон, абляція
  main.py        REST + WebSocket (FastAPI)
  config.py      усі константи;  schemas.py — контракти даних
backend/tests/   pytest
frontend/        чисті ES-модулі + Canvas 2D, без збірки й npm
docker/          Dockerfile-и та nginx (UI :8080 → API /api, /ws)
experiments/     дані (див. нижче)
PROJECT_SPEC.md  єдине джерело істини: формули, контракти, UI
```

---

## Дані

```
experiments/editor/{creatures,predators,presets}/   бібліотеки сутностей   — у git
experiments/runs/<run_id>/                          усі прогони            — лише локально
experiments/archive/<run_id>/                       завершені прогони      — у git
```

Прогін, що дійшов до кінця, сам копіюється в `archive/`. Застосунок git не
викликає — **новий архівний прогін треба закомітити**, інакше його числа
загубляться.

---

## Командний рядок

Усі команди виконуються в контейнері: `docker compose exec backend <команда>`.

| Що | Команда |
|---|---|
| Прогін без UI | `python -m app.evolution.ga --config <json> [--generations N] [--workers N]` |
| Продовжити з чекпоінта | `python -m app.evolution.ga --resume <run_id> [--generations N]` |
| Графіки для диплому | `python -m app.export.plots <run_id> [--out DIR]` → PNG + PDF |
| CSV метрик | `python -m app.export.csv_export <run_id> [out.csv]` |
| Кілька сідів на одному рисунку | `python -m app.export.compare --out DIR --name X "підпис=run_a,run_b"` |
| Чемпіон прогону | `python -m app.export.champion <run_id> [--episodes 40]` |
| Абляція «зрячий / сліпий» | `python -m app.export.reaction experiments/archive/<run_id>` |

Приклад — графіки готового прогону з архіву:

```bash
docker compose exec backend python -m app.export.plots dod4-spokes-v07-shared__20261029-1325
open experiments/archive/dod4-spokes-v07-shared__20261029-1325/figures/figures.pdf
```

**Відтворюваність.** Той самий `config.json` і сід у тому самому Docker-образі
дають побітово той самий `metrics.csv`. На macOS без Docker числа розходяться
в 7-му знаку, тож прогони для роботи — лише в Docker.

---

## Тести

```bash
docker compose exec backend sh -c 'pip install -q pytest httpx && python -m pytest -q'
```

---

## Без Docker (для розробки)

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
SERVE_STATIC=1 EVOSIM_DATA_DIR=../experiments uvicorn app.main:app --reload
# UI → http://localhost:8000
```

---

## Якщо щось пішло не так

| Симптом | Що робити |
|---|---|
| `Cannot connect to the Docker daemon` | Запустіть Docker Desktop і повторіть. |
| Порт 8080 зайнятий | Змініть `"8080:80"` у `docker-compose.yml` на інший, напр. `"8081:80"`. |
| Довгий прогін зупинився | Mac заснув. Перед стартом: `caffeinate -dimsu`; перерваний прогін — **Аналітика → Продовжити**. |
| Змінили щось у `frontend/` | `docker compose up --build -d --no-deps frontend` — **саме з `--no-deps`**, інакше перезапуститься бекенд і обірве навчання. |
| Старий геном не відкривається (422) | Це очікувано: геноми етапу 3 не сумісні з поточним набором сенсорів. |

---

## Документація

[`PROJECT_SPEC.md`](PROJECT_SPEC.md) — фізика, морфологія, сенсори, ГА, фітнес, API.
