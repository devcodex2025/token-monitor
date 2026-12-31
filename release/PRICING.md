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

## 3. Перевірка наявної купівлі активів і маршрутів Jupiter

- Перенесено окремі локальні коміти `4b483c8`, `4097493`, `b1178be` у гілку релізу як `820436a`, `0f4d574`, `df97f25`. Купівля на сторінках активів приймає USDC або SOL із комісією 0,5%. Підписки оплачуються окремо в $TMR.
- BLOCKED у першій перевірці `node --import tsx --input-type=module` з fetchJupiterBuildCandidate і reviewSwapForInput — exit 1. SOL → IBMx повернув HTTP 400 No routes found для maxAccounts=24. Повтор із 32 — exit 1, три таблиці містили 708 підказок. Додано розпізнавання цієї відповіді для повторної спроби та межу 768 підказок. Ліміт 64 ключів транзакції і повторне читання таблиць з RPC збережені.
- **Протестовано.** `node --import tsx --test tests/portfolioCheckoutRpc.test.ts tests/portfolioSwap.test.ts tests/verify_jupiter_build_request.ts tests/verify_jupiter_build_instructions.ts tests/verify_jupiter_build_quote.ts tests/verify_jupiter_fee_policy.ts` — exit 0, 38/38. `git diff --check -- lib/jupiterBuildQuote.ts tests/verify_jupiter_build_quote.ts lib/jupiterBuildInstructions.ts tests/verify_jupiter_build_instructions.ts` — exit 0. Повторна `node --import tsx --input-type=module` з основною мережею, локальним RPC і Jupiter build через тимчасовий публічний ключ — exit 0. Інструкції для 10 USDC та 0,1 SOL у JUP й IBMx пройшли перевірку. Для SOL → IBMx використано maxAccounts=32, для інших 24. Нічого не підписано й не надіслано. Локальна перевірка checkSwapAvailability виявила готовий USDC-рахунок та відсутній WSOL-рахунок комісії. Картка попереджає про оренду під час першого обміну SOL.
- **Виконано (VERIFIED).** Перевірено інтеграцію котирувань та обробку довших маршрутів для токенізованих акцій.
  - Локальний коміт `bb89c9a94cf0698a58b998c07a6f71a8a85b00d0`

## 4. Підписка тільки за $TMR і перевірка перед підписом

- `node --env-file=.env.local --import tsx --input-type=module` з перевіркою /api/billing — exit 0. На localhost і token-monitor-2.vercel.app увімкнено отримувача, вказаного власником. Запити quotePlan на чотири ціни залишили оплату BLOCKED через курс. Jupiter для 7 USDC повернув priceImpactPct = -1 і outUsdValue = 0, зворотний запит — HTTP 400. USDC і SOL не додаються як способи оплати підписок.
- `node -e` з getGenesisHash і Origin робочого сайту — HTTP 403 від публічного RPC, exit 0 діагностики. Перевірка основної мережі виконується на сервері перед симуляцією та під час верифікації. Для власного RPC гаманця збережено додаткову перевірку.
- BLOCKED на першому запуску локального dev без пароля PostgreSQL, GET /api/stocks/watchlist — 503. Перезапуск через `Start-Process node.exe` з DATABASE_URL із локальної конфігурації процесу. Повторний `node -e` із GET /api/stocks/watchlist, /pricing, /api/billing та /api/stocks?limit=5 — HTTP 200, exit 0. Для запуску процесу поза Git коміт незастосовний.
- **Протестовано.** У робочому дереві релізу `npm run typecheck -- --incremental false`, `npm run build` (52/52), `python release/local_postgres.py node --import tsx tests/verify_plans.ts`, `python release/local_postgres.py node --import tsx tests/verify_billing_http.mjs` з TEST_CHROME_PATH, `git diff --check origin/main` — exit 0 кожна. Перевірено відмову в ненадійному курсі в обох напрямках, відсутність замовлення при невдалій симуляції, збіг симульованої транзакції з отриманою клієнтом, усі 20 комбінацій Chrome з тестовими RPC і Jupiter, включно з відмовою у тестовому Phantom. Портфель і знижка пройшли повторну перевірку. Реальних переказів не здійснювали.
- **Виконано (VERIFIED).** Сервер видає до підпису лише успішно симульований переказ $TMR з перевіреним курсом і отримувачем. Стан ринкового маршруту окремий від технічної готовності.
  - Локальний коміт `7ea839e1105f1b3fcc3d414bc433044515c7fa2d`, реліз `b6d9fb5`

## 5. Міграція робочої бази і контроль релізу

- **Протестовано.** Supabase Token Monitor, `execute_sql` зі списком стовпців і прав на token_monitor.tmr_orders показав відсутність credit_cents. Після підтвердження власника `apply_migration(name='plan_upgrade_credit')` із SQL з файла `supabase/migrations/20261231093000_plan_upgrade_credit.sql` — success=true. Повторний `execute_sql` через information_schema.columns, pg_constraint, has_column_privilege та supabase_migrations.schema_migrations — успіх. Тип integer NOT NULL DEFAULT 0, тільки невід’ємна знижка для Premium, INSERT дозволено, UPDATE поля заборонено. Версія Supabase `20261231174129`. Для викликів конектора код виходу CLI незастосовний.
- **Виконано (VERIFIED).** Робоча база готова до збереження знижок. Для зміни віддаленої БД поза Git окремий коміт схеми незастосовний. SQL уже у коміті `71b0353` (реліз `cba13fd`).
- Перша перевірка карток `node --input-type=module` із Playwright — BLOCKED, exit 1. Неправильний селектор SOL, а IBMx і при повторній спробі ISRGX не входили до поточного перевіреного каталогу (HTTP 404). Після GET /api/stocks?limit=100&refresh=true обрано поточний NVDAX. Обмеження каталогу на перевірені активи збережено.
- **Протестовано.** Повторний `node --input-type=module` з Playwright у Chrome на 390 px — exit 0. GET сторінок JUP і NVDAX — HTTP 200, на обох видно підключення гаманця, вибір Pay with SOL та попередження про оренду. `git diff --check origin/main..HEAD` у гілці релізу — exit 0. `git patch-id --stable` збігається для змін оплати у локальній і релізній гілках.
- **Виконано (VERIFIED).** Картки купівлі для перевірених активів протестовано без підпису транзакцій. Зміни інших завдань не включено.
