# Moon Courier Crisis

Небольшой симулятор лунной доставки: отправляйте роверы по карте, учитывайте вес, батарею и риск зон, продержитесь 5 дней без обнуления рейтинга базы.

## Стек

- **Backend:** Python 3.12, FastAPI, SQLite (WAL), Uvicorn
- **Frontend:** Node.js 22, Vite 8, React 19, TypeScript (strict), Tailwind CSS 4
- **Карта:** SVG (свои зоны и точки, без внешних map SDK)

## Запуск

Нужны Python 3.12+ и Node.js 22+.

На стартовом экране нажмите **Start game** ("Начать игру"): игра откроется на весь экран, если браузер это разрешит. Выход из fullscreen: **Esc** или **Exit FS**, вернуться: **Fullscreen**. Кнопка **Exit game** ("В меню") возвращает на стартовый экран без сброса прогресса. Партия сбрасывается только кнопкой **New game**. Правая панель прокручивается, когда курсор у верхнего или нижнего края, стрелки вверх/вниз переключают элементы. Язык EN/RU переключается в шапке.

### Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

API: `http://127.0.0.1:8000`, health: `http://127.0.0.1:8000/health`, документация API (только не в production): `http://127.0.0.1:8000/docs`.

### Frontend

В другом терминале:

```bash
cd frontend
npm ci
npm run dev
```

Откройте `http://127.0.0.1:5173` (Vite проксирует `/api` и `/health` на backend).

### Проверки

```bash
cd backend && pytest
cd frontend && npm run lint && npm run build
```

В GitHub Actions (`.github/workflows/ci.yml`) запускаются pytest и pip-audit для backend, lint, проверка типов, сборка и `npm audit` для frontend. Dependabot обновляет pip, npm, GitHub Actions и Docker.

## Сессии игроков

У каждого игрока своя партия. При первом запросе frontend получает идентификатор сессии через `POST /api/session`, хранит его в `localStorage` (`mcc-session`) и отправляет в заголовке `X-Session-Id`. Состояние, роверы, заказы, доставки и журнал привязаны к сессии, поэтому "New game" одного игрока не влияет на других. Если сессия неизвестна (например, после очистки БД), frontend сам получает новую. Сессии без активности дольше 30 дней удаляются при создании новых.

## Режим редактирования карты

Кнопка **Edit** в шапке включает редактор (карта с пунктирной обводкой). Изменения касаются только вашей сессии.

- **Переместить пин:** удерживайте **Ctrl** и перетаскивайте открытый заказ. Заказы в пути двигать нельзя.
- **Создать пин:** правый клик по пустому месту карты -> выберите шаблон заказа и зону -> **Create**.
- Зоны (Crater Flats / Ridge / Dark Side) пересчитываются автоматически по группам пинов.

Обычный клик без Ctrl выбирает заказ для отправки.

## Переменные окружения

| Переменная | По умолчанию | Назначение |
|------------|--------------|------------|
| `APP_ENV` | `development` (в Docker `production`) | В `production` отключены `/docs`, `/redoc`, `/openapi.json`, включён HSTS, `CORS_ORIGINS=*` запрещён |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Разрешённые origin через запятую. Для деплоя на одном домене менять не нужно |
| `MOON_DB_PATH` | `data/moon_courier.db` (в Docker `/app/data/moon_courier.db`) | Путь к файлу SQLite |
| `MOON_STATIC` | `frontend/dist` (в Docker `/app/frontend/dist`) | Папка собранного frontend |
| `RATE_LIMIT_PER_MINUTE` | `120` | Лимит изменяющих запросов в минуту на IP и отдельно на сессию |
| `SESSION_RATE_LIMIT_PER_MINUTE` | `10` | Лимит создания сессий в минуту на IP |
| `ENABLE_DOCS` | `true` вне production | Принудительно включить или выключить документацию API |
| `PORT` | `8000` | Порт Uvicorn в Docker |
| `VITE_API_BASE_URL` | пусто (в `build:android` - `https://moon-api.dalemdev.xyz`) | Базовый адрес API для frontend, задаётся при сборке |

Лимиты хранятся в памяти процесса и рассчитаны на один инстанс.

## Безопасность

- Все изменяющие запросы требуют сессию и ограничены по частоте (HTTP 429 при превышении).
- Входные данные валидируются: название заказа 1-40 символов без управляющих символов, вес 0-200 кг, награда 1-1000, срочность 1-40 тиков, координаты в пределах карты, неизвестные поля отклоняются (HTTP 422).
- Изменения отклоняются, если партия окончена. Одна активная доставка на заказ и на ровер гарантируется уникальными индексами, транзакции идут через `BEGIN IMMEDIATE`.
- Заголовки: `Content-Security-Policy` (разрешены только свой origin и Google Fonts), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, в production `Strict-Transport-Security`.
- Docker-образ работает от непривилегированного пользователя `app`.

## Deploy на Railway

Один сервис: Docker собирает Vite, FastAPI отдаёт `/api` и статику.

1. Railway -> **New Project** -> **Deploy from GitHub repo** -> выберите репозиторий.
2. Railway подхватит `Dockerfile` и `railway.toml` (healthcheck `/health`).
3. **Settings -> Networking -> Generate Domain** - игра и API на одном домене.
4. (Опционально) чтобы SQLite не сбрасывалась при редеплое: **Add Volume**, mount path `/app/data`. Volume Railway монтируется от root, поэтому для записи от пользователя `app` добавьте переменную `RAILWAY_RUN_UID=0`.

Дополнительные переменные для такого деплоя не нужны: в образе уже стоит `APP_ENV=production`. Uvicorn запускается с `--proxy-headers`, чтобы лимиты считались по реальному IP за прокси Railway.

Локальная проверка образа:

```bash
docker build -t moon-courier .
docker run --rm -p 8000:8000 moon-courier
```

Откройте `http://127.0.0.1:8000`.

## Android (Capacitor)

Android-приложение - Capacitor-обёртка над тем же React/Vite frontend. Проект лежит в `frontend/android`, конфиг - `frontend/capacitor.config.json` (appId `xyz.dalemdev.mooncourier`, appName "Moon Courier Crisis", webDir `dist`).

- Web-сборка (`npm run build`) ходит в API по относительным путям, как и раньше.
- Мобильная сборка (`npm run build:android`, режим Vite `android`) ходит в `https://moon-api.dalemdev.xyz`. Другой адрес можно задать через `VITE_API_BASE_URL`.
- Backend должен разрешать origin WebView: `CORS_ORIGINS=https://localhost,http://localhost,capacitor://localhost` (плюс домен API).
- Ориентация экрана не зафиксирована (портрет и альбом), приложение работает в полноэкранном режиме и не даёт экрану гаснуть во время игры.

Нужны Node.js 22+, JDK 21 и Android SDK (platform 37, build-tools). Сборка debug APK:

```bash
cd frontend
npm ci
npm run android:apk
```

APK: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. Для Android Studio: `npm run cap:sync && npx cap open android`.

## Что сделано

1. Экран с SVG-картой Луны и тремя зонами (Crater Flats, Ridge, Dark Side).
2. Точки заказов на карте, клик выбирает заказ.
3. Заказы с весом, наградой, сроком (deadline tick), риском и зоной.
4. Роверы с батареей, грузоподъёмностью и статусом (`idle` / `en_route` / `broken`).
5. Выбор заказа и ровера -> оценка маршрута -> "Send", "Next tick" двигает симуляцию, "Charge" заряжает на базе.
6. Данные в SQLite, отдельная партия для каждой сессии.
7. Интерфейс и журнал событий на английском и русском.

## Как работает логика

### Цель

Продержаться **5 дней** (по 4 tick на день). Рейтинг падает при провалах и просрочках, при рейтинге 0 - поражение. Кредиты растут за успешные доставки.

### Батарея и вес

Расход батареи на маршрут туда и обратно (текущая позиция -> точка заказа -> база):

```
cost = distance_px * 0.035 * zone_battery_mult * (1 + weight / capacity)
```

Тяжёлый груз заметно увеличивает расход. Если `cost > battery`, `weight > capacity` или ровер не `idle`, доставка отклоняется с понятной причиной (HTTP 400 и текст в UI).

### Зоны и риск

| Зона | Множитель батареи | Базовый риск |
|------|-------------------|--------------|
| Crater Flats | 1.0 | 5% |
| Ridge | 1.3 | 18% |
| Dark Side | 1.7 | 32% |

Время в пути (ticks) растёт с множителем зоны. Риск заказа включает риск зоны (плюс бонус для части стартовых заказов). Шанс срыва:

```
fail_chance = min(0.9, order_risk + 0.15 * weight / capacity)
```

### Невозможная доставка

В стартовых заказах есть **Habitat module** (120 кг). Максимальная грузоподъёмность ровера - 80 кг, поэтому его нельзя взять: на карте он отмечен как слишком тяжёлый, а отправка возвращает отказ. Порог берётся из грузоподъёмности роверов в состоянии игры.

### После доставки

При успехе: кредиты += reward, рейтинг +3 (до 100), батарея - cost, заказ `delivered`, ровер возвращается на базу.
При провале: рейтинг -15, заказ `failed`, ровер становится `broken`, если батарея ниже 15%.
Просроченный открытый заказ: `expired`, рейтинг -10.
Ремонт сломанного ровера на базе заряжает его до 40%, обычная зарядка добавляет 35%.
Все ключевые действия пишутся в `events`.

## Где хранятся данные

Файл БД: `data/moon_courier.db` (или `MOON_DB_PATH`), создаётся при старте. При смене схемы старые таблицы пересоздаются автоматически.

| Таблица | Содержимое |
|---------|------------|
| `sessions` | идентификатор сессии, время создания и последней активности |
| `game_state` | день, tick, кредиты, рейтинг, статус партии (по сессии) |
| `rovers` | имя, батарея, грузоподъёмность, статус, координаты, at_base |
| `orders` | вес, награда, срочность, deadline, риск, зона, координаты, статус |
| `deliveries` | связь заказ-ровер, ticks_remaining, battery_cost, fail_chance |
| `events` | журнал симуляции с параметрами для перевода |

## API

Все запросы, кроме `POST /api/session` и `/health`, требуют заголовок `X-Session-Id`.

- `POST /api/session` - новая сессия и партия, возвращает `{ "session_id" }`
- `GET /api/state` - полное состояние партии (включая координаты базы, границы карты и шаблоны заказов)
- `GET /api/estimate?order_id=&rover_id=` - предварительный расчёт
- `POST /api/deliveries` - `{ "order_id", "rover_id" }`
- `POST /api/tick` - следующий ход
- `POST /api/recharge/{rover_id}` - зарядка или ремонт на базе
- `POST /api/new-game` - сброс своей партии
- `POST /api/orders` - создать заказ `{ "title", "weight", "reward", "urgency", "zone", "x", "y" }`
- `PATCH /api/orders/{order_id}` - переместить открытый заказ `{ "x", "y" }`
- `GET /health` - проверка живости

## AI

Проект собран с помощью Cursor (агент Grok): каркас FastAPI/React, игровая логика веса/риска/тиков, SVG UI и README.
