# Launchpads · перевірки інтерфейсу

## React Bits Rubber Segment

- **Протестовано.** `git diff --cached --check`, `npm run typecheck -- --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 для кожної команди. У Chrome перевірено вибір джерел, клавіатуру, історію переходів і ширину 320 px.
- **Виконано (VERIFIED).** Вкладки Combined, New, Trending перемикають вибірки за URL. Анімація враховує налаштування зменшеного руху.
  - Локальний коміт `197aa464949b0f9fdef9aacdc4e413340b7575da`

## Логотипи пар і DEX

- **Протестовано.** `git diff --cached --check`, `npm run typecheck -- --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 для кожної команди. `node --import tsx --test tests/launchpads.test.ts` — 5/5, exit 0. `node --input-type=module` з Playwright — exit 0. Переглянуто значки токенів, SOL і Pump.fun у Chrome на 1350 px.
- **Виконано (VERIFIED).** Логотипи привʼязано до mint обох токенів і родини DEX. Для невідомих зображень використано резервні позначки. Класифікація майданчиків не змінилася.
  - Локальний коміт `cf0ce546f64c6c96468c80c2c9cf2081c840e646`

## Token graduation

- **Протестовано.** `git diff --cached --check`, `npm run typecheck -- --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 для кожної команди. `node --import tsx --test tests/launchpads.test.ts` — 6/6, exit 0. Перевірено 0, 0.05, 46.78, 100 %, завершену криву, невідомий відсоток і відсутні дані. `node --input-type=module` з Playwright — exit 0, переглянуто шкали у Chrome на 1290 px.
- **Виконано (VERIFIED).** Сегментована шкала з точним заповненням, текстовим статусом, підтримкою екранних читачів і зменшеного руху.
  - Локальний коміт `aa0da7f47a3ac83cf3b9a14fabd4f361eb496c76`

## Адаптивне зведення та таблиці

- BLOCKED під час першої збірки. `npm run build` та `npm run typecheck -- --incremental false` — exit 1, ENOSPC на диску D під час запису файлів. `git add` також не зміг записати індекс. Очищено відновлювані пакети webpack у .next/cache/webpack для повторної перевірки.

- **Протестовано.** `git diff --cached --check`, `npm run typecheck -- --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 для кожної команди. `node --import tsx --test tests/launchpads.test.ts` — 6/6, exit 0. `npm run build` з тимчасовим `config.cache = false` для webpack — exit 0, 51/51 статичних сторінок. `git diff --exit-code -- next.config.mjs` — exit 0 після відновлення конфігурації. `node --input-type=module` із локальним Next.js у production-режимі, імпортом `tests/launchpads-ui.mjs` і Playwright — exit 0, по 81 завантаженому зображенню в рядках на 1366 та 390 px.
- **Виконано (VERIFIED).** Оновлено зведення, заголовки майданчиків, таблиці та мобільну розмітку. Перевірено обидві теми й відсутність горизонтального прокручування на 320, 390, 768, 1140 і 1366 px.
  - Локальний коміт `30b662782ef84e83fcf68de6c60b6723195084e7`

## Розширення Launchpads

1. Розділити пули запуску й торгівлі, показати Raydium LaunchLab та популярні DEX.
2. Розширити вибірку до 200 пулів з окремими запитами до майданчиків.
3. Додати автоматичне оновлення раз на 60 секунд, час даних і ручне оновлення.
4. Додати фільтри ліквідності, обсягу та віку пулу.

### Класифікація майданчиків

- **Протестовано.** `git diff --cached --check`, `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` і `node --import tsx --test tests/launchpads.test.ts` (7/7) — exit 0 для кожної команди. Chrome на ширинах 320–1366 px.
- **Виконано (VERIFIED).** Пули згруповано окремо за кривими запуску та торговими DEX. Для торгових пулів замість недоступного прогресу показано відношення обсягу за добу до ліквідності.
  - Локальний коміт `4d7eba22a460a61ebe0f209eef65acbfe0e74149`

- BLOCKED під час розширення вибірки. `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` та `node --input-type=module` з Playwright — exit 1. Виявлено недоступну змінну логотипа в Pair, неявний тип сторінок і таймаут вкладки. Виправлено передавання логотипа, тип і очікування рядків після кліку.

### Вибірка пулів

- **Протестовано.** `git diff --cached --check`, `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` і `node --import tsx --test tests/launchpads.test.ts` (8/8), `node --input-type=module` з Playwright — exit 0 для кожної команди. Chrome на ширинах 320–1366 px.
- **Виконано (VERIFIED).** Combined об’єднує по дві сторінки New й Trending і десять запитів до майданчиків. Окремі вкладки отримують до десяти сторінок кожна. Перевірено 200 унікальних пулів, десять груп, Show more та Show less, частковий збій джерела й обмеження конкурентних запитів.
  - Локальний коміт `2f192379716b1a7b7c7fad3bd9b8f26648cee8c1`

- BLOCKED під час першої перевірки оновлення. `node node_modules/typescript/bin/tsc --noEmit --incremental false` — exit 1 через одночасні зміни в lib/billing.ts (TS2451). `node tests/launchpads-ui.mjs` — exit 1, таймаут Trending. `node --input-type=module` з Playwright — exit 1, сторінка оновилася достроково під час паралельних змін. Повторна перевірка без повідомлень dev-сервера про редагування коду.

- Повторна перевірка. `node node_modules/typescript/bin/tsc --noEmit --incremental false` — exit 0. `node tests/launchpads-ui.mjs` та `node --input-type=module` з Playwright — exit 1 після вимкнення WebSocket dev-сервера. Відновлено штатну роботу з’єднання.

### Оновлення Launchpads

- **Протестовано.** `git diff --cached --check`, `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` і `node --import tsx --test tests/launchpads.test.ts` (9/9), `node --input-type=module` з Playwright — exit 0 для кожної команди. Chrome на ширинах 320–1366 px.
- **Виконано (VERIFIED).** Перевірено ручний запит і автоматичний запит через 60,45 с. Час отримання даних змінився з 07:22:15 UTC на 07:23:46 UTC. Тест кешу перевіряє повторне використання свіжих результатів, запит після хвилини, час старих даних у разі помилки та строк їх придатності.
  - Локальний коміт `615e109e229ea637f2b9db3093c965ffa1a8a2ea`

- BLOCKED під час перевірки фільтрів. `node tests/launchpads-ui.mjs` — exit 1, getByLabel не знайшов поле Venue зі вкладеними групами опцій. У дереві доступності поле присутнє як combobox Venue, для тесту обрано цю роль.

### Фільтри пулів

- **Протестовано.** `git diff --cached --check`, `node --import tsx --test tests/launchpads.test.ts` (10/10), `node node_modules/typescript/bin/tsc --noEmit --incremental false` та `node tests/launchpads-ui.mjs` — exit 0 кожна. Перевірено межі фільтрів, відсутні виміри, перерахунок суми та кількості, порожній результат, збереження після Refresh і скидання. Chrome, 320–1366 px, дві теми. `node --input-type=module` з Playwright — exit 0. У Combined завантажено 200 пулів у 10 групах. Вибір Raydium і мінімальної ліквідності $1000 показав 17 пулів, Reset відновив вибірку. Оглянуто розмітку на ширинах 390 і 1366 px, помилок у браузері не виявлено.
- **Виконано (VERIFIED).** Додано вибір групи або окремого майданчика, мінімальну ліквідність та обсяг за 24 години в USD, максимальний вік пулу й скидання. Зведення та суми синхронізовані з результатами фільтрації.
  - Локальний коміт `35501d23737bd6a5363eef5604aa12ecf7915dbe`

### Розділення Launchpads та Liquidity Pools

- BLOCKED під час перевірки. Перша загальна перевірка TypeScript — exit 1 через TS2367 у паралельних змінах components/PlanCheckout.tsx. Повторний запуск після оновлення цього файлу пройшов.
- **Протестовано.** `git diff --cached --check` для файлів пункту, `node --import tsx --test tests/launchpads.test.ts` (10/10), `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 кожна. Перевірено обидва маршрути, перехід із меню, фільтрацію Raydium, відсутність чужих груп, адаптивність від 320 до 1366 px.
- **Виконано (VERIFIED).** Розділення Launchpads та Liquidity Pools.
  - Локальний коміт c134d872aacd4fcb3d891ddfe76935bbe3aba0f6

### Вибірка до 500 пулів запуску

- **Протестовано.** `git diff --cached --check` для файлів пункту, `node --import tsx --test tests/launchpads.test.ts` (10/10), `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 кожна. На локальному сервері Chrome отримав 500 записів Combined. Перевірено окремі ключі кешу для сторінок, дедуплікацію, ліміт у 200 для торгових пулів та обробку часткового збою.
- **Виконано (VERIFIED).** Вибірка до 500 пулів запуску.
  - Локальний коміт c324c9a0b11e3a96a276eeba98f748d018772e3a

### Сортування загальної таблиці за всіма майданчиками

- **Протестовано.** `git diff --cached --check` для файлів пункту, `node --import tsx --test tests/launchpads.test.ts` (11/11), `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 кожна. Тести охоплюють коректний порядок в обох напрямках, порожні значення в кінці, нулі, однакові виміри, завершені запуски та керування з мобільного пристрою.
- **Виконано (VERIFIED).** Сортування загальної таблиці за всіма майданчиками.
  - Локальний коміт f34af540317168366dceff0f96a44bf3a09c7a5d

### Пагінація Launchpads і Liquidity Pools

- **Протестовано.** `git diff --cached --check` для файлів пункту, `node --import tsx --test tests/launchpads.test.ts` (12/12), `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node tests/launchpads-ui.mjs` — exit 0 кожна. Chrome перевірив відсутність повторів на сусідніх сторінках, першу та останню сторінки, зміну розміру, збереження позиції після Refresh, скидання після зміни фільтра чи сортування. `node --input-type=module` з Playwright — exit 0, перевірено знімки обох маршрутів, на Launchpads 500 пулів та на Liquidity Pools 168 із 7 DEX.
- **Виконано (VERIFIED).** Пагінація Launchpads і Liquidity Pools.
  - Локальний коміт d5b4dd3bd9cad83ee9e80d003ec3c1d3d3f48f80

### Перевірка ізольованої версії для origin/main

- **Протестовано.** `git diff --check origin/main HEAD`, `git diff --exit-code 594522e HEAD -- $paths` для 17 файлів, `node --import tsx --test tests/launchpads.test.ts` (12/12), `node node_modules/typescript/bin/tsc --noEmit --incremental false` та `node -e` з перевіркою версії і дев’яти імпортів Lucide — exit 0 кожна.
- **Виконано (VERIFIED).** До ізольованої версії ввійшли залежність Lucide `bdc2db5`, класифікація `688b882`, вибірка `056c728`, оновлення `4223aa2`, фільтри `a7cf16d`, поділ сторінок `e6e251c`, ліміт 500 `74882ce`, сортування `2ca673d` та пагінація `4641e72`.
