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
