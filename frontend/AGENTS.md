# frontend — React 18 + MUI 5 + Vite

Загальні правила — у [../AGENTS.md](../AGENTS.md). Тут лише те, що стосується фронтенду.

## Де що

| Шлях | Що там |
|---|---|
| `src/theme.ts` | палітри світлої й темної тем, `tokens` (CSS-змінні), `motion` (тривалості, крива), шкала `type` (28/20/16/14/13/12 px) і `radius` (`"6px"`/`"12px"`/`"999px"`, рядки: число в `sx` множиться); кольори, тривалості, розміри шрифту й кути беремо звідси, не літералами — ESLint забороняє інші ([046](../docs/specs/046-design-review-refresh/spec.md)) ([ADR-0015](../docs/decisions/0015-theme-tokens-as-css-variables.md)) |
| `src/contexts/themeMode.context.tsx` | вибір теми (System / Light / Dark), ⇧D, `useTokens()` — справжні кольори для canvas і бібліотек з inline-стилями |
| `src/components/BrandMark.tsx` | знак «Гніздо» і словесний знак; favicon — `public/favicon.svg`, PNG — `scripts/render-favicon.mjs` |
| `src/components/motion/` | `useCountUp`, `staggered(i)` (каскад), `GrowFromPointer` (діалоги ростуть з точки кліку), `SlidingToggleGroup` (замість `ToggleButtonGroup`: підсвітка переїжджає), `useEnterOnChange` (поява нового екрана й вмісту вкладки збірки, вбік за вкладкою) |
| `src/pages/ProjectSettingsPage.tsx` | налаштування проєкту окремою сторінкою; розділи — у `components/ProjectForm/` |
| `src/i18n/` | мови інтерфейсу: словники `en.ts`/`uk.ts`, `useT()`, перемикач EN/UK у меню акаунта бічного меню (`components/AccountMenu.tsx`) |
| `src/constants/brand.ts` | назва продукту (Vision) і слоган — лише тут |
| `src/components/TestDetailsDialog/` | ревю скриншота: `InsightsPanel` (доступність, зміни), `JiraBugDialog`, `ReportBugDialog` і `BugEvidence` (баг із порівняння, [025](../docs/specs/025-bug-from-comparison/spec.md)), `DeviceStrip`; вибір елементів: `ElementPopover` (один; режим «Нестабільний текст», [033](../docs/specs/033-variable-text/spec.md), шматки й вирази — `_helpers/variableText.helper.ts`), `SelectionPanel` (2–3, [028](../docs/specs/028-several-elements/spec.md)), спільні дії й клавіші — `ElementActions` |
| `src/components/TestDetailsDialog/ElementsTab.tsx`, `src/pages/InspectorPage.tsx` | UI-дерево поруч зі знімком ([062](../docs/specs/062-ui-tree-inspector/spec.md), [063](../docs/specs/063-readable-ui-tree/spec.md)): обгортки сховані, іконки видів — `KindIcon`, висота дерева — `vision.treeHeight`; третя вкладка панелі порівняння й сторінка `/inspect/:testRunId?tree=…&node=…`; дерево вантажить `useInspectorTrees` лише на вкладці, рядки, фільтри, вузол під точкою, рамки й адреси — `_helpers/treeInspector.helper.ts`; назад у порівняння — `?panel=elements&tree=…&node=…` |
| `src/components/BaselineTrees/`, `src/pages/BaselineTreesPage.tsx` | дерева двох версій в історії еталона, лише для перегляду ([081](../docs/specs/081-baseline-history-tree/spec.md)): `BaselineTreePair` (знімок `TreeScreen` і `ElementsTab viewOnly` на кожну версію, вибір за ключем елемента, `PairNodeCard` двома колонками), `useBaselineTrees` (ліниве завантаження); адреси й зіставлення — `_helpers/baselineTrees.helper.ts`; історія тримає `?baseline=…&view=tree&node=…`, на весь екран — `/variations/details/:id/trees` |
| `src/components/BaselineTransfer/`, `src/pages/BaselineTransferPage.tsx` | перенос еталонів між гілками ([083](../docs/specs/083-baseline-transfer-between-branches/spec.md)): `/variations/:projectId/transfer?from=…&to=…`, `BranchPicker` (пошук, «Мої», «Останні 30 днів»), `ConflictDialog` (база, ціль, джерело), `TransferSummary`; вибір, рішення, частини по 25 — `_helpers/baselineTransfer.helper.ts`; підказка в огляді збірки — `BuildOverview/TransferHint.tsx` |
| `src/components/ProjectForm/` | налаштування проєкту, зокрема `A11yRulesSettings` (норми й увімкнені правила доступності, [026](../docs/specs/026-a11y-rules-settings/spec.md)) і `AllowedDevicesSettings` (дозволені пристрої, [029](../docs/specs/029-allowed-devices/spec.md)) |
| `src/components/BuildOverview/` | вкладка Overview збірки (одна таблиця перевірок, групи фіч; `BuildDevices` — пристрої в шапці збірки, [048](../docs/specs/048-overview-checks-table/spec.md)); `useBuildGroups` — групи змін для огляду й черг ([031](../docs/specs/031-build-overview/spec.md)) |
| `src/components/DeviceTags.tsx` | пристрій сірими тегами, модель першою, далі ОС, назва в підказці; `dense` для вузьких місць, `print` для звіту ([037](../docs/specs/037-device-as-tags/spec.md)). Новий показ пристрою — лише через нього |
| `src/components/SummaryParts.tsx` | плитки, картки й рядки таблиць огляду збірки; ними ж зібрано Accessibility (`A11ySummary`). Шапки MUI-таблиць і DataGrid, картки й їхні заголовки під них підігнані в `theme.ts`, тож нова таблиця виглядає так само без власних стилів |
| `src/_helpers/reviewQueue.helper.ts` | черги рев'ю: ключ у адресі (`queue`), порядок, пропуск вирішених, наступна черга; у порівнянні — `QueueDone` (заголовок без черги, [047](../docs/specs/047-overview-and-review-header/spec.md)); рішення, що закриває чергу, оголошує картка, а не сповіщення (`queueEnd.context.ts`, `closesQueue`, [064](../docs/specs/064-quiet-queue-end/spec.md)). Клавіші в інтерфейсі не підписуємо |
| `src/components/BuildReport/`, `src/pages/ReportPage.tsx` | діалог звіту, `ReportDocument` (один для діалогу, друку й публічної сторінки); `/r/:token` без входу, `/report/:buildId` для друку |
| `src/pages/InsightsPage.tsx` | Insights |
| `src/components/SideNav.tsx`, `ProjectRail.tsx`, `SectionPanel.tsx`, `AccountMenu.tsx` | бічне меню ([060](../docs/specs/060-project-rail-nav/spec.md)): рейка проєктів і панель розділів; що в меню — чисті функції в `_helpers/sideNav.helper.ts`; довідка й версія — у меню акаунта |
| `src/components/ElementReview.tsx`, `ElementCrop.tsx`, `BetaChip.tsx` | бета-фічі: «Зміни» → «Елементи» ([055](../docs/specs/055-bulk-decisions-by-query/spec.md)), вирізка елемента зі знімка (`_helpers/elementCrop.helper.ts`), позначка «Бета» |
| `src/services/*.service.ts` | виклики API: `fetch` + `authHeader()` + `handleResponse` (він же запам'ятовує `fileSignatures` знімків, `_helpers/fileSignatures.ts`; адресу знімка дає лише `staticService.getImage`, [043](../docs/specs/043-protected-images/spec.md)) |
| `src/types/` | типи; `insights.ts` дзеркалить відповіді бекенду для Vision-фіч |
| `public/cli/vision.py` | CLI і MCP (віддається UI за `/cli/vision.py`) |
| `integration_tests/` | Playwright: сторінки, моки API, скриншот-еталони |

## Команди

```bash
CI=true npx jest                       # unit-тести
npx tsc --noEmit -p .                  # відомі помилки апстріму — у scripts/baselines/; нових не додаємо
npx eslint <змінені файли>
npx prettier --write <змінені файли>   # НЕ `prettier --write src`: він переформатує чужі файли
npx playwright test <spec> --ignore-snapshots   # функціональні тести; у хмарі браузер дає hook сесії
./test-docker.sh --update-snapshots    # скриншот-еталони — лише в Docker (Linux)
```

## Правила

- Колір у `src/components` і `src/pages` — лише `tokens.*` або `useTokens()`: шістнадцятковий
  літерал там забороняє ESLint, бо він працює лише в одній темі.
- Розмір шрифту — лише зі шкали `type`, кут — лише `radius.*`; моноширинний шрифт — лише для
  коду й ідентифікаторів (гілка, ID, ключ Jira, селектор), числа — `tabular-nums`.
- Рух — з `motion` у `theme.ts`; знімки в порівнянні після появи не рухаються (REQ-018-25).
- Тексти інтерфейсу — через `useT()` і ключі в `src/i18n/en.ts` + `uk.ts`
  ([ADR-0017](../docs/decisions/0017-interface-in-two-languages.md)): пропущений переклад —
  помилка `tsc`. Англійська — основна; тексти короткі й конкретні; дані (назви, id, повідомлення
  сервера) не перекладаємо. Чистий хелпер, що повертає текст, приймає `text` (типово `english`).
- Одиниця, яку рахують і переглядають, в інтерфейсі — «екран» / screen, а не «знімок», screenshot
  чи test run; у порівнянні нове зображення — «Поточний» / Current навпроти «Еталон»
  ([словник](../docs/product/glossary.md)).
- Нові елементи, які шукають тести, отримують `data-testid`.
- Скриншот-тести (`toHaveScreenshot`) на macOS не збігаються ніколи. Еталони генеруємо лише в
  Docker і лише тоді, коли змінився знятий екран. Перед заміною еталона переглядаємо отриманий
  знімок.
- Нове API — спершу тип у `src/types`, потім метод у сервісі, і лише тоді UI.

## Пастки

- **CSP** (052): політика — у `nginx/csp.template`, `env.sh` підставляє адресу API при старті
  контейнера, `vite preview` бере той самий шаблон. Будь-який тест Playwright падає на ресурсі, який
  політика заблокувала. Вбудованих `<script>` в `index.html` не буває: скрипт — окремим файлом у
  `public/`. Новий зовнішній ресурс — спершу в шаблон.
- **Вхід через SSO** приймає токен з `#token=` лише разом зі значенням `nonce`, яке ця вкладка
  поклала в `sessionStorage` перед переходом до провайдера (`usersService.startOidcLogin`).
- Вкладка збірки й черга живуть в адресі (`tab`, `status`, `queue`; `testId` — останній). Хто
  відкриває прогін з вкладки, передає її в `buildTestRunLocation(…, { tab })`, інакше Esc
  поверне на Overview. Фікстура `openProjectPage` типово відкриває збірку на All tests.
- Playwright під час прогону переписує `public/env-config.js` на `localhost:4200`. Для
  локального дев-сервера поверни `REACT_APP_API_URL` на свій порт.
- `npm run test:pw:docker` монтує поточну папку в контейнер і ставить туди Linux-залежності.
  Запускай його в чистій копії репозиторію, інакше `node_modules` зміняться під Linux.
