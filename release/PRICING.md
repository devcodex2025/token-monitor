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
