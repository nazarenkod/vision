# 084 — Задачі

- [ ] **T1** (REQ-084-10) Таблиця `UndoneApproval` і слід у Undo.
  - Файли: `backend/prisma/schema.prisma`, `backend/prisma/migrations/2026121…_add_undone_approval/migration.sql`
    (лише `CREATE TABLE` + індекс, коментар, чому безпечно), `backend/src/test-runs/decision-undo.service.ts`.
  - Готово, коли: `decision-undo.service.spec.ts › leaves a trace of the undone approval` і наявний
    `decision-undo.spec.ts` зелені.
- [ ] **T2** [P] (REQ-084-01) `run-summary.ts` + тест.
- [ ] **T3** [P] (REQ-084-08, 10, 18) `baseline-history.ts` + тест.
- [ ] **T4** [P] (REQ-084-06, 07) `baseline-now.ts` + тест.
- [ ] **T5** [P] (REQ-084-04, 05, 09, 20, 21) `tree-view.ts` + тест (фікстури з `src/ui-tree/__fixtures__/`).
- [ ] **T6** [P] (REQ-084-11, 12) `find-checks.ts` + тест.
- [ ] **T7** (REQ-084-02, 15–17, 19) Модуль `debug`: контролер, сервіс, реєстрація в `app.module.ts`.
  - Залежить від T1–T6.
  - Готово, коли: `debug.service.spec.ts`, `debug.controller.spec.ts`, `project-access.routes.spec.ts`
    зелені; `backend/test/debug.e2e-spec.ts` зелений з базою.
- [ ] **T8** (REQ-084-03, 13, 14) MCP у `vision.py`: `parse_ref`, `vision_find`, `vision_run`,
  `vision_images`, `vision_baseline`, `vision_baseline_history`, `vision_tree`, `vision_trend`; id
  прогону в `describe`.
  - Файли: `frontend/public/cli/vision.py`, `scripts/tests/test_vision_cli.py`.
  - Готово, коли: `python3 -I -m unittest scripts/tests/test_vision_cli.py` зелений.
- [ ] **T9** Документація: `docs/architecture/api.md` (маршрути `/debug`), `data-model.md`
  (`UndoneApproval`), `backend/AGENTS.md` (модуль), `DEMO.md` (інструменти MCP), ADR-0032 →
  `Accepted`, статус spec → `Implemented`.
- [ ] **T10** `/verify`: тести, типи, лінт, міграції, `scripts/check-docs.py`; вручну — розбір
  справжньої перевірки через `claude mcp add vision -- python3 vision.py mcp` на копії даних,
  час кожної дії ≤ 10 s (SC-084-03).
