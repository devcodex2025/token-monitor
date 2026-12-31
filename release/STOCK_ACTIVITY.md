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
