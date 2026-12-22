# 起居注 (qijuzhu)

> **源码业务背景与特殊逻辑双向溯源引擎** —— 专为 AI 研发 Agent（Antigravity / VS Code Copilot / Cursor / Claude Code / Qoder）打造，将散落在沟通记录与老代码里的“为什么这么写”、方案取舍与业务红线固化为代码仓内可版本化的永久档案。  
> 纯 Node.js 原生 ESM 实现，**零外部运行时依赖**，原生提供 CLI 与 Stdio MCP Server（仅 2 个高密度工具：`qijuzhu_biz` 与 `qijuzhu_why`）。

---

## 🏛️ 核心能力

1. **永久业务背景档案（`.qijuzhu/context/BIZ-YYYYMMDD-xx.md`）**：基于标准 YAML Frontmatter + Markdown 三节结构记录业务动因（Why）、关键取舍（Decisions）与特殊逻辑红线（Special Logic），支持 `supersedes` 纵向口径演化链自动废止旧档案。
2. **多语言 `@biz` / `@why` 源码锚点扫描**：支持 TS/JS、Vue、Python、C#、Go、Java、Rust、SQL 等 20+ 语言注释行锚点提取，自动回溯外层函数/类符号，并精准隔离字符串字面量防止误报。
3. **多模态反查与调用链穿透（`qijuzhu why`）**：支持按 `file:line`、`file`、`symbol`、`BIZ-ID` 或关键词反查，结合只读 Git `Biz-Context` Trailer 与 `git log -L` 行级历史，并支持基于 `.qijuzhu/codebase_index.json` 或自动静态依赖扫描的 1~2 跳调用链红线穿透（附带字符预算分页）。
4. **改前低 Token 红线注入与防腐化审计**：
   - `brief` / `badge` 为无业务记录文件提供 **0 Token 零膨胀**保护，仅对命中红线的文件注入折叠摘要或轻量徽章（`⚠️ [BIZ:1, @biz:1]`）；
   - `biz audit` 与 `audit-diff` 静态检测幽灵 `@biz` 锚点、指向已废止口径的旧引用、失联文件及 Git Diff 中无授权删改的特殊逻辑锚点。

---

## 📦 安装与更新指南

> **环境要求**：Node.js `>= 18.0.0`（零外部依赖，无需编译构建）

### 安装

- **方式一：通过 npm 全局安装（推荐）**
  ```bash
  npm install -g qijuzhu
  qijuzhu --version
  ```
  安装完成后即可全局使用 `qijuzhu` 与 `qijuzhu-mcp` 命令（若仅通过 MCP 使用，也可不全局安装，直接在客户端配置 `npx -y qijuzhu mcp`）。

- **方式二：从 GitHub 安装最新 `main` 或本地源码链接（尝鲜 / 二次开发）**
  ```bash
  # 直接从 GitHub 安装最新 main 分支
  npm install -g git+https://github.com/TwotwoPiggy/qijuzhu.git

  # 或克隆源码本地链接
  git clone https://github.com/TwotwoPiggy/qijuzhu.git
  cd qijuzhu
  npm link
  ```

- **方式三：导入 `/qijuzhu` Agent Skill（可选）**
  将 [skills/qijuzhu/SKILL.md](skills/qijuzhu/SKILL.md) 复制到你的 AI 客户端技能目录（如 `~/.gemini/antigravity/skills/qijuzhu/SKILL.md`、`~/.claude/skills/qijuzhu/SKILL.md` 或项目内 `.agents/skills/qijuzhu/SKILL.md`）。

### 更新

- **npm 全局安装方式**：升级到 npm 最新版本：
  ```bash
  npm install -g qijuzhu@latest
  ```
- **GitHub / 本地源码链接方式**：
  ```bash
  # GitHub 方式
  npm install -g git+https://github.com/TwotwoPiggy/qijuzhu.git

  # 本地源码链接方式（拉取即生效，无需构建）
  cd qijuzhu
  git pull origin main
  npm test
  ```

### 卸载

```bash
npm uninstall -g qijuzhu
```

---

## 🤖 MCP Server 工具与接入配置（推荐第一使用方式）

`qijuzhu` 面向 AI Agent 优先设计：**日常开发无需手敲 CLI 命令**，只需在 AI 客户端挂载原生 Stdio MCP Server（JSON-RPC 2.0，`protocolVersion: 2024-11-05`），即可通过以下 **2 个核心工具**完成全链路闭环：

| 工具名称 | 只读 | 职责说明 |
| :--- | :---: | :--- |
| `qijuzhu_biz` | 否 | 管理业务背景档案：`create` / `link` / `list` / `reindex` / `audit` / `audit-diff` |
| `qijuzhu_why` | 是 | 多模态反查业务背景、源码锚点、Git 历史与调用链红线（支持 `chainDepth` 与 `offset/limit` 分页，支持按外部单号 `externalRef` 检索） |

### 客户端配置示例

- **Cursor / Claude Code / Antigravity**（`.mcp.json` / `mcpServers`）：
```json
{
  "mcpServers": {
    "qijuzhu": {
      "command": "npx",
      "args": ["-y", "qijuzhu", "mcp"]
    }
  }
}
```

- **VS Code 工作区**（`.vscode/mcp.json`）：
```json
{
  "servers": {
    "qijuzhu": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "qijuzhu", "mcp", "--cwd", "${workspaceFolder}"]
    }
  }
}
```

- **本地源码直接启动**：
```json
{
  "mcpServers": {
    "qijuzhu": {
      "command": "node",
      "args": ["/path/to/qijuzhu/bin/mcp.js", "--cwd", "/path/to/repo"]
    }
  }
}
```

> 配合内置统一技能 [skills/qijuzhu/SKILL.md](skills/qijuzhu/SKILL.md)，Agent 可按意图自动完成「改前反查 (`why`) → 改后建档 (`create`) → 锚点防删改审计 (`audit-diff` / `audit`)」的完整闭环。

---

## 🧭 Agent 优先工作流（以 PingCode / JIRA 任务开发为例）

`qijuzhu` 不替代项目管理工具（PingCode / JIRA 管排期、指派与需求流转），而是补齐**任务关闭后决策与业务红线沉没在工单里、改代码时看不到**的盲区。配置好 MCP 后，开发人员只需把任务单描述直接粘贴给 AI Agent：

```text
开发者粘贴 PingCode / JIRA 任务描述（如 [PC-1234] 调整订单税号校验逻辑……）
   │
   ▼
① 改前自动查红线
   Agent 调 qijuzhu_why({ target, chainDepth: 1 })
   → 命中历史 @biz/@why 锚点、active/superseded 档案与 Git 历史（无依赖图索引时自动静态扫描）
   → 若新需求与生效红线冲突，先向开发确认，绝不静默删改旧保护逻辑
   │
   ▼
② 按需求编码 + 顺手补锚点
   → 常规代码保持零噪音；关键特殊分支旁补 // @why: ... 或 // @biz <BIZ-ID>: ...
   │
   ▼
③ 改完按需提炼建档（不照抄任务描述）
   Agent 先调 qijuzhu_biz({ action: "list", status: "active" })
   → 推翻/收紧旧规则时自动传 supersedes: ["BIZ-旧ID"]
   → 提炼 why / decisions / specialLogic，调 qijuzhu_biz({
        action: "create", ..., externalRef: "PC-1234", fromGit: true
     })
   → 将返回的 BIZ-ID 写入核心分支的 // @biz 注释
   │
   ▼
④ 收尾自检 + 回填工单
   Agent 调 qijuzhu_biz({ action: "audit-diff" })（必要时辅以 action: "audit"）
   → 在回复末尾列出命中的旧红线与新生成的 BIZ-ID（顺手回填 PingCode 评论，形成双向闭环）
```

### 什么任务需要建档？（防流水账原则）

| 任务类型 | 处理方式 |
| :--- | :--- |
| 业务口径/规则变更、合规/财务约束、选 A 弃 B 的关键取舍、特殊白名单/历史兼容分支、推翻旧规则 | **建档**（`qijuzhu_biz(action: "create")` + 源码 `// @biz`） |
| 局部防坑小技巧、边缘空值兼容 | **不建档**，仅在代码旁写 `// @why: <原因>` |
| 纯 UI 样式微调、文案修改、常规 CRUD、无业务语义机械重构 | **不建档、不加锚点**（0 噪音） |

### 特殊来源与后续变更归档指南（企微 / Teams / 口头变更 / 同单修订）

| 场景 | 开发者怎么给 Agent 说 | Agent 归档策略 |
| :--- | :--- | :--- |
| **企微 / Teams / 口头定口径**（无工单号） | 直接粘贴关键聊天片段或口述 2 句话（说明是谁拍板的） | 剔除寒暄提炼三要素，`externalRef` 统一记 `"<渠道>-<确认人/群名>-<YYYY-MM-DD>"`（如 `"企微-产品张三-2026-12-22"`），回复末尾顺带输出 2~3 行确认语供开发发回群里二次确认 |
| **已有 PingCode 单后续补充细节**（原口径仍成立） | 贴修订后的单号/描述，或说明对哪个文件补充了条件 | 先用 `list(query: "<单号>")` 或 `why("<文件>")` 查出原 `BIZ-ID`，调 `qijuzhu_biz({ action: "link", id, ..., fromGit: true })` 追加新条目与变动文件 |
| **已有 PingCode 单后续推翻/修改口径**（含**工单未更新的口头变更**） | 告知新口径及拍板人（标注原单未更新） | 调 `qijuzhu_biz({ action: "create", supersedes: ["BIZ-旧ID"], externalRef: "PC-1234 (YYYY-MM-DD 口头变更-张三，PingCode未同步)", fromGit: true })`，自动废止旧档案并替换源码 `@biz` 锚点；末尾输出 2 行确认语供开发贴回工单评论或聊天群 |
| **未上线前写错，需原地修订文案** | 说明直接修改刚建的 `BIZ-ID` | 编辑 `.qijuzhu/context/BIZ-xxx.md` 后调 `qijuzhu_biz({ action: "reindex" })` 刷新索引 |

### 团队仓库 `AGENTS.md` / `.cursorrules` 推荐规则模板

把以下内容放进业务仓库根目录的 Agent 规则文件后，开发者连 `/qijuzhu` 都无需每次手动输入：

```markdown
## 任务单（PingCode / JIRA）与口头变更的 qijuzhu 协作规则

收到包含外部单号、任务描述、聊天记录或口述口径的开发请求时，全程优先使用 qijuzhu MCP 工具：

1. **改前查红线**：修改已有逻辑前，先调用 `qijuzhu_why({ target, chainDepth: 1 })` 查关键文件/符号或历史工单号。若发现生效中的 `@biz` / `@why` 红线与新任务冲突，先向开发者确认，禁止擅删保护逻辑。
2. **先查重、再决定追加或演进**：仅在涉及业务规则变更、合规/财务约束、选 A 弃 B 的关键取舍或特殊兼容分支时归档（纯样式/文案/无语义重构不建档；局部小兼容写 `// @why: <原因>`）：
   - 先调 `qijuzhu_biz({ action: "list", status: "active", query: "<单号或关键词>" })` 检查该单号或模块是否已有生效档案：
     - **顺向补充细节**（不否定原口径）→ 调 `qijuzhu_biz({ action: "link", id: "BIZ-原ID", ..., fromGit: true })` 追加（若为口头补充且原单未同步，在条目中注明日期、拍板人及「原单未同步」）。
     - **推翻/修正旧口径** → 调 `qijuzhu_biz({ action: "create", ..., supersedes: ["BIZ-原ID"], fromGit: true })` 建新档废止旧档，并替换源码 `@biz` 锚点。
     - **全新业务口径** → 调 `qijuzhu_biz({ action: "create", title, why, decisions, specialLogic, externalRef, fromGit: true })`。
   - **提炼三要素（勿照抄任务描述或聊天原文）**：无工单号时 `externalRef` 统一记 `"<渠道>-<确认人/群名>-<YYYY-MM-DD>"`（如 `"企微-产品张三-2026-12-22"`）；未说明确认人时先追问一句是谁拍板的。
   - 在最核心的脆弱分支上方补 1 行 `// @biz <BIZ-ID>: <一句话原因>`。
3. **收尾自检与汇报**：调用 `qijuzhu_biz({ action: "audit-diff" })`（必要时辅以 `audit`）确认未误删生效锚点。最终回复末尾列出命中的旧红线及新生成的 `BIZ-ID`；若是企微/Teams/口头变更或原单未同步，额外附一段 2~3 行可直接发回给产品确认（或贴进工单评论）的口径摘要。
```

**常用日常对话示例**：
- 看不懂老代码：`“/qijuzhu 这段为什么加了这个 if？”` → Agent 调 `qijuzhu_why`
- 按 PingCode/JIRA 单号反查：`“/qijuzhu 查一下 PC-1234 当时为什么这么定”` → Agent 调 `qijuzhu_why("PC-1234")` 或 `qijuzhu_biz({ action: "list", query: "PC-1234" })`
- 提交前检查防误删：`“/qijuzhu 检查下这次改动有没有删掉业务红线”` → Agent 调 `qijuzhu_biz({ action: "audit-diff" })`

---

## 🎯 内置 Skills 清单

| Skill 名称 | 调用方式 | 路径 | 描述 |
| :--- | :--- | :--- | :--- |
| **`qijuzhu`** | `/qijuzhu` | [skills/qijuzhu/SKILL.md](skills/qijuzhu/SKILL.md) | 起居注 (qijuzhu) 统一入口：代码业务背景反查 (`why`)、任务完成后永久业务档案建档 (`record`)、`supersedes` 口径演化链管理、`@biz`/`@why` 源码锚点固化与防删改审计 |

- **改前反查（Why）**：输入文件、行号、符号名、`BIZ-ID` 或外部工单号（如 `PC-1234`），自动聚合源码锚点、生效业务档案（区分 `active` 与 `superseded`）、Git 提交历史及 1~2 跳调用链红线。
- **改后建档（Record）**：任务完成后提炼 `why` / `decisions` / `specialLogic`，关联 `externalRef` 并默认携带 `fromGit: true` 建档绑定改动文件，维护 `supersedes` 演化链并在关键分支补齐 `// @biz` 注释锚点。
- **健康审计（Audit）**：通过 MCP 直接执行 `audit-diff` 与 `audit`，拦截无授权删改的生效特殊逻辑锚点、幽灵 `@biz` 引用与失联文件。

---

## 🏷️ 源码 `@biz` / `@why` 锚点规范

在关键分支或脆弱逻辑处写入标准行级注释锚点，即可被 `qijuzhu` 静态捕获并防止后续重构误删：

```ts
export function validateTaxNo(order: Order): boolean {
  // @biz BIZ-20261128-02 [RULE-02]: 仅 2023 年前老渠道历史订单豁免税号校验
  if (order.channel === 'legacy' && order.year < 2023) {
    return true;
  }

  // @why: 兼容旧版导出接口空串入参，避免上游批处理中断
  return Boolean(order.taxNo?.trim());
}
```

- `@biz BIZ-YYYYMMDD-NN [RULE-XX]: <原因>`：强绑定到永久业务背景档案（可在 `audit` 与 `audit-diff` 中校验有效性）。
- `@why [RULE-XX]: <原因>`：轻量级就地特殊逻辑警示，无需建档即可被 `brief` / `why` / `audit-diff` 识别。
- **Git Commit Trailer**：提交信息末尾可附带 `Biz-Context: BIZ-20261128-02`，供 `biz reindex --include-git` 与 `why` 自动关联。

---

## 🛠️ CLI 用法（可选 / 脚本与 CI 集成）

在无 MCP 环境、Git Hook 或 CI 流水线中，也可直接调用 `qijuzhu` CLI：

```bash
# 1. 创建永久业务背景档案（支持 --from-git 自动采集改动文件与最新提交）
qijuzhu biz create \
  --title "老渠道仅2023年前订单豁免税号" \
  --why "财务合规审计要求2023年后新单必须强制补录税号" \
  --decisions "按渠道白名单 + 创建时间双条件豁免" \
  --special-logic "仅 channel===Legacy 且 year<2023 跳过校验" \
  --external-ref "PC-1234" \
  --reqs REQ-02 --rules RULE-02 --files src/tax.js

# 2. 为已有档案追加绑定代码文件、符号或替代关系
qijuzhu biz link BIZ-20261128-02 --files src/order.js --symbols validateTaxNo --from-git

# 3. 检索（支持按外部单号 --query 过滤）、重建索引与健康审计
qijuzhu biz list --status active --query PC-1234
qijuzhu biz reindex --include-git
qijuzhu biz audit

# 4. 反查代码来历（支持行号、文件、符号、BIZ-ID、外部单号及调用链穿透）
qijuzhu why src/tax.js:12 --chain 1
qijuzhu why PC-1234 --json

# 5. 单文件红线摘要、徽章、Diff 守卫与静态依赖图构建
qijuzhu brief src/tax.js --max-chars 800
qijuzhu badge src/tax.js
qijuzhu audit-diff
qijuzhu graph --save
```

通用选项：所有命令均支持 `--cwd <dir>` 指定目标工作区根目录，以及 `--json` 输出结构化 JSON。

---

## 📁 目录结构

```text
qijuzhu/
├── bin/
│   ├── cli.js                  # 零依赖 CLI 主入口 (qijuzhu)
│   └── mcp.js                  # 独立 Stdio MCP Server 入口 (qijuzhu-mcp)
├── src/
│   ├── index.js                # 包主导出入口
│   ├── qijuzhu.js              # 起居注核心业务背景引擎
│   ├── biz-context.js          # 业务上下文档案与双向溯源实现
│   ├── dep-graph.js            # 零依赖多语言静态依赖图分析器
│   ├── tools/
│   │   ├── compat.js           # 声明式参数转标准 JSON Schema 兼容层
│   │   ├── biz-tool.js         # qijuzhu_biz 工具定义
│   │   ├── why-tool.js         # qijuzhu_why 工具定义
│   │   └── registry.js         # 核心工具注册表
│   └── mcp/
│       └── server.js           # 原生 JSON-RPC 2.0 Stdio MCP Server
├── skills/
│   └── qijuzhu/
│       └── SKILL.md            # /qijuzhu 统一技能规范（反查 + 建档 + 审计）
├── test/                       # Node 原生测试套件
└── package.json
```

---

## 🧩 架构特性

- **零外部运行时依赖**：仅使用 Node.js 内置标准库（`fs`、`path`、`child_process`、`url`），无第三方依赖树与构建编译步骤。
- **确定性本地优先**：所有档案、索引（`.qijuzhu/context/index.json`）与依赖图（`.qijuzhu/codebase_index.json`）均以纯文本 / JSON 落盘于项目仓内，可随 Git 协作共享。
- **严格的 Token 护栏**：`brief` 默认按字符上限硬截断并以 `qijuzhu_why` 指针折叠，`why` 默认 `limit: 2400` 分页续读，避免污染 Agent 上下文窗口。
