# Деплой ZERTZ Online

Продакшн работает через **Docker Compose на самостоятельном VDS** (`docker compose up -d` поднимает `web` + `db`). Railway больше не используется — `railway:*` скрипты в package.json оставлены как legacy.

## Локальная разработка

Postgres — в Docker, фронт и бэк — в двух терминалах:

```bash
docker compose up -d db          # postgres на 5432 (ТОЛЬКО db, не весь стек)
cp .env.example .env             # затем впиши JWT_SECRET
npm install
npm run dev                      # Vite на 5173, проксирует /api → 127.0.0.1:5050
npm run dev:server               # Express на 5050 (нет hot-reload — рестарть после правок server/)
```

> ⚠️ `docker-compose.yml` описывает **два** сервиса: `db` (postgres) и `web` (полный образ приложения). Локально поднимай только `db`. Если оставить запущенным `web`, он займёт порт 5050 (возможно, устаревшей сборкой) и будет конфликтовать с `npm run dev:server`.

**Переменные окружения** (`.env`): `JWT_SECRET` (обязательно), плюс `DATABASE_URL` **или** отдельные `PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD`. VAPID-ключи для web-push — опционально.

---

## Обновление zertz.online

Состояние на 23 декабря 2026. На рабочем узле Caddy направляет HTTPS во внутреннюю сеть Docker. Порты web и PostgreSQL на хосте не публикуются. Установленный Compose-файл задаёт готовый образ без секции сборки. Установочный пример ниже описывает отдельную чистую установку.

1. Сверьте метки `com.docker.compose.project.working_dir` и `com.docker.compose.project.config_files` контейнера `zertz-web`, его образ и монтирования. Зафиксируйте SHA, сохраните локальную правку доверенных прокси в монтируемом `server/server.js` и предыдущий образ.
2. Проверьте резервную копию PostgreSQL перед изменением схемы. Соберите новый образ из `git archive` точного коммита в чистом каталоге. Сертификаты, переменные окружения и локальные файлы сервера должны остаться вне контекста сборки.
3. Обновите ветку только перемоткой вперёд. Перенесите сохранённую правку прокси на новый серверный файл, проверьте синтаксис и разницу с Git. При конфликте остановитесь до переключения контейнера.
4. Примените локально собранный образ через действующий Compose-файл, обновляя только `web` с `--no-deps --no-build`. Проверьте версию внутри контейнера, логи подключения PostgreSQL, `/api/health`, профиль, содержимое новости и запуск клиента. При откате восстановите совместимые образ и монтируемый файл вместе. Не откатывайте базу автоматически.
5. Номер версии хранится в `src/version.ts`, `package.json`, двух верхних записях lock-файла и истории `WhatsNewModal.tsx`. Выпуск сопровождает `blog/v<версия>.md` с разделами ru, en, eo. При первом запуске сервер публикует карточку в общем чате один раз. Проверьте `app_versions_announced` и `blog_announced` без повторного ручного анонса.

## Новая установка Docker Compose на VDS

**Требования:** VDS с Ubuntu 22.04+, Docker + Docker Compose, домен (для SSL).

### 1. Docker

```bash
ssh root@YOUR_SERVER_IP
curl -fsSL https://get.docker.com | sh
```

### 2. Проект

```bash
git clone https://github.com/Kartoved/zertz.git /opt/zertz
cd /opt/zertz
```

### 3. `.env`

```bash
cat > .env << 'EOF'
DB_PASSWORD=change_me_to_a_strong_secret
JWT_SECRET=change_me_to_a_long_random_string
APP_URL=https://YOUR_DOMAIN
EOF
```

### 4. Запуск (весь стек)

```bash
docker compose up -d          # поднимает web + db
docker compose ps             # web должен быть запущен, db — healthy
docker compose logs -f web    # логи приложения
```

Сервер сам создаёт все таблицы на старте (идемпотентные `CREATE TABLE` + `ALTER … ADD COLUMN IF NOT EXISTS` в `server/db.js`), так что миграции руками не нужны.

> ⏰ **Таймзона.** Контейнеры работают в **UTC** (переменная `TZ` не задаётся). На это завязана логика часов: все `TIMESTAMP`-колонки — UTC, `server/db.js` форсит node-postgres читать их как UTC (`types.setTypeParser(1114, …)`). Не меняй таймзону контейнеров — иначе таймеры блиц-партий «сгорят» из-за смещения.

Приложение доступно только на самом сервере: `http://127.0.0.1:5050`. В текущем Compose порты приложения (5050) и PostgreSQL (5432) привязаны к loopback. Для публичного доступа настрой Nginx и HTTPS (шаг 6).

Compose передаёт `DB_PASSWORD` обоим контейнерам как пароль PostgreSQL; отдельный `PGPASSWORD` в `.env` его не заменяет. Укажи пароль до первого запуска: изменение переменной само по себе не меняет пароль в уже существующем томе БД.

### 5. Обновление стандартной установки

```bash
cd /opt/zertz
git pull --ff-only
docker compose up -d --build      # пересобирает web-образ и перезапускает
```

### 6. Публичный доступ через Nginx и HTTPS

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo nano /etc/nginx/sites-available/zertz
```

```nginx
server {
    listen 80;
    server_name YOUR_DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:5050;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/zertz /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d YOUR_DOMAIN
```

---

## Архитектура (кратко)

```
zertz/
├── Dockerfile           # билд фронта (tsc + vite) + рантайм node server/
├── docker-compose.yml   # web (образ приложения) + db (postgres)
├── dist/                # собранный фронт (создаётся при билде, отдаётся статикой из server/)
├── server/              # Express API (routes/, utils/, db.js) + server.js
├── shared/              # ESM-модули для клиента И сервера (explorer/ — байт-идентичный replay)
├── src/                 # React + TypeScript (game/, store/, components/, …)
└── .env                 # секреты
```

- **Транспорт онлайн-игр:** HTTP polling (не WebSockets). Оптимизировано `HEAD /:id/head` — тяжёлый fetch только при реальном изменении.
- **Клиент — источник состояния для локальных игр** (IndexedDB), сервер — для онлайн (`state_json`/`tree_json` в таблице `rooms`).
- **Античит:** серверная верификация каждого хода реплеем (`server/utils/verifyState.js`, движок `shared/explorer/replay.js`); кастомные стартовые позиции реплеятся от `rooms.setup_json`.

Полное описание подсистем — в [CLAUDE.md](CLAUDE.md).

## Основные API-эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| `POST` | `/api/auth/register`, `/api/auth/login`, magic-link | Аутентификация (JWT) |
| `POST/GET/PUT` | `/api/rooms`, `/api/rooms/:id`, `/api/rooms/:id/state` | Комнаты, синк состояния (с верификацией) |
| `GET` | `/api/rooms/tv` | ZERTZ TV (живые + последняя завершённая) |
| `GET/PUT` | `/api/rooms/:id/premoves` | Условные пре-мувы (correspondence) |
| `POST` | `/api/matchmake` | Матчмейкинг по рейтингу |
| `GET/POST` | `/api/challenges`, `/api/lobby` | Вызовы, публичное лобби |
| `GET`, `PUT` | `/api/players/:id/achievements` | Публичная коллекция, запись зоны и предпочтений только владельцем |
| `GET` | `/api/players`, `/api/games`, `/api/explorer` | Профили/лидерборд, история, дебют-эксплорер |
| `CRUD` | `/api/studies` | Студии (Lichess-style уроки) |
| `POST` | `/api/push/*`, `/api/global-chat` | Web-push, глобальный чат |

## Мониторинг

```bash
docker compose ps
docker compose logs -f web
docker compose restart web
```
