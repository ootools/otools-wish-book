# Wish Book ledger implementation plan

> Execute inline with TDD in the existing plugin checkout. Do not publish or modify legacy cloud data/contracts.

**Spec:** [逐笔统一存储](../specs/2026-12-01-wish-book-ledger-design.md)

- [x] Pure codec/projector (`src/ledger.ts`): independent entities and immutable per-operation rows, deterministic projection, historical rule snapshots, never half-redeem or replay a competing tail. Test conflicts and preserved legacy state.
- [x] Bridge/repository (`src/book-storage.ts`, manifest): CAS, paginated same-type snapshots, import completion/attachment finalization, no legacy fallback, show overload/conflict without pretending to save. Use synthetic broker tests.
- [x] Application wiring (`src/store.ts`, avatar and save status): keep cloud lane as-is, local change journal stores only deltas, selection stays local, retry safely, expose conflicts. Update tests and preview adapter.
- [x] Run plugin tests/types/build, review the complete diff, document scope and remaining real-host / device acceptance. Update migration ledger only at verified milestones.

验收：90 项通过，类型检查、构建和开发候选包验证通过。真实宿主安装、两台设备通过 WebDAV 同步及发布仍未执行。
