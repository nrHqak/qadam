# Qadam · Phase 1

Рабочее пространство колледжа для ведения вакансий и образовательных программ. Дашборд показывает количество записей, динамику добавления вакансий и частоты заранее размеченных компетенций.

## Локальный запуск в Docker Compose

Нужны Docker с Compose v2 и свободные порты 3000 и 8000. При первом запуске в корне репозитория создайте локальный пароль в файле `.env`. Для существующего тома PostgreSQL сохраняйте тот же пароль.

```sh
test -f .env || (umask 077 && printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
docker compose up --build
```

Откройте [Qadam](http://127.0.0.1:3000/dashboard), [Swagger](http://127.0.0.1:8000/docs) или [health](http://127.0.0.1:8000/api/v1/health). Для остановки используйте `docker compose down`. Данные сохраняются в именованном томе. Контейнер API ждёт готовности PostgreSQL, применяет Alembic и запускает seed. Изменения в папках исходников подхватываются автоматически.

**Compose предназначен для локальной демонстрации.** При `AUTH_MODE=demo` каждый запрос выполняется от имени одного администратора. Не публикуйте этот режим и не используйте в нём реальные данные. Режим включается явно, отсутствие ключей Supabase не включает его автоматически.

## Локальный запуск без Docker

Нужны Python 3.14, PostgreSQL 16 с правом создавать БД, Node.js 24+ и npm. Запустите PostgreSQL. Для первого запуска создайте пустую базу и файлы окружения. Команды предполагают доступ через локальный сокет PostgreSQL под текущим пользователем.

```sh
createdb qadam
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env.local
```

В `backend/.env` задайте `AUTH_MODE=demo` и `DATABASE_URL=postgresql+psycopg:///qadam`. Если нужен пароль, используйте `postgresql+psycopg://USER:PASSWORD@127.0.0.1:5432/qadam` с URL-кодированием учётных данных. Параметры Supabase оставьте пустыми.

В первом терминале из корня проекта выполните

```sh
cd backend
python3.14 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload --no-access-log
```

Во втором терминале выполните

```sh
cd frontend
npm ci
npm run dev -- --hostname 127.0.0.1
```

Все 40 вакансий, названия компаний и связи с 18 компетенциями в [демонаборе](data/demo.json) синтетические. Это не выгрузка Enbek.kz. Seed создаёт один колледж Атырауской области, проект, одну программу и шесть модулей. Повторный запуск при наличии демоколледжа пропускает импорт и сохраняет пользовательские изменения.

## Проверки

В каталоге `backend` с активным виртуальным окружением используйте отдельную локальную базу. Для PostgreSQL с другим способом подключения скорректируйте URL.

```sh
createdb qadam_test
export DATABASE_URL=postgresql+psycopg:///qadam_test
alembic upgrade head
alembic check
python -m pytest -q
ruff check app tests migrations
ruff format --check app tests migrations
mypy app
```

Тесты API выполняются в транзакциях с откатом. Для браузерных тестов нужны запущенные frontend и backend в локальном деморежиме. В каталоге `frontend` выполните

```sh
npm run typecheck
npm run lint
npx playwright install chromium
npm test
npm run build
```

Playwright использует адрес `http://127.0.0.1:3000`, создаёт и удаляет тестовый проект. Другой адрес можно указать в `TEST_URL`. При наличии совместимого установленного Chromium задайте `PLAYWRIGHT_EXECUTABLE_PATH` вместо загрузки браузера.

## Структура и интеграции

| Каталог | Содержимое |
| --- | --- |
| [frontend](frontend) | Next.js App Router, TypeScript, Tailwind, shadcn/ui, Lucide, TanStack Query, Recharts, тесты Playwright |
| [backend](backend) | FastAPI, Pydantic, SQLAlchemy, миграции Alembic и тесты |
| [database](database/README.md) | Устройство схемы, подключение первого администратора и политики Storage |
| [data](data) | Данные для локальной демонстрации |
| [docs](docs/architecture.md) | Архитектура, роли, API, окружение и [настройка Supabase](docs/supabase.md) |

Разделы анализа дефицита, изменений учебного плана, собеседований и отчётности подготовлены для следующих этапов. Парсинг, генерация, лаборатории и автооценивание не выполняются. Публикация на Vercel и Render не настроена.
