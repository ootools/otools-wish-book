# 心愿存折（otools-wish-book）

粉色拟物风格的 OTools 独立插件。每个孩子拥有一本多页存折，每页 32 个贴纸槽；心愿可使用当前孩子整本存折的贴纸跨页兑换。

## 功能

- **八种贴纸**：黄色星（默认）、红色星、橙色星、紫色星、蓝色星、绿色星、彩色星、钻石星。彩色星使用红、橙、黄、绿、青、蓝、紫、粉八色渐变；钻石星由原炫酷星改名，使用金银切面、亮片与闪光动画。已兑换时变灰，系统开启减少动态效果时静态展示。奖励与扣除支持 1 / 3 / 5 快捷数量及 1–999 颗自定义数量（规则同样支持）。从当前页开始，依次处理后续页、前面页；奖励用完现有空槽后自动加页，扣除只使用当前孩子整本存折的同类可用贴纸，余额不足整笔拒绝。
- **组合心愿**：每个心愿可设置多种贴纸数量，按页顺序兑换。任一类型不足就拒绝整笔兑换，不使用其他孩子的余额。兑换后保留原始奖励原因和时间。
- **预设加星规则**：新增、编辑、搜索、排序、启用或停用；所有孩子共用。选择规则后仍可调整本次类型、数量和原因，历史保留原规则快照。
- **可追溯日志**：奖励、扣除、兑换、删除页、删除孩子、旧档导入均保留。按孩子（含已删除孩子）、操作、类型、日期和原因筛选；点击存折贴纸查看其来源和后续操作。删除页、规则或孩子不会删除日志。
- **成长统计**：按天、按周（周一开始）、按月查看柱状图与明细表，默认最近 14 天 / 12 周 / 12 月。获得、扣除和兑换分别统计；兑换不算表现扣分。
- **A4 奖状**：横向 297 × 210 mm，12 mm 安全边距；预设三套矢量版式：金色荣誉「月度星德少年」（30 颗黄星）、蓝色星光「本周进步之星」（5 颗黄星）、绿色成长「成长小达人」（10 颗黄星）。可配置类型、门槛、日期范围、标题、表扬语与颁发人。按期间获得数评选，兑换不影响资格。预览随窗口宽度缩放；未达标时带预览标记，达标后可打印或下载独立 HTML，用系统浏览器打印 / 保存 PDF。
- **总数播报**：右侧显示当前孩子整本存折的星星总数（含已兑换，已扣除或已删页贴纸不在总数内），另列可兑换余额。点击喇叭播报「xxx，你的星星总数当前为 N 颗，加油，你是最棒的！」，仅使用浏览器检测到的本地中文语音；无中文本地语音时显示提示。
- **音效**：奖励每到账一颗星就播放一个金币式上扬短音，小批量间隔 90 毫秒，大批量自动加快（最短 30 毫秒），连续奖励顺接播放；扣除保持每笔一次下滑提示音，兑换、翻页等音效保留。关闭音效立即停止剩余声音，设备本机开关不上传云端。
- **多孩与多页**：页 ID 稳定；删除孩子保留原有倒计时与姓名确认。提交前展示逐页分配及新增页数；提交后保留操作结果条，点击各页查看对应槽位，不重复记账或播放奖励音效。起始页已满/无可扣贴纸时定位首个受影响页；扣空的页面保留。贴纸先记账，再播放可见页动画，翻页或切换孩子不影响已提交目标。

## 孩子头像

打开「孩子设置 → 编辑／添加孩子」，可选内置头像，也可上传 JPG、PNG、WebP，或开启摄像头拍照。图片会居中裁成 256 × 256 JPEG，确认保存前不会上传；摄像头不采集声音，拍摄完成、取消或离开编辑会关闭。

新版的本机模式把压缩图片保存到宿主统一附件库；可读取的照片会随本机 JSON 备份导出。只有明确开启宿主加密同步时，照片才随对应记录同步。云端模式保存时调用 OTools 宿主 `uploadFile`（API 12），由宿主取签名并直传到 xycloud 配置的上传驱动；存折和云端备份只保存图片地址。需部署支持直传的宿主和 xycloud 签名接口；本机头像不需要该能力。

## 界面操作

孩子切换框右侧的三条杠按钮可打开功能菜单，包含存折、心愿、规则、日志、统计、奖状、导出备份与音效开关；其他页面也保留菜单入口。保存状态显示在标题旁。菜单是浮层，点击空白或按 Esc 关闭，不占页面内容高度。

## 存档与恢复

默认「本机」模式，免登录，使用支持统一数据与图片附件的 OTools 宿主。每次加星、扣星、兑换各记一笔；一次加多颗仍是一笔。心愿变更也是独立记录，与兑换保持同一顺序；每个孩子档案、每条加星规则、每个奖状配置分别存储。旧流水保留当时的规则快照。浏览中的孩子和页码只留本机。

旧本机档首次打开时只读导入，原档及旧恢复日志保留。导入可以重试，不用整本覆盖任何一边，也不会把不完整的导入当成新存折。同步须在宿主「数据管理 → 加密同步」显式启用 `wishbook.record.v1`；同步后在插件菜单选择「重新读取本机存档」即可查看。两台设备从同一版账本并发修改时，按宿主冲突提示处理；未选中的分支不计入余额，可导出保留，不自动合并。

封面上的「云端」仍是原有 wishbook 服务，两种模式存档隔离，不双写、不自动搬运。原云端模式的登录、版本迁移和待同步快照恢复逻辑不变；超过其 1 MiB 上限时停止上传，保留本机待同步数据，不裁剪历史。本机模式也不裁剪单笔超出宿主限制的记录。JSON 备份用于留存，当前没有手工导入按钮。

## 登录与身份（仅云端模式，复用 uTools 兼容开放接口）

插件前端**拿不到原始 JWT，也拿不到原用户 uid**：

1. 插件调用 uTools 同款 `window.otools.fetchUserServerTemporaryToken()`（无参数）。宿主在注入层隐藏传入 packid，主窗口用登录态向 xycloud `POST /api/v1/otools/open/temporary-token` 换 `{token, expireIn, openid, nickname, avatar}`。
2. `token` 就是 uTools 服务端 API 里的 `accessToken`。插件服务端仍按原样做 HMAC 签名调 `GET /otools/open/baseinfo`，拿到的 `open_id = HMAC-SHA256(uid|packid, clientSecret)`，不再等于 uid。
3. 官方插件的 `baseinfo` 签名响应里额外带 `uid`；第三方没有该字段。packid 来自令牌记录，插件服务端无法自己指定。
4. 业务数据读写 `POST /wishbook/book/data` 只带 `accessToken`，uid/packid 由服务端从令牌记录解析，请求方无法伪造；该接口与数据表属于独立业务模块 `wishbook`，不在 `otools` 平台模块里。

宿主侧需要 OTools 主仓包含 apiVersion 6 的 uTools 兼容运行时与令牌事件桥，其中 `window.otools.openLoginSettings()` 发 `otools-open-login-settings-request`，主窗口收到后切到设置页用户标签。老宿主回落到 `getAuthCode()`；没有跳转 API 时插件只提示手动打开设置，不影响主体逻辑。

## xycloud 部署

**身份（平台模块）** `xystack/back-end/xycloud/app/_app/otools/`：

- `controller/Open.php`：`temporary-token` / `baseinfo` / `user/login`，uTools 形状不变，补 packid 与官方 uid 返回。
- `service/PluginIdentity.php`：packid 作用域、openid 派生、官方标记判定。
- `service/PluginAccessToken.php`：**平台公共服务**，从 accessToken 解析 uid/packid，所有业务模块共用；不接触宿主 JWT。
- `install/2026-11-23-otools-identity.sql`：仅给 `xy_otools_temp_token` 补 `packid` 列。

**业务（独立模块）** `xystack/back-end/xycloud/app/_app/wishbook/`：

- `controller/Book.php`：`POST /wishbook/book/data`，调用 otools 的 `PluginAccessToken` 解析 uid/packid 后读写。
- `service/BookData.php` + `install/2026-11-23-wishbook-data.sql`：自有表 `xy_wishbook_data`，唯一键 `(cloudId, packid, uid, dataKey)`。
- `install/install.json`、`docs/API.md`、`tests/book_smoke.php`。

上线步骤：

1. 安装 `wishbook` 模块，执行其 `install/2026-11-23-wishbook-data.sql` 建新表（可重复执行）。
2. `xy_otools_temp_token.packid` 列已由旧版 SQL 补过，无需再执行 otools 的 `2026-11-23-otools-identity.sql`；旧的 `xy_otools_identity_data` 表为空，可忽略。
3. 在 otools 模块配置里配置 `clientId` / `clientSecret`（已有 OTools 开放平台配置即可复用）。
4. 在 `xy_otools_plugin` 把本插件记录设为 `official=1, state=2, status=1`，否则 `baseinfo` 不会返回 uid。
5. 已有 `/wishbook/book/data` 路由保持不变。部署 `/otools/upload/prepare` 及驱动签名适配，并配置租户 `uploadDriverFront` 为 OSS 或七牛 Kodo；详情见后端 `otools/docs/DIRECT_UPLOAD.md`。

## 本地开发

```bash
npm install
npm run dev        # http://127.0.0.1:6592
npm test           # 领域、统计、保存、音频与 Vue DOM 流程测试
npm run build      # vue-tsc + vite build -> dist/
npm run pack       # 生成 dist-pack/*.oplg 并校验
node scripts/make-preview.mjs   # 生成可直接在浏览器打开的 preview.html（mock 宿主与 mock 云接口）
```

`preview.html` 只在本地视觉走查时用，不进发布包，已加入 `.gitignore`。

## 验证范围

本次结果见 `docs/VERIFICATION.md`。自动化覆盖真实 Vue 组件在 DOM 模拟环境中的交互；这不替代真实 OTools WebView 的视觉、音频与系统打印检查。当前版本为 0.1.9，包含本机头像、彩色星与钻石星、统一表单和新版奖状，变更说明见 `CHANGELOG.md`。
