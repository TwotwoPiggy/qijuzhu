---
name: qijuzhu
description: 起居注 (qijuzhu) 统一入口：代码业务背景反查 (why)、任务完成后永久业务档案建档 (record)、supersedes 口径演化链管理、@biz/@why 源码锚点固化与防删改审计
---

# `/qijuzhu` — 起居注：代码业务背景与特殊逻辑双向溯源

起居注负责把散落在沟通记录与老代码里的「为什么这么写」「方案取舍」「业务红线」固化为代码仓内可版本化的永久档案（`.qijuzhu/context/BIZ-YYYYMMDD-xx.md`）。优先调用 MCP 工具 **`qijuzhu_why` / `qijuzhu_biz`**（无 MCP 时自动降级 CLI `qijuzhu ... --json`）。

## 一、意图路由

| 场景 / 意图 | 优先 MCP 工具 | 备用 CLI |
| :--- | :--- | :--- |
| 改前查红线 / 问“这段代码为什么这么写” | `qijuzhu_why({ target, chainDepth })` | `qijuzhu why <target> [--chain 1] --json` |
| 改后建档 / 沉淀永久业务背景与取舍 | `qijuzhu_biz({ action: "create", ..., fromGit: true })` | `qijuzhu biz create --title ... --from-git --json` |
| 为已有档案补充关联文件 / 符号 / 提交 | `qijuzhu_biz({ action: "link", id, fromGit: true })` | `qijuzhu biz link <BIZ-ID> --from-git --json` |
| 查看全部 / 生效业务档案 | `qijuzhu_biz({ action: "list", status: "active" })` | `qijuzhu biz list --status active --json` |
| 重建倒排索引 / 审计幽灵引用 | `qijuzhu_biz({ action: "reindex" \| "audit" })` | `qijuzhu biz reindex` / `qijuzhu biz audit` |
| 提交前检测是否误删 `@biz`/`@why` 锚点 | — | `qijuzhu audit-diff` |

---

## 二、改前反查规范（Why）

1. 识别查询目标：`path/to/file.ts:45`（行/行段）、`path/to/file.ts`（文件）、`ValidateTaxNo`（符号/关键词）或 `BIZ-20261217-01`（档案 ID）。
2. 默认 `chainDepth: 0` 保持低 Token 消耗；追问上下游影响或本文件未命中时传 `chainDepth: 1`（最大 `2`）穿透调用链。
3. 回答清晰提炼三点：**① 源码 `@biz`/`@why` 锚点**、**② 生效业务背景与取舍（明确区分 `active` 与已废止 `superseded`）**、**③ 相关 Git 提交历史**。需要展开关联档案时继续调用 `qijuzhu_why("<BIZ-ID>")`。

---

## 三、改后建档规范（Record）

1. **按需建档**：涉及业务口径变更、合规/财务约束、选 A 弃 B 的关键取舍、历史兼容特殊分支时建档；纯样式/无业务语义的机械重构无需建档（局部提醒直接写 `// @why: <原因>`）。
2. **维护口径演化链**：若本次改动推翻或收紧旧规则，先查 `list(status: "active")` 定位旧 ID，建档时传 `supersedes: ["BIZ-旧ID"]` 自动将旧档案标记为 `superseded`。
3. **提炼三要素 + 自动绑定**：填写 `title`、`why`（动因）、`decisions`（取舍）、`specialLogic`（不可擅删的边界条件），默认带 `fromGit: true` 自动绑定改动文件与最新提交。
4. **固化锚点与收尾自检**：拿到 `BIZ-YYYYMMDD-xx` 后，在最核心的脆弱分支上方补 1 行注释 `// @biz BIZ-20261217-01: <一句话原因>`，提交前可运行 `audit` 或 `qijuzhu audit-diff` 防误删。
