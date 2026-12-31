# Тарифи та збереження портфелів

1. Дозволити продовження платних планів і перехід Standard → Premium зі знижкою за залишок Standard та збереженням даних облікового запису.
2. Наповнити картки планів, додати дії для продовження і переходу та попередній перегляд умов до оплати.

## 1. Продовження та знижка за Standard

- BLOCKED під час першої перевірки. В ізольованій копії на E: команда "npm run build" завершилася з кодом 1, оскільки при копіюванні залежностей пропущено посилання на vendor/bigint-buffer.
- Після відновлення посилання на локальний пакет збірка пройшла. У тимчасову копію потрапили лише файли проєкту та залежності без локальних секретів.
- Перевірка локальної БД через `node --env-file=.env.local --input-type=module` була BLOCKED через відсутній пароль у цьому процесі. Через штатний локальний контейнер `wsl.exe --distribution Ubuntu -- docker exec -i token-monitor-google-local-5439-v2 psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction -f -` з файлом міграції на stdin — exit 0. Перевірка стовпця через psql — exit 0, credit_cents має тип integer і значення 0 за замовчуванням.

### Локальна оплата

- `git check-ignore .env.local`, `node --env-file=.env.local --import tsx --input-type=module` з перевіркою billingConfig та `Invoke-RestMethod http://localhost:3187/api/billing` з порівнянням отримувача — exit 0. Сервер підхопив адресу, яку вказав користувач. Для зміни ігнорованого .env.local локальний коміт незастосовний.
- BLOCKED для реальних котирувань. `node --env-file=.env --env-file=.env.local --import tsx --input-type=module` з quotePlan для обох планів і обох періодів — exit 1. Запит до Jupiter для 7 USDC повернув HTTP 200, priceImpactPct = -1, outUsdValue = 0. Збережено перевірку надійності курсу. Реальних переказів не було.

### Результат перевірки логіки тарифів

- **Протестовано.** `npm run typecheck -- --incremental false`, `python release/local_postgres.py node --import tsx tests/verify_plans.ts`, `git diff --cached --check` для файлів пункту — exit 0 кожна. В ізольованій копії на E: `npm run build` (52/52) і `python release/local_postgres.py node --import tsx tests/verify_billing_http.mjs` — exit 0 кожна. Тест із тимчасовою БД, підставними Jupiter і Solana перевірив обидва продовження, знижку, повторну верифікацію, дві вкладки, захист наданого адміністратором доступу, закінчення строку й незмінність портфеля, грошового залишку, позиції, історії та списку спостереження.
- **Виконано (VERIFIED).** Сервер продовжує оплачений план або вираховує з ціни Premium вартість Standard за спільний час. Період Standard поза цим інтервалом залишається чинним.
  - Локальний коміт `71b03533c0c6086443e71f1db6b18e076c9bc7f2`

## 2. Картки й перегляд замовлення

- BLOCKED під час першої збірки інтерфейсу. `npm run build` — exit 1, TS2367 через зайву перевірку Free після звуження типу вибраного тарифу. Перевірку прибрано.
- Перша `npm run typecheck -- --incremental false` — exit 1 з тієї самої причини. Повторна перевірка — exit 0. Збірка пройшла, проте перша спроба `python release/local_postgres.py node --import tsx tests/verify_billing_http.mjs` з Chrome — BLOCKED, exit 1 через тайм-аут WSL під час docker inspect.
- Після відновлення роботи локальний API списку спостереження повертав 503 через зупинену БД. `wsl.exe --distribution Ubuntu -- docker start token-monitor-google-local-5439-v2` — exit 0, повторний запит `Invoke-WebRequest http://localhost:3187/api/stocks/watchlist` — HTTP 200, exit 0.
- При повторній втраті зв’язку WSL повертала E_FAIL. Після дозволеного перезапуску `wsl.exe --shutdown`, `wsl.exe --distribution Ubuntu -- docker start token-monitor-google-local-5439-v2`, `wsl.exe --distribution Ubuntu -- docker exec token-monitor-google-local-5439-v2 pg_isready -U postgres` — exit 0. Залишено прихований `docker wait token-monitor-google-local-5439-v2` до зупинки контейнера, щоб WSL не завершила роботу за відсутності активного термінала. Перевірено credit_cents через psql, GET /api/billing з перевіркою адреси, GET /api/stocks/watchlist та GET /pricing через PowerShell — HTTP 200 для запитів, exit 0.
- **Протестовано.** `git diff --cached --check` для файлів пункту, `npm run typecheck -- --incremental false` та `npm run build` (52/52 в ізольованій копії) — exit 0 кожна. `node --import tsx tests/verify_billing_http.mjs` з TEST_DATABASE_URL для тимчасової PostgreSQL 18 на 127.0.0.1:55674 і TEST_CHROME_PATH — exit 0, усі 20 комбінацій профілю, теми й ширини, зокрема 8,50 USDC після знижки 3,50 USDC та підготовка транзакції без відправлення. Тестовий сервер зупинено.
- Дві перевірки `node --input-type=module` з Playwright на localhost:3187 — exit 0. Обидва періоди на ширинах 320, 390, 768, 1024, 1140, 1280 і 1365 px, без горизонтального переповнення. Перевірено підсумок переходу Standard → Premium на 320 і 1365 px.
- **Виконано (VERIFIED).** На картках видно ліміти, можливості, поточний тариф і персональну ціну. Можна продовжити підписку або переглянути знижку до підключення гаманця. Реальна оплата залежить від доступності надійного котирування.
  - Локальний коміт `ebce7cba8981f990913f6553f5320acc054a64d2`
