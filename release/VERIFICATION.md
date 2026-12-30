# Release verification snapshot

Recorded 2026-12-26 UTC. Reviewed application **ab2f1c6**, high dependency remediation after493fb94/1e47582. The original checkout remains on main at `6b422f0`; existing untracked work is preserved. This report supersedes earlier incomplete-build and dependency checkpoints; failed commands remain in external state and Git history.

## Release status

| Priority | Verified | Blocked | Running |
|---|---:|---:|---:|
| P0 | 9 | 0 | 0 |
| P1 | 6 | 1 | 0 |
| P2 | 6 | 2 | 0 |
| P3 | 3 | 0 | 0 |
| P4 | 6 | 2 | 0 |
| P5 | 0 | 1 | 0 |
| Total | 30 | 6 | 0 |

The verified pilot is tracked separately. **Production-readiness decision: HOLD.** Conditional production push/deployment authorization is retained; no repeat approval is needed after the remaining gates pass. Production is unchanged at `6b422f0`, deployment `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`. The release service is disabled and stopped for this HOLD, and its checkpoint is persisted. Re-enable supervision after resolving blockers and deliberately clearing the pause.

## Current candidate evidence

| Task | Verified evidence |
|---|---|
| `SECURITY-DEPS-001` | Production audit changed from 3 critical / 41 high to **0 critical / 31 high / 68 moderate / 12 low**. Actual audit exit1 is retained because findings remain. No suppression or forced downgrade. Independent read-only Sol review approved before commit. See [dependency details](SECURITY_DEPENDENCIES.md). |
| `SECURITY-HIGH-001` | Current installed graph is **0 critical / 0 high / 20 moderate / 0 low**. Same Phantom/Solflare behavior with direct packages, compatible transitive patches, and an independently implemented local unsigned-conversion replacement for unpatched native bigint-buffer. All30 gate commands,148 Monitor browser cases,6conversion tests,browser bundle and standalone billing-route proof pass. Independent Sol approval before commit. |
| `RELEASE-GATE-002` | All **30 commands** exit0: logic and disposable PostgreSQL, TypeScript, Next16 production build, **109 routes**, physical standalone/sharp checks, 16 mocked billing/pricing browser cases, actual local wallet sessions and ownership, Radar/browser, and 11 offline runner tests. All **148 Monitor browser cases** pass at390/1365px in both themes. |
| `MONITOR-HISTORY-QUOTA-001` | Task `dd2fbc6`, integrated `bc77477`: distributed atomic PostgreSQL reservations, rolling31day budget, rolling24h account cap, bounded concurrency and one shared raw page. Restricted-role concurrency, unavailable storage, forced release failure and provider fixtures pass. Independent Sol review approved. |
| `MONITOR-QUOTA-UI-001` | Task `0c14876`, integrated `0cd1bfc`: baseline failure reproduced, terminal denials stop retrying, transient limits respect cooldown and Stop. Independent Terra reviewed frozen files. Current Next16 production build passes all148 browser cases. |
| `HELIUS-FREE-001` | Task `0010d67`, integrated `14514f8`: selected shared history mode avoids unsupported enhanced subscription before creating a socket/timer/listener. Access, cleanup, history and TypeScript pass; independent Sol review approved. |
| `STREAM-CLEANUP-001` | Task `32efc8e`, integrated `ba56e2c`: six reproduced lifecycle defects pass after correction. Reader/body cancellation, abort races and late callbacks release resources. Continuous live delivery is not certified. |
| Earlier requirements | Authentication, isolation, mocked payments, membership expiry/import limits, provider failures, portfolio/watchlist ownership, alert cooldown, append-only signals, quote freshness, UI routes, runner pilot/restart/lock/quota pauses and production read-only smoke remain recorded in external state/report with actual commands and exits. |

The user approved Helius **Free**, with **900,000 credits/month** for shared Monitor history, conservatively over rolling31days; account default is3,000 credits/rolling24h. No upgrade, credit purchase or additional service was used. Reservations can consume allowance when requests fail; this ledger covers Monitor only. Provider fencing against arbitrary process suspension is not claimed. Own keys and explicitly enabled enhanced transport are outside the selected shared Free policy.

## Protected preview

Reviewed product source was pushed only to `preview-auth`, commit **11308ad**, deployment **dpl_8uJxTyAnR4MdkXu5USXkriSUowHJ**, **READY**. Application/test/vendor paths match localab2f1c6; the preview-only Vercel build guard is preserved. Origin: `https://token-monitor-2-83p7h4zt4-starforce-digital.vercel.app`. Checkout is disabled; database is isolated project `pyqvwryeucvjcbfmczyd`. Preview-only settings are900000/3000/history. Production configuration/database are unchanged.

Actual hosted wallet challenge/signature/session checks verified history POST and SSE for anonymous401, Free403, Standard/Premium/grant missing-key response, expired/downgraded403 and removed user401. SSE HTTP200 with `needsApiKey` means provider unavailability, not live data. Preview intentionally has no Helius key; no market calls were made. All temporary users/orders/grants/nonces, including the interrupted probe, have remaining counts **zero**. Temporary preview access was revoked. Interactive Google sign-in was verified on an earlier preview and **was not repeated on Next16**.

Hosted quota exhaustion/admission is **not exercised** by missing-key responses, which precede quota admission. Disposable local PostgreSQL quota tests and preview RLS/runtime permissions are separate passing evidence. `PREVIEW-004` remains BLOCKED for the hosted check.

## Open gates

| Task | Remaining evidence |
|---|---|
| `MARKET-001` | Full real-provider acceptance of the current history-mode candidate. Historical production history/browser checks succeeded; enhanced subscription failed on Free and is no longer selected. |
| `MONITOR-QUOTA-001` | Full provider acceptance and hosted quota exercise. Local server/UI children are VERIFIED. Enhanced shared WebSocket controls are outside the selected Free policy. |
| `PREVIEW-004` | Hosted quota exhaustion/admission. Source/build, protection, session/access, disabled checkout, configuration, migration/runtime permissions and cleanup are evidenced. |
| `SIGNAL-002` | Seven-day collection with approved provider and continuously running worker. |
| `PREVIEW-001` | Conversion-event receipt, monitoring alert delivery and full rollback/authentication rehearsal. Earlier API/alias rollback was exercised; interactive Google during the switch was not repeated. |
| `DEPENDENCIES-001` | Validated issuance cohorts, holder feeds, licensed benchmarks, external delivery and AI dependencies. |

Next recommended work: complete isolated hosted quota verification and provider-backed acceptance. High dependencies are resolved in the candidate. Twenty moderate findings and long-running/operational observations remain separate work; production readiness is still HOLD.

## Evidence, usage and rollback

External directory: `D:/Projects/TokenMonitor-release-state`. Current authoritative evidence: state.json, report.md, high-deps-verification.json, high-final-gate.json, high-preview-deployment.json, hosted-high-monitor-probe.json, high-checkpoint-summary.json and command logs. Earlier security-final-gate.json, security-deps-final-audit.json, security-remaining-high.json and security-preview-deployment.json retain historical critical-remediation snapshots. preview-quota-migration.json records the isolated migration/runtime permissions. Failed installation/compatibility/build attempts remain. Committed source bindings and original working hashes are preserved; tests usedNode22.24.0 throughout.

Sol implemented/reviewed dependency migration; earlier Terra reviewed UI and Luna handled triage. Token usage was not exposed and is not estimated. Astra was not used. No model API key was used.

Before rollout, reread production deployment and billing configuration. Apply reviewed compatible migrations; preserve payment/entitlement data. On failure restore the recorded known-good deployment, run read-only smoke and reconcile paid access. Pausing checkout requires a verified deployment with checkout disabled; an environment edit does not change an existing build. Old production dependency risk remains until a safe patched release is deployed. See [operations](OPERATIONS.md).

## План відновлення покупки в один клік

- **Виконано (VERIFIED), діагностика й повторна перевірка.** Checkout розрізняє помилку RPC, іншу мережу, відсутній або некоректний рахунок комісії. Кнопка повторної перевірки зберігає введений бюджет і групу активів. Локальний коміт `b77bf48845bf978192787fcb5958d15d9815b3b2`.
  - **Протестовано.** `node node_modules/tsx/dist/cli.mjs --test tests/portfolioSwap.test.ts tests/verify_jupiter_fee_policy.ts tests/verify_jupiter_build_request.ts` — 15/15, exit 0. `npm run typecheck -- --incremental false` — exit 0. `git diff --check -- components/PortfolioCheckout.tsx lib/portfolioSwap.ts tests/portfolioSwap.test.ts tests/saved-buy.mjs tests/workspace-intro.mjs` — exit 0.
  - **Протестовано.** `TM_URL=http://localhost:3197 node tests/saved-buy.mjs` — exit 0. Браузер відтворив HTTP 403 і після повторної перевірки показав відсутність рахунку. Окремий запуск `node --input-type=module -e …` із Playwright та імпортом з пам’яті перевірив той самий контроль і повторну перевірку на головній — exit 0.
- **BLOCKED, повний браузерний сценарій екскурсії.** `TM_URL=http://localhost:3197 node tests/workspace-intro.mjs` — exit 1. Chrome скасував завантаження `SKILL.md` до сценарію checkout. Перший запуск із диска C зупинився раніше через `ENOSPC` під час компіляції. Ізольована збірка на D повернула HTTP 200 для `/` і `/account/buy?portfolio=crypto`.
- **BLOCKED, купівля в mainnet.** Публічний RPC повернув HTTP 403. Helius підтвердив mainnet, `getAccountInfo` повернув `null` для `H6gj9yptxVDHujdSCgXfMbJ99eUDEWqSh9ynNHVW3uL1`, а `getTokenAccountsByOwner` повернув порожній список для USDC. `getMinimumBalanceForRentExemption`, `getFeeForMessage` і непідписаний `simulateTransaction` для створення тільки USDC ATA пройшли, exit 0. Rent 754475 lamports, мережева комісія 5000 lamports, `err: null`, 13417 CU, слот 487547212. Для завершення потрібні підпис платника та підтвердження створення рахунку в mainnet, доступний браузерний RPC і повторна перевірка checkout.

### Підключення Helius до checkout

- **Виконано (VERIFIED).** Checkout використовує наявний серверний `HELIUS_API_KEY` через `/api/portfolio-checkout/rpc` для перевірки рахунку, підготовки, симуляції, надсилання підписаної транзакції та підтвердження. Локальний коміт `b13663d896b56bab48b932914d5bb8e07db422e4`.
  - **Протестовано.** `node node_modules/tsx/dist/cli.mjs --test tests/portfolioCheckoutRpc.test.ts tests/portfolioSwap.test.ts tests/verify_jupiter_fee_policy.ts tests/verify_jupiter_build_request.ts` — 17/17, exit 0. Початковий запуск — exit 1 через відсутнє поле `logs` у fixture симуляції. `npm run typecheck -- --incremental false` та `git diff --check` — exit 0.
  - **Протестовано.** `TM_URL=http://localhost:3197 node tests/saved-buy.mjs` та `TM_URL=http://localhost:3197 node tests/workspace-intro.mjs` — exit 0. Перший запуск `saved-buy.mjs` — exit 1 через тайм-аут очікування RPC-повідомлення під час запуску сервера. Повторний сценарій підтвердив HTTP 503 і перехід до відсутнього рахунку після повторної перевірки.
  - **Протестовано.** `node --env-file=.env.local --import tsx --input-type=module -e …` викликав маршрут через Solana SDK з наявним ключем Helius, exit 0. `getGenesisHash` підтвердив Solana mainnet, `checkPortfolioAvailability` повернув `fee-account-missing`.
- **BLOCKED, купівля в mainnet.** Підключення Helius працює локально. Рахунок комісії USDC ще потрібно створити та підтвердити в mainnet. Реальну покупку не виконували.

### Створення рахунку комісії під час першої покупки

- **Виконано (VERIFIED).** Відсутній USDC ATA платформи створюється ідемпотентною інструкцією перед обміном у тій самій транзакції. Checkout показує одноразовий внесок у SOL до підпису та перевіряє симуляцію, витрати SOL і надходження 0,5% комісії у USDC. Наступні угоди використовують створений рахунок. Локальний коміт `2b5b2d7d86490fef1ff7eee62b8021f3578ffe4a`.
  - **Протестовано.** `node node_modules/tsx/dist/cli.mjs --test tests/portfolioCheckoutRpc.test.ts tests/portfolioSwap.test.ts tests/verify_jupiter_build_request.ts tests/verify_jupiter_fee_policy.ts` — 18/18, exit 0. `npm run typecheck -- --incremental false` і `git diff --check` — exit 0.
  - **Протестовано.** `TM_URL=http://localhost:3197 node tests/saved-buy.mjs` та `TM_URL=http://localhost:3197 node tests/workspace-intro.mjs` — exit 0. Перший запуск екскурсії — exit 1 через скасоване Chrome завантаження `SKILL.md`. Окремий Playwright-запуск `node --input-type=module -e …` з імпортом з пам’яті — exit 0, відсутній рахунок більше не блокує підключення гаманця.
  - **Протестовано в mainnet без підпису.** `node --input-type=module -e …` перевірив Jupiter `/swap/v2/build` для GOOGLx і MSFTx, exit 0. Обидві відповіді HTTP 200 містили заданий рахунок комісії. `node --env-file=<локальний .env.local> --import tsx ./live-atomic-check.mjs` підготував і симулював через Helius непідписану покупку GOOGLx на 10 USDC, exit 0. Повторний запуск `node --env-file=<локальний .env.local> --import tsx --input-type=module` з групою GOOGLx і MSFTx 50/50 — exit 0. В обох симуляціях рахунок був відсутній до виконання, rent становив 754475 lamports, зарахування комісії — 50000 базових одиниць USDC. Загальні витрати SOL у симуляціях становили 760875 і 2341925 lamports відповідно. Початкові спроби знайти фінансований приклад для непідписаної симуляції повернули exit 1 через обмеження `getTokenLargestAccounts`, відсутність придатного гаманця у першій вибірці та старий `maxSupportedTransactionVersion`. Перший фактичний підпис і надсилання виконає покупець у своєму гаманці.

### Повторний запит маршруту Jupiter

- **Виконано (VERIFIED).** Checkout повторно запитує маршрут з `maxAccounts=32`, якщо компактний маршрут з `maxAccounts=24` відсутній або не проходить локальну перевірку інструкції. Сума, комісія і правила перевірки лишаються тими самими. Підказка зменшити групу прив’язана до ліміту транзакції, а повідомлення про відсутній маршрут вказує актив. Локальний коміт `d14aabfa4d2c25dffc6c27fc53c543518c3557dd`.
  - **Протестовано.** `node node_modules/tsx/dist/cli.mjs --test tests/portfolioCheckoutRpc.test.ts tests/portfolioSwap.test.ts tests/verify_jupiter_build_request.ts tests/verify_jupiter_build_quote.ts tests/verify_jupiter_fee_policy.ts` — 27/27, exit 0. `npm run typecheck -- --incremental false` і `git diff --check` — exit 0. `TM_URL=http://localhost:3197 node tests/saved-buy.mjs` та `TM_URL=http://localhost:3197 node tests/workspace-intro.mjs` — exit 0.
  - **Протестовано в mainnet без підпису.** `node --import tsx --input-type=module -e …` для 9509 базових одиниць USDC і GOOGLx відтворив відхилення маршруту Manifest з лімітом 24 і прийняття маршруту Whirlpool з лімітом 32. `node --env-file=<локальний .env.local> --import tsx ./live-compact-route-check.mjs` — exit 0. Для відтворюваності проба запросила Manifest у першому запиті. Checkout відхилив його й успішно перевірив та симулював наступний маршрут Whirlpool через Helius. Купівля на 0,009509 USDC, комісія 47 базових одиниць USDC і витрати 1551400 lamports. Дві попередні спроби симуляції — exit 1 через невідповідність зміни балансу SOL. У фінальній пробі підтверджені баланс і симуляція збіглися у слоті 487625708. Підпис та надсилання не виконувались.

### Анімація іконок Workspace

- **Протестовано.** `$env:TM_URL='http://127.0.0.1:3199'; node tests/workspace-icons.mjs` — exit 0. Chrome порівняв кадри кожної з шести іконок за ширини 1280 px у помаранчевій темі та 390 px у стандартній. У режимі `prefers-reduced-motion: reduce` усі шість залишаються статичними. `npm run typecheck -- --incremental false` та `git diff --cached --check` — exit 0.
  - `node --input-type=module` із Playwright для перевірки макета за ширини 320, 851, 1024 і 1151 px — exit 0. Окремий запуск із Sharp для GIF на тестових даних зі скриншота — 160 кадрів, exit 0. Через брак місця на C браузер і кеш збірки працювали на E. Перша копія на E повернула HTTP 500 через шляхи залежностей між дисками. Після перенесення тестового проєкту на D та підключення залежностей для кешу — HTTP 200. Хеші обох файлів застосунку звірені з робочою копією через `Get-FileHash`, exit 0.
- **Виконано (VERIFIED).** Стрілка графіка піднімається, сигнал пульсує, промінь радара обертається, зірка ширяє, картки з гаманця висуваються, дзвіночок похитується. Використано наявне зображення без додаткових запитів. Локальний коміт `40a5ba0bc4e14866ba574b1ed40d2a665145f2a7`.

### Цикл карток у Portfolios

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. Перевірено кількість видимих карток 0 → 1 → 2 → 1 → 0 → 1. Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** У гаманець по черзі опускаються дві картки, потім вони по одній виходять. Корпус гаманця залишається нерухомим.
  - Локальний коміт `b534141894684d3cf40b99c8cdf7b5b7be269d64`.

### Послідовна анімація Dashboard

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. Перевірено нерухомість стрілки та черговість трьох стовпчиків у восьми кадрах. `node --input-type=module` із Playwright і Sharp — exit 0, GIF 976 × 396, 480 кадрів. Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** Стовпчики ростуть і зменшуються зліва направо з інтервалом 0,5 с. Стрілка й основа графіка залишаються на місці.
  - Локальний коміт `cd998e895136368843ae98595129e1e0f321f31f`.

### Картки залишаються видимими у гаманці

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. У 16 точках перевірено видимість обох карток і положення відносно краю гаманця, перевірено черговість підйому та повтор циклу. `node --input-type=module` із Playwright та Sharp — exit 0, GIF 322 × 196, 72 кадри. Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** Обидві картки залишаються у гаманці та по черзі трохи піднімаються й опускаються без зміни нахилу й прозорості. Цикл триває 3,6 с.
  - Локальний коміт `6860f820f6d33c7223c930af62d536c2ad255124`.

### Синхронізація стрілки Dashboard зі стовпчиками

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. Перевірено напрямок руху стрілки та послідовність стовпчиків у восьми точках двох циклів. `node --input-type=module` з Playwright та Sharp — перша перевірка GIF, exit 1 через об’єднання однакових кадрів. Експорт зі збереженням кожного кадру та явною тривалістю — exit 0, 80 кадрів, разом 4000 мс. Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** Стрілка плавно піднімається й опускається в одному чотирисекундному циклі зі стовпчиками. Основа залишається нерухомою.
  - Локальний коміт `389d9f9c2f29b912dc04cc1d115bf11fbb076592`.

### Усунення мерехтіння в Dashboard

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. До виправлення та сама команда повернула exit 1 з `Unexpected stripe under the Dashboard arrow`. Після виправлення `node --input-type=module` з Playwright та Sharp перевірив цикл тривалістю 4000 мс, exit 0. У 29 кадрах з опущеним середнім стовпчиком максимальна різниця яскравості в проміжку дорівнює 2 за порогу 20. Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** Вимкнено повторне накладання screen на стрілці. Рух стрілки та стовпчиків збережено.
  - Локальний коміт `cbb14cb21d97e3404c422c0df0b0490e81d1d844`.

### Орбіта зірки Watchlist

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. Перевірено синхронність крапок і ліній, почергове світіння та повтор циклу через 7,2 с. `node --input-type=module` з Playwright і Sharp — exit 0, переглянуто по вісім кадрів у двох темах. Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** Дві крапки зі світловими слідами рухаються по орбіті за зіркою. Два відблиски плавно змінюють яскравість по черзі.
  - Локальний коміт `88ed4f14efd2a89ed62e3bc63dda2aa1bc0ec506`.

### Хвилі біля дзвоника Alerts

- **Протестовано.** `$env:TM_URL='http://localhost:3187'; node tests/workspace-icons.mjs` — exit 0. Перевірено збільшення обох пар дужок, зміну яскравості та повтор через 2,4 с. `node --input-type=module` з Playwright та Sharp — exit 0, перевірено по вісім кадрів в обох темах та GIF з обома картками на 144 кадри (7200 мс). Chrome, 1280 px у помаранчевій темі та 390 px у стандартній, зі звичайним і зменшеним рухом. `npm run typecheck -- --incremental false` і `git diff --check -- app/Workspace.tsx app/workspace.css tests/workspace-icons.mjs` — exit 0.
- **Виконано (VERIFIED).** Дужки попарно розходяться від дзвоника й плавно згасають. Анімація триває і між похитуваннями дзвоника.
  - Локальний коміт `36928176fb904c61a9232ce541635ecf339635e8`.
