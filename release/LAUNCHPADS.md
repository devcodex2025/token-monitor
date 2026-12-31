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
