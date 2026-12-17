# Подключение Supabase

Используйте отдельный проект для разработки. Локальный Compose запускает обычный PostgreSQL и демонстрационный профиль. Для проверки Auth и Storage запустите приложения из исходников, как описано в README, и замените окружение.

## PostgreSQL и Auth

1. В `backend/.env` укажите `AUTH_MODE=supabase`, `SUPABASE_URL=https://<project-ref>.supabase.co` и строку прямого подключения `DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/postgres?sslmode=require`. Используйте URL-кодирование пароля. Для миграций нужен прямой доступ к БД с правом создания схемы. Не используйте транзакционный пулер.
2. Установите `CORS_ORIGINS` в виде JSON-массива разрешённых адресов интерфейса, например `["http://127.0.0.1:3000"]`. Из каталога backend выполните `alembic upgrade head` под владельцем таблиц. Seed предназначен только для локальной демонстрации.
3. Включите вход по email и паролю. Приложению нужен асимметричный ключ подписи ES256 или RS256. FastAPI проверяет [JWT через JWKS](https://supabase.com/docs/guides/auth/jwts), издателя, аудиторию authenticated, срок действия, роль и UUID субъекта. Устаревший режим HS256 не поддерживается. Создайте подтверждённого пользователя в Auth.
4. Для нового колледжа выполните из корня репозитория следующую команду. Задайте переменные PGHOST, PGUSER, PGDATABASE и PGSSLMODE для psql, пароль введите по запросу. Переменная AUTH_USER_ID должна содержать UUID созданного пользователя. Каждый запуск создаёт отдельный колледж.

```sh
psql -X -W -v user_id="$AUTH_USER_ID" -v display_name="Имя Фамилия" \
  -v college="Название колледжа" -v region="Атырауская область" -f database/provision.sql
```

5. В `frontend/.env.local` укажите адрес API с префиксом в `NEXT_PUBLIC_API_URL`, тот же адрес проекта Supabase в `NEXT_PUBLIC_SUPABASE_URL`, публичный publishable key в `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Не добавляйте в клиент пароль БД, ключи подписи или service_role.
6. Перезапустите API и Next.js. После изменения публичных переменных для production-сборки заново выполните `npm run build`. Войдите через форму и создайте проект.

## Фото профиля

Создайте приватный бакет `qadam` с ограничением 2 МБ и типами image/jpeg и image/png. Переменная `NEXT_PUBLIC_STORAGE_BUCKET` должна соответствовать имени бакета в SQL. Один раз примените [политики](../database/storage.sql) в Supabase SQL Editor. Проверьте, что существующие [правила Storage](https://supabase.com/docs/guides/storage/security/access-control) не дают более широкого доступа к этому бакету.

На странице настроек пользователь может загрузить или заменить файл по пути `<auth.uid()>/avatar`. Клиент получает подписанную ссылку на 30 минут. При проверке на двух аккаунтах убедитесь, что второй пользователь не может получить ссылку на первый файл или заменить его.
