# Пріоритети продукту

Оновлено за рішенням користувача: порядок визначається користю для всього застосунку. Безпека, ізоляція даних і коректність оплати залишаються обов'язковими умовами кожного випуску. VERIFIED означає перевірений scope конкретного завдання, а не повну готовність усіх залежних функцій.

## Реалізовано

| Функція | Стан | Що залишається |
|---|---|---|
| Google OAuth, Solana challenge/session, приватність персональних даних | Реалізовано; preview Google і локальні callback/ownership тести пройшли | Фінальний hosted сценарій двох акаунтів та production smoke |
| Billing і серверні entitlement gates | Реалізовано, попередні scoped tasks VERIFIED | Повний актуальний hosted quota/release gate |
| Early Radar: чотири перевірки, strict/Watch Closely | Реалізовано й перевірено | Безперервне спостереження за сигналами |
| Live Monitor history fallback, платний доступ, Stop/cleanup, квоти | Реалізовано й локально перевірено | Актуальна реальна provider/hosted quota acceptance |
| Wallet Radar, Smart Money, overlaps | Основний UI/API реалізовано | Покриття провайдерів та достовірність attribution не повністю підтверджені |
| Кабінет, display name, favorites/guest import, watchlists | Реалізовано; scoped account tasks VERIFIED | Фінальний release gate |
| Crypto/stocks demo portfolios, ledger, market/pending orders, history, analytics, import/export/reset | Реалізовано; scoped tasks VERIFIED | Повний актуальний HTTP/hosted сценарій |
| Логотипи активів, holdings donut, Bklit P&L | Реалізовано у release/account-dashboard-refresh, commit 6f4a80d | Заповнені donut/P&L локально перевірені390/1365px в обох темах; hosted acceptance і merge/deploy |
| Signal History, reports, CSV/share cards, embed builder | Реалізовано | Семиденне збирання та залежне від покриття приймання |
| Price-above/below alerts | Правила і bounded checks реалізовано | Гарантована фонова робота та зовнішня доставка |
| Critical/high dependency remediation | Попередній перевірений dependency graph без critical/high | Подальший моніторинг; moderate findings не оголошені усуненими |
| Resumable runner, lock, retry/quota state, WSL service | Реалізовано в попередніх scoped tasks | Перевірити актуальний стан і відновити після release HOLD |

## Порядок завершення

| Черга | Результат | Залежності / критерій завершення |
|---|---|---|
| 1 | Надійний платний Live Monitor і достовірні дані | MARKET-001 → PREVIEW-004 → MONITOR-QUOTA-001: Helius Free history, admission/exhaustion, expiry/downgrade, provider errors; без вигаданих цін |
| 2 | Завершений кабінет і demo portfolio у production | ACCOUNT-DEMO-RELEASE-001: HTTP/session/import, два акаунти, populated donut/P&L, мобільний UI; виправити preview env scope і порожні clones перед випуском |
| 3 | Контрольований випуск і вимірювання продукту | PREVIEW-001: monitoring delivery, conversion receipts, rollback rehearsal, onboarding funnel; актуальний production smoke |
| 4 | AI Skill → import → Jupiter-покупка з нашою комісією | TypeScript MVP для Crypto Tokens і Tokenized Stocks; fee/recipient policy, wallet confirmation, devnet feasibility та trading release gate. [Детальний план](AI_PORTFOLIO_COMMERCE_PROMO_PLAN.md). Усе PLANNED. |
| 5 | 15-секундне промо з фактичним UI | Після VERIFIED Skill/import/buy і live refresh: чотири кроки, два типи портфоліо, motion graphics, без озвучення, фінал із логотипом та URL. Rust — необов’язковий пізніший ADR, не залежність MVP. |
| 6 | Надійні watchlists і alerts для повернення користувачів | Гарантований погоджений фоновий runtime; потім зовнішній канал доставки за наявного схвалення та провайдера |
| 7 | Повніший Wallet Radar і Smart Money | Перевірене provider coverage, pagination/partial states, прозора attribution та обмеження історії |
| 8 | Доказова історія сигналів та reports | SIGNAL-002: реальне безперервне семиденне спостереження, пропуски й follow-up windows |
| 9 | Якісне покриття токенізованих акцій | Інші емітенти, new listings, mappings; потім holder history за доступного джерела |
| 10 | Загальний UI, доступність і provider states | Перевірка решти analytics/comparison/widget flows; виправлення конкретних дефектів перед косметикою |
| 11 | Додаткові можливості акаунта та аналітики | Account linking, додаткові налаштування з визначеним scope, annualized return лише за достатньої історії |
| 12 | Holder Analytics | Валідовані holder history, attribution і mint/freeze feeds |
| 13 | Launchpad Survival | Валідовані issuance/price cohorts і методологія |
| 14 | Narrative Rotation | Категорії, покриття й правила overlap |
| 15 | Equity benchmarks, after-hours, TradFi/DeFi, corporate actions | Ліцензовані ціни/історія, corporate-action та redenomination джерела |
| 16 | AI narratives/lifecycle/adoption і published research | Погоджена модель, перевірені дані та методологія; без нових витрат без дозволу |

Автоматичне фонове виконання demo orders відкладене рішенням користувача: поточний scope передбачає ручну перевірку. PostgreSQL blocker знято: наявний WSL Docker успішно виконав три ізольовані DB suites. UI-гілка ще не випущена; production baseline — 61d04448.

## Джерела статусів

- release/queue.json: checkpoint_status для попередніх reviewed tasks; product_priority_policy задає новий порядок відкритих release gates.
- Локальна account-demo-task-queue.json поза репозиторієм: актуальні account acceptance receipts; її статуси перенесені у planned_features основної черги.
- FEATURE_MATRIX.md та IMPLEMENTATION_STATUS.md: продуктові обмеження. Старі датовані твердження не замінюють нові receipts.
