# 083 — Дизайн: перенесення еталонів між гілками

Специфікація — [spec.md](spec.md), задачі — [tasks.md](tasks.md), макет — [полотно](https://claude.ai/artifact/NfH7QuuCYJLFFMpZnKertp).

## Підхід

Злиття з VRT (`GET /test-variations/merge`, `TestVariationsService.merge`, `TestVariationMergeForm`)
прибираємо. Замість нього три маршрути переносу над тими самими варіаціями й еталонами:

- **Що й у якому стані** вирішують чисті функції `baseline-transfer.ts`: `transferBase` (спільна
  основа з історії джерела), `classifyScreen` (новий / оновлений / конфлікт / вже такий самий і що
  змінилось у кожній гілці), `transferSources` і `transferTargets` (списки гілок для вибору).
- **`BaselineTransferService`** лише вантажить рядки (одним запитом на гілку, без файлів), викликає
  функції й пише результат. Картинки й дерева не читаються ні для переліку, ні для порівняння: «вже
  такий самий» визначає посилання нового еталона на еталон джерела, а не байти.
- **Інтерфейс** — сторінка `/variations/:projectId/transfer?from=&to=`: вибір гілок, перелік,
  розбір конфлікту, підсумок. Вхід — кнопка на «Еталонах» і плашка в огляді збірки.

### Спільна основа і конфлікт

Власний еталон у джерелі з'являється, коли приймають перевірку, порівняну з іншою гілкою (approve
створює варіацію гілки, `test-runs.service.ts`). Прогін несе `baselineName` і `baselineBranchName`
еталона, з яким його порівняли, і знімок налаштувань тієї варіації (`ignoreAreas`, `comment`).

`transferBase` іде історією еталонів джерела від найновішого й бере перший прогін, порівняний **не**
з власною гілкою. Його еталон — спільна основа (REQ-083-14). Так повторне прийняття у фічі після
того, як `main` змінився (фіча тоді порівнює з новішим `main`, `find`), зсуває основу на новий
еталон `main`: конфлікт уже розв'язали у фічі. Прогону немає (еталон з VRT-злиття, видалений
прогін) — основа невідома, екран — конфлікт (REQ-083-15).

`classifyScreen`:

1. Ціль ні власної варіації, ні тієї, з якою порівнює (`find`), не має → **новий**.
2. Останній еталон власної варіації цілі посилається на останній еталон джерела, і налаштування
   однакові → **вже такий самий** (REQ-083-10).
3. Основа невідома → **конфлікт**.
4. Еталон, з яким порівнює ціль, не основа (інше ім'я файла) → **конфлікт** за картинкою.
5. Налаштування цілі відрізняються від налаштувань основи й від налаштувань джерела →
   **конфлікт** за налаштуваннями (REQ-083-31). Однакові з джерелом — не конфлікт: так буває, коли
   зону ігнорування додали в рев'ю фіча-гілки, а вона записалась у варіацію `main`.
6. Інакше → **оновлений**.

Правила елементів перевірки й проєкту живуть у налаштуваннях проєкту й спільні для всіх гілок
(019), тож у конфлікт не входять. `TestVariation.elementRules` (стара форма, за екраном) переноситься
як є.

### Відбиток і одночасні переноси

Перелік віддає кожному екрану `fingerprint`: id останнього еталона джерела, id, ім'я файла еталона
й `updatedAt` варіації, з якою порівнює ціль. Перенос рахує його заново; інший — екран не
переноситься й повертається як конфлікт (REQ-083-21). Так захищені й два люди одночасно, і зміна
в `main` між переліком і кнопкою, без блокувань у пам'яті API.

## Компоненти

| Компонент | Шлях | Роль |
|---|---|---|
| Чисті функції | `backend/src/test-variations/baseline-transfer.ts` | основа, стан екрана, відбиток, списки гілок |
| Сервіс | `backend/src/test-variations/baseline-transfer.service.ts` | вантажить варіації, еталони, прогони; пише перенос |
| Маршрути | `backend/src/test-variations/test-variations.controller.ts` | `GET transfer/branches`, `GET transfer/preview`, `POST transfer` (admin, editor) |
| DTO | `backend/src/test-variations/dto/baseline-transfer.dto.ts` | тіло переносу: до 100 екранів за запит |
| Сторінка | `frontend/src/pages/BaselineTransferPage.tsx` | вибір гілок, перелік, рішення, перенос частинами, підсумок |
| Вибір гілки | `frontend/src/components/BaselineTransfer/BranchPicker.tsx` | пошук, фільтри, групи, як на макеті 0c |
| Розбір конфлікту | `frontend/src/components/BaselineTransfer/ConflictDialog.tsx` | три картинки й що змінилось |
| Логіка сторінки | `frontend/src/_helpers/baselineTransfer.helper.ts` | вибір, рішення, що можна переносити, частини, підсумок, фільтр гілок |
| Плашка огляду | `frontend/src/components/BuildOverview/TransferHint.tsx` | REQ-083-39 |
| Історія еталона | `frontend/src/pages/TestVariationDetailsPage.tsx` | рядок «Перенесено з …» (REQ-083-22) |

## Дані

Міграція `20261211120000_add_baseline_transfer` додає дві nullable-колонки до `Baseline`:

- `transferredFromBranch` — гілка-джерело для еталона, що прийшов переносом; null — звичайне
  прийняття;
- `sourceBaselineId` — еталон джерела, з якого зроблено копію, з індексом: «вже такий самий» і
  «гілку перенесено» шукаються за ним.

Старі еталони лишаються з null: для них нічого не змінюється. Еталон переносу має `testRunId = null`
(колонка вже nullable й унікальна) — історія еталона це вже вміє (кнопки «Відкрити в рев'ю» немає).
Картинка й дерево копіюються (`copyImage`, `copyFile`), як при approve: видалення гілки-джерела не
забирає їх у цілі.

Збірки VRT-злиття й прогони з `merge: true` лишаються; їх приймають як раніше (REQ-083-28), прапорець
`merge` в approve і в SDK не чіпаємо.

## Потік

```mermaid
sequenceDiagram
  participant UI as Сторінка переносу
  participant API as BaselineTransferService
  UI->>API: GET transfer/branches
  UI->>API: GET transfer/preview (from, to)
  API-->>UI: екрани зі станом, змінами, відбитком
  Note over UI: людина знімає вибір, вирішує конфлікти
  loop частини по 25 екранів
    UI->>API: POST transfer (екрани з відбитками)
    API-->>UI: перенесено / конфлікт / не вдалося
  end
  UI->>UI: підсумок (REQ-083-23)
```

Перенос одного екрана: перерахувати стан і відбиток → скопіювати картинку й дерево → створити
власну варіацію цілі, якщо її немає (`findUnique`, не `find`: так не повторюється падіння злиття
в неосновну гілку), або оновити її налаштування → додати еталон з `transferredFromBranch` і
`sourceBaselineId`. Помилка одного екрана не зупиняє решту (REQ-083-24); скопійований файл, що не
потрапив у базу, видаляється.

## Ризики

| Ризик | Що робимо |
|---|---|
| Зону ігнорування, додану в рев'ю фіча-гілки, записано у варіацію `main` (так працює `updateIgnoreAreas`) | крок 5 `classifyScreen`: налаштування, однакові з джерелом, — не конфлікт |
| Перелік на 500 екранів повільний | три запити з `select` потрібних полів, без файлів; тест на 500 екранів у чистій функції |
| Перенос 500 екранів довгий для одного HTTP-запиту | частини по 25, прогрес на сторінці (REQ-083-30) |
| Еталон джерела без файла | помилка цього екрана в підсумку, решта переноситься (REQ-083-24) |
| Хтось покладається на `GET /test-variations/merge` (скрипт) | у CLI, MCP і SDK маршруту немає; у змінах до API — згадка в `docs/architecture/api.md` |

## Перевірка вимог

| Вимога | Перевірка |
|---|---|
| REQ-083-01 | `frontend/integration_tests/test/baselineTransfer.spec.ts › opens the transfer page from the baselines page` |
| REQ-083-02 | `backend/src/test-variations/baseline-transfer.service.spec.ts › lists only screens with a baseline of their own in the source branch` |
| REQ-083-03 | `backend/src/test-variations/baseline-transfer.spec.ts › marks a screen the target does not have as new` |
| REQ-083-04 | `frontend/integration_tests/test/baselineTransfer.spec.ts › shows the source and the target picture of every screen` |
| REQ-083-05 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › allows the transfer of every chosen screen when no conflict is left` |
| REQ-083-06 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › leaves out a screen taken off the selection` |
| REQ-083-07 | `backend/src/test-variations/baseline-transfer.service.spec.ts › writes the baseline straight into the target without a build` |
| REQ-083-08 | `backend/src/test-variations/baseline-transfer.service.spec.ts › makes the copied picture the baseline the target compares with` |
| REQ-083-09 | `backend/src/test-variations/baseline-transfer.service.spec.ts › never writes to the source branch` |
| REQ-083-10 | `backend/src/test-variations/baseline-transfer.spec.ts › marks a screen transferred before with the same settings as the same` |
| REQ-083-11 | `backend/src/test-variations/baseline-transfer.service.spec.ts › copies the picture and the UI tree of the latest source baseline` |
| REQ-083-12 | `backend/src/test-variations/baseline-transfer.service.spec.ts › replaces ignore areas, screen rules and comment of the target screen` |
| REQ-083-13 | `backend/src/test-variations/baseline-transfer.service.spec.ts › keeps the target feature when the source has none` |
| REQ-083-14 | `backend/src/test-variations/baseline-transfer.spec.ts › marks a screen whose target picture changed after the base as a conflict` |
| REQ-083-15 | `backend/src/test-variations/baseline-transfer.spec.ts › treats a screen without a known base as a conflict` |
| REQ-083-16 | `frontend/integration_tests/test/baselineTransfer.spec.ts › shows base, target and source in the conflict` |
| REQ-083-17 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › leaves a conflict without a decision until someone picks one` |
| REQ-083-18 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › decides every open conflict at once and keeps a later single choice` |
| REQ-083-19 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › blocks the transfer while a chosen conflict is open` |
| REQ-083-20 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › does not send a conflict kept as in the target` |
| REQ-083-21 | `backend/src/test-variations/baseline-transfer.service.spec.ts › skips a screen whose target changed after the preview and transfers the rest` |
| REQ-083-22 | `backend/src/test-variations/baseline-transfer.service.spec.ts › records who transferred it and from which branch` |
| REQ-083-23 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › sums up transferred, kept, same and failed screens` |
| REQ-083-24 | `backend/src/test-variations/baseline-transfer.service.spec.ts › reports a screen whose picture is gone and transfers the rest` |
| REQ-083-25 | `backend/src/test-variations/baseline-transfer.routes.spec.ts › lets only admins and editors transfer` |
| REQ-083-26 | `backend/src/test-variations/baseline-transfer.service.spec.ts › refuses a transfer into the same branch` |
| REQ-083-27 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › warns about a target branch the project does not have` |
| REQ-083-28 | `backend/src/test-runs/decision-undo.spec.ts › approves a run of an old merge build into the branch it was compared with` |
| REQ-083-29 | `backend/src/test-variations/baseline-transfer.spec.ts › classifies 500 screens well under a second` |
| REQ-083-30 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › sends the chosen screens in parts of 25` |
| REQ-083-31 | `backend/src/test-variations/baseline-transfer.spec.ts › marks a settings-only change of the target as a conflict` |
| REQ-083-32 | `backend/src/test-variations/baseline-transfer.spec.ts › names what changed in each branch` |
| REQ-083-33 | `backend/src/test-variations/baseline-transfer.spec.ts › lists source branches with untransferred baselines, newest first` |
| REQ-083-34 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › finds a branch by its name, author or feature` |
| REQ-083-35 | `frontend/src/_helpers/baselineTransfer.helper.test.ts › filters branches changed by me and in the last 30 days` |
| REQ-083-36 | `backend/src/test-variations/baseline-transfer.spec.ts › hides transferred branches and counts branches without baselines` |
| REQ-083-37 | `backend/src/test-variations/baseline-transfer.spec.ts › pins the main branch and the branches that received transfers` |
| REQ-083-38 | `frontend/integration_tests/test/baselineTransfer.spec.ts › names the filtered branch on the baselines page button` |
| REQ-083-39 | `frontend/src/components/BuildOverview/TransferHint.test.tsx › offers the transfer when nothing in the build waits` |
