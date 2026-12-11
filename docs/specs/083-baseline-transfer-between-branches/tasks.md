# 083 — Задачі

- [x] Міграція: `Baseline.transferredFromBranch`, `Baseline.sourceBaselineId` з індексом; `prisma generate`.
- [x] `baseline-transfer.ts`: `transferBase`, `classifyScreen`, `transferFingerprint`, `transferSources`, `transferTargets` з тестами.
- [x] `BaselineTransferService`: перелік, перенос з відбитком, копії файлів, підсумок; тести з моками Prisma.
- [x] Маршрути `transfer/branches`, `transfer/preview`, `POST transfer`; доступ і ролі; прибрати `merge`.
- [x] [P] Фронтенд: сервіс, хелпер сторінки з тестами, `BranchPicker`, `ConflictDialog`, `BaselineTransferPage`, маршрут.
- [x] [P] Кнопка на «Еталонах» замість форми злиття; крок туру; ключі словника двома мовами.
- [x] [P] Рядок «Перенесено з …» в історії еталона; плашка в огляді збірки.
- [x] Playwright-тест сторінки з моками.
- [x] Документація: `backend/AGENTS.md`, `docs/architecture/api.md`, словник, граничний випадок 068.
- [ ] `/verify`.
