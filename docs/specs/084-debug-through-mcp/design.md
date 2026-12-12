# 084 — Дизайн

## Підхід

Дві частини: окремий модуль бекенду `debug`, який лише читає, і нові інструменти MCP у
`vision.py`, що його викликають.

**Бекенд.** Модуль `backend/src/debug/` з маршрутами `GET /debug/…` за `MixedGuard`: вхід або
ключ API, як у `structure` і `ui-tree` (REQ-084-15). Відповіді зібрані під питання дебагу: «усе про
прогін», «чинний еталон», «хронологія», «дерево». Так асистент робить один виклик замість п'яти, а
маршрути інтерфейсу лишаються як були: вони живуть своїм життям, і нам не треба відкривати їх для
ключа (`GET /test-variations/details/:id` і дерево версії лишаються за входом). Логіка — чисті
функції (`run-summary.ts`, `baseline-history.ts`, `tree-view.ts`), сервіс лише вантажить рядки й
файли дерев. Нічого не пише (REQ-084-17): у модулі лише `@Get`, і це перевіряє тест.

Що вже є і що перевикористовуємо:
- що порівнювалось, зміни елементів, правила з тим, що знайшли, — `UiTreeService.structure`
  (той самий результат, що бачить людина в порівнянні, REQ-084-02); лише списки `elements` і
  `baselineElements` (усі елементи обох знімків, щоб вибрати правило кліком) замінено лічильниками:
  це тисячі вузлів, а самі вузли асистент бере з дерева;
- дерево вузол за вузлом — `inspectorTree` (062), зміни між деревами — `diffTrees` (002, 077);
- тренд — наявний `GET /test-runs/:id/trend`, уже за `MixedGuard` (REQ-084-14): нового маршруту
  не треба;
- знімки — `FileLinksInterceptor` уже підписує `imageName`, `diffName`, `baselineName` у відповідях
  маршрутів з guard-ом (043); CLI бере їх з `/images/:name?sig=`.

**Скасовані прийняття.** Undo видаляє рядки `Baseline`, а журнал `ReviewDecision` чиститься через
7 днів, тож скасоване прийняття зникає безслідно. Undo в тій самій транзакції записує слід у нову
таблицю `UndoneApproval` (REQ-084-10): хто й коли прийняв, з якого прогону й збірки, коли скасовано.
Окремий ADR ([0032](../../decisions/0032-undone-approvals-leave-a-trace.md)).

**Доступ.** Маршрути з `:id` прогону чи варіації — `@ProjectFrom(inParam('id', 'testRun'|'variation'))`:
`ProjectAccessInterceptor` відмовляє до обробника, не віддаючи даних (REQ-084-16). Версія еталона в
адресі має належати варіації з адреси, інакше 404 (як у 081). Пошук без проєкту в адресі —
`@NoProjectData()`, а сервіс шукає лише в проєктах з `grantedTo` (адмін — усі), як список проєктів.
Про людей — лише `select { id, firstName, lastName }` (REQ-084-18).

**CLI і MCP.** Нові інструменти в `MCP_TOOLS` (`vision.py`, лише стандартна бібліотека). Кожен
приймає id або посилання з інтерфейсу: чиста `parse_ref` розуміє `…?testId=<uuid>` (порівняння) і
`/variations/details/<uuid>` (історія еталона) (REQ-084-01, 13). Відповіді — JSON-текст, щоб
асистент читав поля, а знімки — блоки MCP `image` (base64 PNG) (REQ-084-03). `vision_check`
додатково друкує id прогону, щоб з нього одразу почати розбір.

| Інструмент MCP | Маршрут | Вимоги |
|---|---|---|
| `vision_find` | `GET /debug/find?name=&device=&os=&branch=&tags=&project=` | 11, 12 |
| `vision_run` | `GET /debug/runs/:id` | 01, 02, 05 |
| `vision_images` | ті самі відповіді + `/images/:name?sig=` | 03 |
| `vision_baseline` | `GET /debug/variations/:id/baseline` | 06, 07 |
| `vision_baseline_history` | `GET /debug/variations/:id/history` | 08, 10 |
| `vision_tree` | `GET /debug/runs/:id/tree?side=&nodes=&full=`, `GET /debug/variations/:id/baselines/:baselineId/tree?against=&nodes=&full=` | 04, 05, 09, 20, 21 |
| `vision_trend` | `GET /test-runs/:id/trend` | 14 |

Інструменти, що приймають еталон, беруть і посилання на порівняння: еталон тоді — той, з яким
порівняно прогін (його `variationId`).

## Компоненти

| Компонент | Шлях | Роль |
|---|---|---|
| Модуль і контролер | `backend/src/debug/debug.module.ts`, `debug.controller.ts` | маршрути `GET /debug/…`, `MixedGuard`, `@ProjectFrom`/`@NoProjectData` |
| Сервіс | `backend/src/debug/debug.service.ts` | вантажить прогін, варіацію, версії, сліди скасувань, файли дерев; кличе чисті функції |
| Зведення прогону | `backend/src/debug/run-summary.ts` | `runSummary`: назва, теги, профіль, гілка, збірка, статус, розбіжність, поріг, пікселі, з якою версією еталона порівняно (за `baselineName`), чи є дерева |
| Хронологія | `backend/src/debug/baseline-history.ts` | `baselineHistory(versions, undone)`: версії й скасовані прийняття за часом від нового, спосіб (`approved`/`transferred`/`undone`), чинна — перша нескасована; видалений прогін чи людина → `null` |
| Чинний еталон | `backend/src/debug/baseline-now.ts` | `baselineNow`: поточний запис історії + правила двома групами, як їх показує порівняння: `screen` (перевірки, зокрема старі правила варіацій, `UiTreeService.checkRules`) і `project`; зони, коментар, фіча |
| Дерево | `backend/src/debug/tree-view.ts` | `treeView(tree, other, { nodes, full })`: без уточнень — кількість вузлів і `diffTrees(other, tree, 500)` з `truncated`; `nodes` — вузли за ключем, селектором (`findBySelector`) чи текстом; `full` — `inspectorTree` |
| Пошук | `backend/src/debug/find-checks.ts` | `findWhere` (умови пошуку з фільтрів) і `foundChecks` (обрізання до 50, `more`) |
| Люди | `backend/src/debug/people.ts` | `personOf`: лише ім'я та id (REQ-084-18) |
| Слід скасування | `backend/src/test-runs/decision-undo.service.ts` | перед кроком `deleteBaselines` пише `UndoneApproval` з видалених рядків `Baseline` у тій самій транзакції; тести — у `decision-undo.spec.ts` |
| Схема | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261212120000_add_undone_approval/` | нова таблиця `UndoneApproval` |
| CLI/MCP | `frontend/public/cli/vision.py` | `parse_ref`, нові інструменти, блоки `image`, id прогону в `describe` |
| Тести CLI | `scripts/tests/test_vision_cli.py` | `FakeVision` віддає нові маршрути |
| E2E | `backend/test/debug.e2e-spec.ts` | справжня база: прийняти, прийняти й скасувати, прочитати ключем API; чужий ключ — 404 |
| Документація | `docs/architecture/api.md`, `data-model.md`, `backend/AGENTS.md`, `DEMO.md` | маршрути, таблиця, модуль, інструменти MCP |

## Дані

Нова таблиця (додавальна, [ADR-0003](../../decisions/0003-additive-schema-only.md)):

```prisma
// An approval someone undid (084): the baseline row is gone, this is its trace
// in the baseline history. No foreign keys, like ReviewDecision: runs, builds
// and users are deleted freely and the trace must outlive them.
model UndoneApproval {
  id              String   @id @default(uuid())
  testVariationId String
  baselineId      String   // the Baseline row the undo deleted
  testRunId       String?
  buildNumber     Int?
  approvedById    String?
  approvedAt      DateTime // the deleted Baseline's createdAt
  undoneAt        DateTime @default(now())
  decisionId      String

  @@index([testVariationId])
}
```

Старі дані: скасування до цієї зміни сліду не мають (поза межами специфікації). Картинку
скасованої версії Undo видаляє, як і раніше, тож у хронології скасоване прийняття без знімка.
Undo, що видаляє саму варіацію (перше прийняття), лишає слід, але питати історію вже немає в кого.

## Потік

```mermaid
sequenceDiagram
  participant A as AI-асистент
  participant C as vision.py mcp
  participant B as API /debug
  A->>C: vision_run("…/projects/…?testId=…")
  C->>C: parse_ref → run id
  C->>B: GET /debug/runs/:id (apiKey)
  B->>B: MixedGuard → ProjectAccessInterceptor
  B-->>C: зведення + structure + fileSignatures
  C-->>A: JSON
  A->>C: vision_baseline_history(variationId)
  C->>B: GET /debug/variations/:id/history
  B-->>C: версії + скасовані прийняття
  A->>C: vision_images(run, ["current","baseline","diff"])
  C->>B: GET /images/:name?sig=…
  C-->>A: блоки image
```

## Ризики

| Ризик | Що робимо |
|---|---|
| Дерево до 10 МиБ переповнює контекст асистента | без уточнень — лише кількість вузлів і зміни (до 500, `truncated`); вузли — за назвою; усе — лише з `full=1` (REQ-084-04, 20, 21) |
| Знімок телефона ~1–3 МБ як картинка в контексті | `vision_images` віддає лише названі знімки; за замовчуванням — мініатюри (`imageThumbnailName`, `diffThumbnailName`), повний розмір — на прохання |
| Новий маршрут відкриває дані без перевірки доступу | `project-access.routes.spec.ts` падає на маршруті без позначки; тести відмови для чужого проєкту й чужої версії |
| Undo з новим записом ламає відновлення | запис у тій самій транзакції; `decision-undo.spec.ts` (стан до approve = після undo) лишається зеленим, нові тести — що слід записано і що відмова в Undo сліду не лишає |
| `ILIKE` за назвою без індексу на великих проєктах | лише проєкти людини, `take: 51`; SC-084-03 перевіряємо на копії проду |
| Хтось додасть у `debug` маршрут, що пише | тест модуля: у контролері лише `GET` (REQ-084-17) |

## Перевірка вимог

| Вимога | Перевірка |
|---|---|
| REQ-084-01 | `backend/src/debug/run-summary.spec.ts › names the check, device, branch, build, status, difference and threshold` |
| REQ-084-02 | `backend/src/debug/debug.service.spec.ts › returns the structure the comparison shows with the run` |
| REQ-084-03 | `scripts/tests/test_vision_cli.py › test_mcp_images_come_as_image_blocks` |
| REQ-084-04 | `backend/src/debug/tree-view.spec.ts › gives the changes and node count, not the whole tree, by default` |
| REQ-084-05 | `backend/src/debug/tree-view.spec.ts › says there is no tree when a side has none` |
| REQ-084-06 | `backend/src/debug/baseline-now.spec.ts › returns the current version with rules of the project, check and screen` |
| REQ-084-07 | `backend/src/debug/baseline-now.spec.ts › says there is no baseline before the first approval` |
| REQ-084-08 | `backend/src/debug/baseline-history.spec.ts › lists versions newest first with who, how, build and run` |
| REQ-084-09 | `backend/src/debug/tree-view.spec.ts › compares two baseline versions element by element` |
| REQ-084-10 | `backend/src/debug/baseline-history.spec.ts › puts undone approvals in time order, marked and never current`; `backend/src/test-runs/decision-undo.spec.ts › leaves a trace of the undone approval` |
| REQ-084-11 | `backend/src/debug/find-checks.spec.ts › finds checks by part of the name in the person's projects only` |
| REQ-084-12 | `backend/src/debug/find-checks.spec.ts › returns the first 50 and says there are more` |
| REQ-084-13 | `scripts/tests/test_vision_cli.py › test_parse_ref_understands_interface_links` |
| REQ-084-14 | `scripts/tests/test_vision_cli.py › test_mcp_trend_reads_the_run_trend` |
| REQ-084-15 | `backend/test/debug.e2e-spec.ts › reads a run, baseline and history with an API key` |
| REQ-084-16 | `backend/src/projects/project-access.routes.spec.ts › answers not found on every route of a project without access`; `backend/test/debug.e2e-spec.ts › refuses a project the key owner has no access to` |
| REQ-084-17 | `backend/src/debug/debug.controller.spec.ts › has only routes that read` |
| REQ-084-18 | `backend/src/debug/baseline-history.spec.ts › names people by name and id only` |
| REQ-084-19 | `backend/src/debug/debug.service.spec.ts › says what was not found` |
| REQ-084-20 | `backend/src/debug/tree-view.spec.ts › returns only the nodes named by key, selector or text` |
| REQ-084-21 | `backend/src/debug/tree-view.spec.ts › returns the whole tree when asked` |
