# AI-портфоліо, Jupiter-покупки та промо

Статус реалізації: **IN_PROGRESS**. AI-PORTFOLIO-SKILL-001 — Протестовано; Виконано (VERIFIED), локальна генерація та валідація JSON. Наскрізний hosted import, реальні покупки й відео залишаються окремими невиконаними пунктами. MVP — TypeScript у поточному Next.js/Solana застосунку, без обов’язкової власної Rust-програми. Автоматичні воркери не виконують ці пункти до підготовки окремих відтворюваних задач.

## Продуктовий сценарій

**Build with an AI Skill → Import → Track in Real Time → Buy in One Click.**

Два типи портфоліо: **Crypto Tokens & Tokenized Stocks**. Skill створює структурований файл із mint-адресами й вагами, який перевіряється й імпортується наявним механізмом. Демо-баланс залишається віртуальним. Для реальної купівлі користувач окремо задає бюджет зі свого гаманця; паперові угоди не стають реальними автоматично.

Одна кнопка запускає купівлю вибраного активу або підготовленого кошика. Потрібні підтвердження гаманця зберігаються. Кошик може потребувати кількох транзакцій; кількість підписів, часткове виконання й залишок бюджету мають бути видимими. Не обіцяємо атомарну покупку всього кошика або один підпис без технічного підтвердження.

## Послідовність робіт

Стан кожного пункту фіксується окремо в release/queue.json та зовнішньому receipt. Кожен реалізований пункт: доречні тести → відмітка «Протестовано» з командами та exit codes → «Виконано / VERIFIED» → локальний коміт із хешем у черзі → наступний пункт.

| ID | Пріоритет | Робота й приймання |
|---|---|---|
| AI-PORTFOLIO-SKILL-001 | P2 | VERIFIED — проєктний [.agents/skills/token-monitor-portfolio](../.agents/skills/token-monitor-portfolio/SKILL.md), чинні приклади crypto/stocks і TypeScript CLI. 6 тестів, чинний import suite, skill validator, TypeScript і незалежний forward-test пройшли. Перевірка структури не підтверджує доступність активів чи успіх імпорту. |
| AI-PORTFOLIO-IMPORT-001 | P2 | Протестовано; Виконано (VERIFIED), локальна інтеграція Skill CLI → JSON → NextRequest/session → preview/confirm → PostgreSQL/history для crypto/stocks. 5 тестів: повтори, адреси/ваги/розмір, partial import, ledger, ізоляція й downgrade. Hosted/browser/provider acceptance залишається окремим gate. |
| JUPITER-FEASIBILITY-001 | P1 | Протестовано; Виконано (VERIFIED), дослідження: [ADR](JUPITER_COMMERCE_ADR.md), актуальні API/rate/fee джерела, 2 read-only маршрути HTTP200, вибір TypeScript /build із явним v0. Swap devnet не підтверджено; виконання, fee receipt і production readiness не перевірені. Ставка/отримувач потребують рішення користувача. |
| JUPITER-QUOTE-FEES-001 | P0 | Реалізувати quote/fee контракт: fresh quote, сума, mints/decimals, slippage, мінімальне отримання, ціновий вплив, наша комісія, комісія Jupiter, мережа/rent. Відсоток і адреса отримувача — лише погоджені. Відсутня/неправильна конфігурація або непідтверджене застосування нашої комісії блокують real-buy. |
| JUPITER-WALLET-BUY-001 | P0 | TypeScript MVP для одного активу: connected wallet → перевірка quote/транзакції → simulation → явне підтвердження в гаманці → відправлення → confirmation/reconciliation. Обробити відмову підпису, expiry, зміну гаманця/мережі, tampering, нестачу коштів, timeout/retry й дублікати. Немає серверного зберігання приватних ключів. |
| JUPITER-BASKET-BUY-001 | P1 | Поширити єдину дію Buy на вибрані позиції обох типів портфоліо. До підпису показати кількість транзакцій і всі витрати. Після часткового виконання не повторювати вже успішні свопи й не обіцяти rollback фіналізованих переказів. Неліквідні/обмежені токенізовані акції явно виключати з поясненням. |
| PORTFOLIO-LIVE-TRACKING-001 | P1 | Звіряти підтверджені свопи з реальними holdings без зміни demo ledger. Виміряти latency, визначити джерела, частоту refresh і погоджений provider budget для crypto/stocks. Перевірити wallet switch/disconnect, confirmation lag, stale/error states й cleanup. P&L лише за достатньої достовірної історії; інакше N/A. Це окремий обов’язковий gate перед твердженням Track in Real Time. |
| JUPITER-TEST-RELEASE-001 | P0 | Unit/HTTP/browser fixtures для коштів, fee recipient/mint, округлення, повторів, provider 429/5xx, quote expiry, simulation failure й partial basket. Devnet E2E — лише якщо Jupiter реально підтримує потрібні маршрути. Якщо ні: окремо позначені mocks/local simulation або погоджений fork; це не VERIFIED Jupiter devnet. Без реальних mainnet-переказів; публічний запуск real-buy лише після належного gate та окремих wallet-підтверджень. |
| PROMO-PORTFOLIO-15S-001 | P4 | Після перевірки показаних можливостей зробити 15-секундний motion-graphics ролик з фактичним UI, двома типами портфоліо й чотирма кроками. Без озвучення. Точний бриф і таймінг нижче. |
| RUST-COMMERCE-ADR-001 | P5 | Необов’язковий майбутній ADR: чи потрібна власна Solana-програма на Rust для enforceable fee policy, композиції або атомарності. Оцінити CPI, аудит, підтримку й витрати за результатами TypeScript MVP. Це не залежність MVP й не автоматичний дозвіл деплоїти програму. |

## Межі MVP і тестування

- Повторно використовувати наявний wallet-adapter через ізольований TypeScript-адаптер; не проводити супутню міграцію всього Solana SDK. Сумісність версії транзакцій і гаманців перевірити під час feasibility.
- Жодних нових платних API, придбаних credits чи додаткових сервісів без погодження. Наявність free/read-only quotes не вважати доказом безкоштовного production execution.
- Simulation та read-only quote не рухають кошти. Підписання/відправлення — окремо погоджені дії користувача з явними cluster, сумою, токеном і всіма витратами. Додавання пункту до плану не є дозволом виконувати транзакції.
- Нашу комісію стягувати в рамках успішного свопа, перевіряти фактичний fee account і receipt. Не приховувати, що мережеві витрати можуть залишатися після невдалої транзакції.
- Не довіряти переданим клієнтом fee recipient, сумам або довільній серіалізованій транзакції. Серверна політика й підписувана транзакція мають відповідати показаному користувачеві quote.
- Токенізовані акції купуються як доступні токени Solana; не обіцяти придбання традиційних акцій або доступність усіх емітентів. Перевіряти реальні маршрути, token extensions і transfer restrictions.
- Фактичні wallet holdings/свопи відокремлені від demo ledger. Відображати джерело, час оновлення та pending/failed/stale стани без вигаданих цін або дохідності.
- UI — 390 і 1365 px, обидві теми, клавіатура, loading/error/empty/partial states. БД-тести лише на одноразовій local/test PostgreSQL.

## Комісія: рішення перед увімкненням

Користувач погодив 50 bps (0,5%) для всіх тарифів та authority `kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95`. Pure helper JUPITER-FEE-POLICY-001 перевірений локально; JUPITER-QUOTE-FEES-001 загалом IN_PROGRESS. Fee mint/accounts, RPC-read freshness, транзакційна перевірка та фактичний receipt ще не підтверджені. Ініціалізація on-chain fee/referral accounts може вимагати rent і підпису; не виконувати її автоматично.

За перевіреною 2026-12-27 документацією /order підтримує referralAccount/referralFee з вимогами Referral Program, а /build — platformFeeBps/feeAccount та власну збірку транзакції. Це варіанти для ADR, а не вже обраний контракт. Перевіряти response fee fields: відсутній потрібний referral token account може призвести до виконання без нашої комісії. У такому випадку MVP має повідомити про проблему й заблокувати очікуваний fee-bearing checkout.

Підтримка devnet для цільового Jupiter Swap сценарію **не підтверджена**. Доступність Jupiter Lend на devnet не доводить доступності Swap. Не підмінювати mainnet м’яті адреси devnet-адресами й не пересилати mainnet-транзакції на іншу мережу.

## Бриф промо: 15 секунд

Фактичний Token Monitor UI, premium fintech aesthetic, kinetic typography, animated charts, плавні переходи й мінімум тексту. Без voiceover; базова версія без аудіодоріжки, музика не замовлена. Перший формат — 16:9, 1080p, 30 fps (450 кадрів); вертикальна адаптація — окремо за потреби.

| Час | Кадр |
|---|---|
| 0–2 s | Дві справжні картки/таблиці: **Crypto Tokens & Tokenized Stocks**. |
| 2–5 s | **Build with an AI Skill**: короткий запит, валідований результат портфоліо. |
| 5–7 s | **Import**: вибір файлу, preview і успішне підтвердження у фактичному UI. |
| 7–10 s | **Track in Real Time**: оновлення позицій, allocation/P&L на підставі справжнього механізму refresh. Твердження про latency має відповідати виміряній поведінці; не імітувати відсутню live-функцію. |
| 10–13 s | **Buy in One Click**: реальна кнопка/quote flow; не приховувати потрібне підтвердження гаманця або показувати вигаданий успіх переказу. Для демонстраційних даних видимий Demo/test контекст. |
| 13–15 s | Логотип і **token-monitor-2.vercel.app**. |

Публікація ролика залежить від VERIFIED Skill/import, trading release gate, поточного account release та окремого PORTFOLIO-LIVE-TRACKING-001 з виміряним portfolio refresh. MARKET-001 сам по собі цього не доводить. Не використовувати вигадані баланси/прибутки як фінансові результати. Для запису — ізольований тестовий профіль, без секретів та приватних ідентифікаторів. Спершу перевірити наявні інструменти запису/анімації; зовнішню відеогенерацію з витратами не запускати без дозволу.

## Джерела й поточна база

- [Jupiter Swap overview](https://developers.jup.ag/docs/swap)
- [Order & Execute / referral fees](https://developers.jup.ag/docs/swap/order-and-execute)
- [Build / platform fee](https://developers.jup.ag/docs/swap/build)
- Поточний код: lib/tmrQuote.ts використовує read-only /swap/v2/order для subscription pricing; lib/plans.ts містить Jupiter deep links. Це не готовий buy executor з нашою комісією.
- Поточний імпорт: lib/portfolioImportFormat.ts і components/PortfolioJsonImport.tsx. Новий Skill має відповідати цим контрактам, а не створювати паралельний формат без версії.
