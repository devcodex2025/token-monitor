# План перевірки активності на головній

## Віджет Community activity

**Протестовано** на локальній PostgreSQL і в Chrome. Перевірки Solana використовують тестові відповіді RPC без реальних платежів.

| Команда | Результат | Код завершення |
| --- | --- | --- |
| `python release/local_postgres.py node --import tsx tests/verify_stock_activity.ts` | Перевірено обидва типи маршрутів обміну, відхилення невдалих покупок, фільтр перевірених акцій, групування без ідентифікаторів і сум, скидання портфеля, часові межі та кеш | 0 |
| `node --import tsx --test tests/portfolioSwap.test.ts tests/portfolioCheckoutRpc.test.ts` | 6 із 6 тестів пройдено | 0 |
| `npm run typecheck -- --incremental false` | Без помилок TypeScript | 0 |
| `$env:ACTIVITY_PREVIEW='scratch/activity-preview-'; node tests/verify_stock_activity_browser.mjs http://localhost:3187` | Chrome, 320 / 390 / 768 / 1440 px. Перевірено розгортання тикерів і стрічки, автооновлення через хвилину, помилку мережі й порожню стрічку на тестових даних | 0 |
| `git diff --cached --check -- app/Workspace.tsx app/api/stock-activity/route.ts components/CommunityActivity.module.css components/CommunityActivity.tsx lib/stockActivity.ts tests/verify_stock_activity.ts tests/verify_stock_activity_browser.mjs` | Без помилок форматування | 0 |

**Виконано (VERIFIED)**. Під вступним блоком відображаються три останні групи дій із можливістю розгорнути до 12 за 30 днів. Події згруповані за хвилиною і типом дії. Покупки в Solana беруться з останніх десяти транзакцій рахунку комісій через Helius. У разі недоступності RPC залишаються операції навчальних портфелів і списків спостереження.

Локальний коміт реалізації `367643d721d6716d2d1a0ce027000d7f34c036e8`.

## Зникаючі сповіщення та перехід від прикладів до реальних подій

- BLOCKED під час першої перевірки. `node node_modules/typescript/bin/tsc --noEmit --incremental false` завершився з кодом 1. TS2345 у CommunityActivity.tsx через невизначений тип часу для прикладу.
- BLOCKED при повторній перевірці. Після розділення прикладів і подій черги `node node_modules/typescript/bin/tsc --noEmit --incremental false` завершився з кодом 1 лише через TS2367 у сторонніх паралельних змінах components/PlanCheckout.tsx, рядок 296.
- Повторний запуск тієї самої команди в робочому дереві дав код 1 (TS2367 у PlanCheckout.tsx, рядок 301). Перша ізольована перевірка цією командою на копії `c6e93df` дала код 2 (TS2307 у PortfolioJsonImport.tsx). До тестової копії додано пропущені файли `public/examples` з того самого коміту.

**Протестовано** після виправлення типізації та завершення паралельного редагування умови у PlanCheckout.tsx.

| Команда | Результат | Код завершення |
| --- | --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Пройдено на копії `c6e93df` зі змінами віджета та повторно в робочому дереві | 0, 0 |
| `$env:ACTIVITY_PREVIEW='scratch/activity-toast-'; node tests/verify_stock_activity_browser.mjs http://localhost:3187` | Chrome, 320 / 390 / 768 / 1440 px. Перевірено появу та зникнення, зменшений рух, зміну прикладів, чергу подій, відсутність повторів, помилку API, перезавантаження, фокус і вимкнення до кінця сеансу. Відповіді API змодельовано в браузері | 0 |
| `git diff --cached --check -- components/CommunityActivity.tsx components/CommunityActivity.module.css tests/verify_stock_activity_browser.mjs` | Без помилок форматування | 0 |

**Виконано (VERIFIED)**. Замість постійного списку на головній з’являється по одній картці на 6 секунд з паузою 8 секунд. Перший приклад у новому браузері позначений Demo. Після першої непорожньої відповіді API браузер запам’ятовує перехід на реальну активність. Приклади не містять часу та не записуються до бази.

Локальний коміт реалізації `51d158d3024ab0cb4a8e432573d5b8124ca70d4a`.

## Імена й нікнейми в прикладах сповіщень

**Протестовано** в Chrome та TypeScript.

| Команда | Результат | Код завершення |
| --- | --- | --- |
| `$env:ACTIVITY_PREVIEW='scratch/activity-sample-'; node tests/verify_stock_activity_browser.mjs http://localhost:3187` | Chrome, 320 / 390 / 768 / 1440 px. Перевірено зміну імен та нікнеймів, відсутність бейджа Demo та перехід на анонімні події за змодельованою відповіддю API | 0 |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Помилок немає | 0 |
| `git diff --check -- components/CommunityActivity.tsx components/CommunityActivity.module.css tests/verify_stock_activity_browser.mjs` | Без помилок форматування | 0 |

**Виконано (VERIFIED)**. Шість прикладів із вигаданими іменами й нікнеймами мають заголовок Sample activity. Для подій API збережено Community activity, час та анонімність.

Локальний коміт реалізації `305c7588e98c2882e8e6226f8720ebacfab089d7`.

## Сповіщення лише про актуальні дії користувачів

**Протестовано** на локальній PostgreSQL і в Chrome. Для перевірки Solana використано тестові відповіді RPC, у браузері змодельовано відповіді API.

| Команда | Результат | Код завершення |
| --- | --- | --- |
| `$env:ACTIVITY_PREVIEW='scratch/activity-live-'; node tests/verify_stock_activity_browser.mjs http://localhost:3187` | Chrome, 320 / 390 / 768 / 1440 px. Порожня відповідь, давні події та недоступний API не показують картки. Нові дії відображаються анонімно й не повторюються після перезавантаження. Перевірено анімації, фокус і вимкнення | 0 |
| `python release/local_postgres.py node --import tsx tests/verify_stock_activity.ts` | Перевірено групування, анонімність, скидання портфеля, списки спостереження, підтверджені покупки та відхилення невдалих транзакцій | 0 |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Помилок немає | 0 |
| `git diff --check -- components/CommunityActivity.tsx components/CommunityActivity.module.css tests/verify_stock_activity_browser.mjs` | Без помилок форматування | 0 |

**Виконано (VERIFIED)**. Вилучено приклади, вигадані імена та перемикач режимів. Віджет показує лише групи подій API за останні п’ять хвилин. Вкладка запам’ятовує тип дії й хвилину, щоб не повторювати сповіщення.

Локальний коміт реалізації `7244dd0bb520642fa65157183bf34214c27ae32a`.
