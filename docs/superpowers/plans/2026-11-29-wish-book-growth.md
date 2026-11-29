# 心愿存折成长功能 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 在现有存折中交付五色贴纸、同孩子跨页组合兑换、规则、可追溯历史、统计、A4 奖状和音效。
**Architecture:** 增量扩展槽位与存档，纯 TypeScript 领域函数同时修改槽位和追加流水；Vue store 负责持久化与现有认证，独立组件消费同一数据。统计与奖状只计算真实奖励流水，SVG 图表和 HTML/CSS 打印无需新增运行时依赖。
**Tech Stack:** Vue 3.5、TypeScript 5.9、Vite 6、Node 22 原生测试、Web Audio、SVG。
**Spec:** `docs/superpowers/specs/2026-11-29-wish-book-growth-design.md`

## Global Constraints
- 直接 `main`，不建 worktree，不推送／打标签／发布／提交上层指针。
- 五种类型 yellow/purple/blue/green/rainbow；默认黄星；兑换仅当前孩子整本。
- 32 槽／页；页 ID 稳定；日志只追加、不得裁剪。
- 本机与云端存档隔离；云端现有上限 1,048,576 UTF-8 字节，失败明确显示并保留本地快照。
- A4 横向 297 × 210 mm，安全边距 12 mm，单页；资格按获得数，不按余额。

## Review Focus
- 旧档重复页 ID、未知时间和重复迁移：保余额、幂等、不伪造新奖励。
- 多颜色总数够但类型不足：原子拒绝；不跨孩子、不重复兑换。
- 动画期间切换目标：数据先提交，动画不再参与记账。
- 自然日／周／月跨年边界及无事件：补零、不把兑换或导入当奖励。
- 云端失败后重启／登录重试：待同步本地数据不可被旧云档覆盖；音效不可阻塞存档。

### Task 1: 可测试领域模型与迁移
Files: `src/types.ts`, `src/stickers.ts`, `src/model.ts`, `tests/model.test.mjs`, `tsconfig.json`, `package.json`.
Interfaces: `normalizeState(value): BookState`, `defaultState(): BookState`, `rewardStars(state,target,payload): OperationResult`, `deductStars(...)`, `redeemWish(state,childId,wishId): OperationResult`, `availableByType(child): StickerCounts`.
- [x] 写 migration / reward / cross-page atomicity / stable IDs / rules snapshot failing tests; run Node tests RED.
- [x] 实现五色计数、规则、迁移、领域操作与日志；新旧档往返不丢字段。
- [x] 跑 GREEN，补删页／孩子与重复兑换覆盖。

### Task 2: 统计、奖状与安全导出
Files: `src/statistics.ts`, `src/certificates.ts`, `src/export.ts`, `tests/statistics.test.mjs`, `tests/certificates.test.mjs`.
Interfaces: `buildBuckets(history,options): Bucket[]`, `earnedCount(history,childId,start,end,type): number`, `certificateHtml(config,childName,count): string`, `downloadText(name,text,mime): void`.
- [x] 日期／空桶／排除迁移／资格／HTML 转义测试 RED。
- [x] 实现时区本地分桶、资格与独立 A4 HTML，数据明细与无达标门槛误判。
- [x] 跑 GREEN。

### Task 3: Store、持久化与音效
Files: `src/store.ts`, `src/host.ts`, `src/api.ts`, `src/audio.ts`, `src/persistence.ts`, `tests/store.test.mjs`, `tests/audio.test.mjs`.
Interfaces: 保留旧 store 导出，扩展按类型余额、history/rules/certificate 操作；`flushPersist()`、`saveStatus`；`setSoundEnabled()`、`unlockAudio()`.
- [x] RED: 保存失败显式状态、UTF-8 上限、pending snapshot 恢复；音效关闭／恢复失败／成功调用。
- [x] 迁移备份、串行保存、带模式／账号的 snapshot、显式失败与重试，生命周期刷新；包装领域函数。
- [x] Web Audio 同步解锁与本机开关；跑 GREEN / typecheck。

### Task 4: 贴纸、组合心愿、规则与日志界面
Files: `src/components/{StickerIcon,StickerPicker,RuleSettings,HistoryPage}.vue`, existing `RewardSheet.vue`, `StarBook.vue`, `WishList.vue`, `RedeemSheet.vue`, `App.vue`, `styles.css`.
- [x] 使用已 RED→GREEN 的纯函数测试作为业务门槛，增加真实 Vue 组件 DOM 流程测试（组件初版后补；未声称组件采用完整先测流程）。
- [x] 接入类型与全本余额、同步记账后动画、组合编辑／逐类缺口、规则搜索管理、日志筛选分页与槽位追溯。
- [x] DOM 模拟环境验证手动／规则奖励、跨页兑换与刷新恢复，GREEN；真实浏览器见验证边界。

### Task 5: 统计与打印页
Files: `src/components/{StatisticsPage,CertificatePage,ChildPicker}.vue`, `src/App.vue`, `src/styles.css`.
- [x] 统计／资格／HTML 先测 RED→GREEN；组件图表、模板交互后补 DOM 流程测试。
- [x] 实现 SVG 分组柱图、数据明细、周期筛选、模板配置、达标提示、单页 A4 预览／打印／独立 HTML 文件。
- [ ] 真实宽／窄窗口及 PDF 单页实测受环境阻塞：浏览器列表为空；独立渲染器缺少 Pango。A4 样式和导出 HTML 已测试。

### Task 6: 整体验证与交付
Files: `README.md`, plan / spec / verification notes.
- [x] 跑全部源代码和现有发布脚本测试、typecheck、build、pack/verify。
- [x] DOM 冒烟验证本机持久化／刷新、五色交互、规则快照、图表与奖状资格；真实宿主、视觉与打印边界写入 docs/VERIFICATION.md。
- [x] 一次 fresh-context 只读审阅，重要问题补 RED→GREEN 测试修复，重新跑整套验证。
- [x] 更新文档与任务状态，检查无凭据、无上层改动，不发布。

## Execution Ledger
- Baseline: 2026-11-29, main clean except approved design docs; original 12 script tests pass, Node v22.23.1.
- Ruling: User “继续” approves the previously supplied design including sound addendum; execute inline without further approval loops.
- Ruling: Keep version 0.1.5 until publication is requested; no git commit/push in this task, so user can review changes first.

- Task 1 complete: 9 model tests, migration/atomic exchange/provenance/stable IDs/removal invalidation; original RED resumed, no baseline rerun.
- Task 2 complete: calendar buckets, eligibility, escaping, A4 HTML; observed RED→GREEN.
- Task 3 complete: serialized captured snapshots, pending/journal recovery, future schema and corrupt JSON guards, migration backup, cloud byte limit, login renewal, local sound preference; domain/persistence/audio tests plus store integration flows.
- Task 4 complete: five-color UI, combination wishes, rules, historical filters, fixed-target animations; double-click RED→GREEN regression.
- Task 5 implementation complete: SVG charts, per-template certificate settings, print CSS and downloadable HTML. Real render/PDF validation remains blocked by environment.
- Ruling: Current user addition of whole-book total/local Chinese TTS implemented; queued per-star coin sequence remains deferred. Total includes available and redeemed stickers in existing pages.
- Ruling: Browser runtime discovery returned no browser; Happy DOM dev dependency used for real Vue event/state integration tests. It is not a visual rendering engine.
- Ruling: Independent WeasyPrint verification attempted in /tmp-only Python venv; missing system libgobject/Pango prevented PDF rendering. No global libraries installed or browser restrictions bypassed.
- Final fresh-context review completed read-only; fixed cache rollback, mode-switch mutation race, independent certificate presets, fixed modal labels with regression tests. Additional guards cover migration failure, auth expiry and unknown schema.
- Task 6 code/test/package verification complete; exact results and remaining environment checks recorded in docs/VERIFICATION.md. No git commit/push/version bump/publication.

- Final evidence: npm test 43/43; npm run pack (vue-tsc + Vite + ZIP/SHA/CRC validation) passed; git diff --check passed. Preview rebuilt via scripts/make-preview.mjs.

- Follow-up authorized: 用户“暂缓的也做”启动逐颗金币音效；本次为明确的小范围追加，不重做前项。先运行 6 项缺失行为失败用例，再实现 playStick(actualCount)、90ms 队列排程、静音取消与节点释放；音频/界面目标测试 20/20 GREEN，typecheck GREEN。
- Follow-up final evidence: npm test 48/48; npm run pack (vue-tsc + Vite + ZIP/SHA/CRC validation) passed; preview rebuilt; git diff --check passed. No version bump/commit/push/publication; physical audio listening remains unverified.

- Release authorization: 用户要求“提交发布新版”，覆盖此前暂不提交／发布的阶段约束。版本定为 0.1.6，按现有 v* 标签 CI 发布到插件仓 GitHub Release 与市场；业务/界面测试纳入 CI，安装使用 npm ci 锁定依赖。仅提交本插件，不更新上层指针。
