# Специфікації

Специфікація — контракт фічі: що система повинна робити, для кого і як це перевірити. Підхід
поєднує [GitHub Spec Kit](https://github.com/github/spec-kit) (історії з пріоритетами, незалежна
перевірка, критерії успіху, маркери уточнень) і [Kiro](https://kiro.dev/docs/specs/concepts)
(вимоги в нотації EARS, дизайн і задачі окремими файлами). Порядок роботи — в
[agentic-workflow](../guides/agentic-workflow.md).

## Папка фічі

```
docs/specs/NNN-коротка-назва/
├── spec.md     що і навіщо: історії, вимоги EARS, граничні випадки, критерії успіху     (людям і агентам)
├── design.md   як: підхід, компоненти, дані, ризики; «Перевірка вимог» — тест на кожну  (інженерам)
└── tasks.md    кроки реалізації з чекбоксами; [P] — можна паралельно                   (для нової роботи)
```

`spec.md` не містить деталей реалізації: файлів, таблиць, бібліотек. Вони живуть у `design.md`,
тому специфікацію читає й затверджує власник продукту, а дизайн змінюється без переписування
вимог. Шаблони — у [_template](_template/), skills — `/spec`, `/design`, `/verify`.

## Статуси

| Статус | Що означає | Хто переводить |
|---|---|---|
| `Draft` | пишеться; є `[ПОТРЕБУЄ УТОЧНЕННЯ]` | автор |
| `Approved` | вимоги погоджені; можна писати дизайн і реалізовувати | власник продукту (зараз — Дмитро Назаренко) |
| `Implemented` | код злитий; кожна вимога має тест або `manual:` у `design.md` | автор реалізації |
| `Verified` | сценарії приймання пройдено на стенді (реальна Jira, реальні пристрої) | власник продукту або QA |

Замінену специфікацію не видаляємо: у полі «Статус» лишається останній статус, а в «Пов'язане» —
посилання на нову.

## Вимоги

- ID `REQ-NNN-NN`, де `NNN` — номер специфікації. ID не перевикористовуємо; складну вимогу
  розбиваємо на нові ID, а не перенумеровуємо.
- Кожна вимога посилається на історію (`US-N`) і описує одну перевірювану поведінку.
- Нотація EARS:

| Шаблон | Коли |
|---|---|
| СИСТЕМА ПОВИННА … | завжди |
| КОЛИ <подія>, СИСТЕМА ПОВИННА … | реакція на подію |
| ПОКИ <стан>, СИСТЕМА ПОВИННА … | поки триває стан |
| ЯКЩО <небажана ситуація>, ТО СИСТЕМА ПОВИННА … | помилки, збої, зловживання |
| ДЕ <налаштування чи опція>, СИСТЕМА ПОВИННА … | залежить від конфігурації |

- Без «швидко», «зручно», «за потреби», «тощо». Числа — з одиницями.
- Вимогу, яку змінила або зняла новіша специфікація, не видаляємо й не переписуємо: у її рядку
  дописуємо «Замінено РРРР-ММ-ДД [NNN] REQ-…: що тепер» або «Знято РРРР-ММ-ДД [NNN]: чому», де
  [NNN] — посилання на новішу spec.md. Новіша специфікація називає її в «Пов'язане» («змінює …»,
  «знімає …»). Інакше агент прочитає стару вимогу як чинну. `scripts/check-docs.py` звіряє обидва
  боки для реалізованих специфікацій.
- Невідоме — `[ПОТРЕБУЄ УТОЧНЕННЯ: питання]`. Зі специфікацією, де лишився такий маркер, у
  `Approved` не переходимо.

## Трасування

`design.md` → «Перевірка вимог»: кожна вимога → тест у форматі `` `шлях › назва тесту` ``
(назву можна обрізати «…») або `manual: що зробити й що побачити`. `scripts/check-docs.py`
перевіряє, що вимоги унікальні й простежені, а названі тести та шляхи існують. Перейменуєш
тест — перевірка про це скаже.

## Перелік

| № | Фіча | Статус |
|---|---|---|
| [001](001-check-identity/spec.md) | Перевірка за назвою, еталон на кожен пристрій | Implemented |
| [002](002-ui-tree-analysis/spec.md) | Аналіз UI-дерева для порівняння екранів | Implemented |
| [003](003-accessibility-checks/spec.md) | Перевірки доступності | Implemented |
| [004](004-a11y-problems/spec.md) | Проблеми доступності: стабільний ID, гнучке групування, без дублів | Implemented |
| [005](005-jira-bugs/spec.md) | Баги в Jira | Implemented |
| [006](006-change-groups/spec.md) | Групи змін і підказки щодо шуму | Implemented |
| [007](007-cross-device-reference/spec.md) | Довідкове порівняння з еталонним пристроєм | Implemented |
| [008](008-insights/spec.md) | Insights | Implemented |
| [009](009-manual-checks-cli-mcp/spec.md) | Ручні перевірки: CLI і MCP | Implemented |
| [010](010-ai-assist/spec.md) | AI на вимогу | Implemented |
| [011](011-deployment-safety/spec.md) | Розгортання поруч із продом | Implemented |
| [012](012-java-sdk/spec.md) | Java SDK з UI-деревом | Implemented |
| [013](013-backups-and-secrets/spec.md) | Бекапи в Google Drive | Implemented |
| [014](014-element-order-changes/spec.md) | Зміна порядку елементів: повідомлення й ручне рев'ю | Draft |
| [015](015-compare-selected-elements/spec.md) | Порівняння лише обраних елементів | Implemented |
| [016](016-production-and-cutover/spec.md) | Робоча конфігурація й переїзд з VRT | Draft |
| [017](017-backup-settings-ui/spec.md) | Налаштування бекапів в інтерфейсі | Implemented |
| [018](018-ui-redesign/spec.md) | Новий вигляд: дві теми, рух, логотип, усі екрани | Implemented |
| [019](019-element-rules-in-review/spec.md) | Правила елементів лише в порівнянні | Implemented |
| [020](020-remove-reference-device/spec.md) | Без еталонного пристрою й попереджень про знімок | Implemented |
| [021](021-fixed-a11y-grouping/spec.md) | Фіксоване групування проблем доступності | Implemented |
| [022](022-remove-variation-groups/spec.md) | Без груп варіацій | Implemented |
| [023](023-ukrainian-ui/spec.md) | Українська мова інтерфейсу | Implemented |
| [024](024-elements-instead-of-areas/spec.md) | Елементи замість областей: ігнорувати й порівнювати те, що на екрані | Implemented |
| [025](025-bug-from-comparison/spec.md) | Баг із порівняння: вручну або з AI | Implemented |
| [026](026-a11y-rules-settings/spec.md) | Норми доступності проєкту | Implemented |
| [027](027-nameless-elements/spec.md) | Безіменні елементи й XPath (експеримент) | Implemented |
| [028](028-several-elements/spec.md) | Кілька елементів одразу: до трьох, одна дія | Implemented |
| [029](029-allowed-devices/spec.md) | Дозволені пристрої проєкту | Implemented |
| [031](031-build-overview/spec.md) | Огляд збірки і звіт | Implemented |
| [033](033-variable-text/spec.md) | Нестабільна частина тексту: регулярний вираз замість точного збігу | Implemented |
| [030](030-whats-compared/spec.md) | Зрозуміла вкладка «Зміни»: що вийшло, що порівнювали, що змінилось | Implemented |
| [032](032-authenticated-events/spec.md) | Події наживо лише для тих, хто увійшов, і лише свого проєкту | Implemented |
| [033](033-vision-sdk/spec.md) | Vision SDK: головні класи під назвою Vision | Implemented |
| [034](034-vision-options-and-result/spec.md) | Vision SDK: `VisionOptions` і `VisionResult` замість `TestRun*` | Implemented |
| [035](035-admin-accounts/spec.md) | Акаунти створює адміністратор, токени — лише особисті | Implemented |
| [036](036-changes-tab-redesign/spec.md) | Вкладка «Зміни» без повторів: результат, перелік змін, що порівнюється | Implemented |
| [037](037-device-as-tags/spec.md) | Пристрій скрізь тегами | Implemented |
| [038](038-place-labels/spec.md) | Місця змін названі за тим, що в них на екрані | Implemented |
| [039](039-overview-polish/spec.md) | Огляд збірки: тихі нулі, усі фічі, проблеми доступності | Implemented |
| [040](040-uitree-limits-and-sdk-names/spec.md) | Безпечний прийом UI-дерева і власні назви SDK | Implemented |
| [041](041-vision-names/spec.md) | Інтерфейс і налаштування під назвою Vision | Implemented |
| [042](042-project-access/spec.md) | Доступ до проєктів: кожен бачить свої, адмін — усе | Implemented |
| [043](043-protected-images/spec.md) | Знімки лише з входом або за підписаним посиланням | Implemented |
| [044](044-secrets-at-rest/spec.md) | Секрети в базі: зашифровані токени, хеші ключів, Jira лише на дозволених хостах | Implemented |
| [045](045-sign-in-and-api-hardening/spec.md) | Корпоративний вхід разом з локальними акаунтами; захист входу й API | Implemented |
| [046](046-design-review-refresh/spec.md) | Оновлений вигляд після дизайн-ревю: одна система, бічне меню, порівняння на всю висоту | Implemented |
| [047](047-overview-and-review-header/spec.md) | Огляд без дублів і тихіший заголовок порівняння | Implemented |
| [048](048-overview-checks-table/spec.md) | Одна таблиця перевірок на огляді, пристрої в шапці збірки | Implemented |
| [049](049-settings-explained/spec.md) | Налаштування, які пояснюють себе: назва розділу UI-дерева, анімації опцій, типи Jira зі списку | Implemented |
| [050](050-web-ui-tree/spec.md) | Веб як джерело UI-дерева | Implemented |
| [051](051-security-quick-fixes/spec.md) | Швидкі виправлення безпеки за аудитом 2026-11-07 | Implemented |
| [052](052-sessions-and-browser-hardening/spec.md) | Сесії й захист браузера | Implemented |
| [053](053-screen-search/spec.md) | Пошук екранів за UI-деревом (підказки й вирізки — бета) | Implemented |
| [054](054-rules-from-noise-history/spec.md) | Правила з історії шуму | Approved |
| [055](055-bulk-decisions-by-query/spec.md) | Рев'ю за елементом (бета) | Implemented |
| [056](056-review-together/spec.md) | Рев'ю удвох: хто зараз дивиться екран | Implemented |
| [057](057-checks-not-screens/spec.md) | «Перевірка» замість «екрана» в інтерфейсі | Implemented |
| [058](058-changes-tab-first/spec.md) | «Зміни» першими в панелі порівняння, рамки доступності лише на своїй вкладці | Implemented |
| [059](059-plain-build-header-and-groups/spec.md) | Без смуги статусів у шапці збірки, екрани груп змін рядками, групи без згортання | Implemented |
| [060](060-project-rail-nav/spec.md) | Бічне меню з рейкою проєктів | Approved |
| [061](061-short-text-anchor/spec.md) | Початок тексту замість цілого тексту в опорі шляху до безіменного елемента | Implemented |
| [062](062-ui-tree-inspector/spec.md) | Дерево елементів поруч зі знімком | Implemented |
| [063](063-readable-ui-tree/spec.md) | Дерево елементів, яке читається: без обгорток, з іконками й переходом між змінами | Implemented |
| [064](064-quiet-queue-end/spec.md) | Тихий кінець черги і жодних підказок клавіш | Implemented |
| [065](065-a11y-tab-findings/spec.md) | Проблеми доступності під кожною перевіркою на вкладці «Доступність» збірки | Implemented |
| [066](066-variable-text-pixels/spec.md) | Нестабільний текст прибирає з порівняння лише текст, а не весь елемент | Implemented |
| [067](067-tidier-element-popover/spec.md) | Охайніший попап елемента і закриття кліком поза ним | Implemented |
| [068](068-baselines-by-feature/spec.md) | Еталони, згруповані за фічею | Approved |
| [069](069-invisible-changes-before-after/spec.md) | Зміни, яких не видно в пікселях: «Було / Стало» без дубля | Implemented |
| [070](070-variable-text-own-rows-only/spec.md) | Нестабільний текст діє лише на рядки того самого вигляду | Implemented |
| [071](071-variable-text-found-on-screenshot/spec.md) | Нестабільний текст у злитому елементі: не порівнюються лише позначені шматки | Implemented |
| [072](072-variable-text-same-row/spec.md) | Нестабільний текст: той самий рядок на еталоні, зрозуміле попередження, без рамки | Implemented |
| [073](073-variable-text-any-word-hint/spec.md) | «Тут може бути будь-яке слово» замість попередження | Implemented |
| [074](074-changes-tab-plain/spec.md) | Вкладка «Зміни» без зайвих слів: зміни, нестабільний текст і зони ігнорування | Implemented |
| [075](075-baseline-history-delete/spec.md) | Видалення еталона з його історії, коротке підтвердження, підписи пари без капслоку | Implemented |
| [076](076-sdk-device-density/spec.md) | Щільність екрана Android із Java SDK | Implemented |
| [077](077-numbers-changed-not-new-element/spec.md) | Змінилось лише число: одна зміна тексту, а не «з'явився» і «зник» | Implemented |
| [078](078-quick-variable-text-from-change/spec.md) | «Нестабільний текст» одним кліком з рядка зміни, один рядок на елемент | Implemented |
| [079](079-moved-elements-highlight/spec.md) | Зсунуті елементи: видно, який це елемент і де він | Implemented |
| [080](080-no-move-distance-limit/spec.md) | Без межі відстані для зсунутих елементів | Implemented |
| [081](081-baseline-history-tree/spec.md) | Дерево елементів в історії еталона: Вибраний і Попередній поруч | Implemented |
| [082](082-fortify-readiness/spec.md) | Код без знахідок банківського SAST: пароль першого адміністратора, хеші, обробка помилок, TLS входу | Implemented |
| [083](083-baseline-transfer-between-branches/spec.md) | Перенесення еталонів між гілками: лише змінене, з усіма налаштуваннями, конфлікти вручну | Approved |
| [084](084-debug-through-mcp/spec.md) | Розбір перевірки через MCP: що прийшло, що в еталоні, історія еталона | Implemented |

Статусу `Verified` поки немає в жодної: інтеграцію з реальною Jira Cloud і прогони на сервері
команда ще не підтвердила.
