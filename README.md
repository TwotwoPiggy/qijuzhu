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

- **方式一：通过 npm 从 GitHub 全局安装（推荐）**
  ```bash
  npm install -g git+https://github.com/TwotwoPiggy/qijuzhu.git
  qijuzhu --version
  ```
  安装完成后即可全局使用 `qijuzhu` 与 `qijuzhu-mcp` 命令。

- **方式二：克隆源码本地链接（便于二次开发）**
  ```bash
  git clone https://github.com/TwotwoPiggy/qijuzhu.git
  cd qijuzhu
  npm link
  ```

- **方式三：导入 `/qijuzhu` Agent Skill（可选）**
  将 [skills/qijuzhu/SKILL.md](skills/qijuzhu/SKILL.md) 复制到你的 AI 客户端技能目录（如 `~/.gemini/antigravity/skills/qijuzhu/SKILL.md`、`~/.claude/skills/qijuzhu/SKILL.md` 或项目内 `.agents/skills/qijuzhu/SKILL.md`）。

### 更新

- **全局安装方式**：重新执行安装命令拉取最新 `main` 分支：
  ```bash
  npm install -g git+https://github.com/TwotwoPiggy/qijuzhu.git
  ```
- **本地源码链接方式**：在本地仓库目录拉取最新代码即可即时生效（无需构建）：
  ```bash
  cd qijuzhu
  git pull origin main
  npm test
  ```

### 卸载

```bash
npm uninstall -g qijuzhu
```

---

## 🚀 快速开始与 CLI 用法

```bash
# 1. 创建永久业务背景档案（支持 --from-git 自动采集改动文件与最新提交）
qijuzhu biz create \
  --title "老渠道仅2023年前订单豁免税号" \
  --why "财务合规审计要求2023年后新单必须强制补录税号" \
  --decisions "按渠道白名单 + 创建时间双条件豁免" \
  --special-logic "仅 channel===Legacy 且 year<2023 跳过校验" \
  --reqs REQ-02 --rules RULE-02 --files src/tax.js

# 2. 为已有档案追加绑定代码文件、符号或替代关系
qijuzhu biz link BIZ-20261128-02 --files src/order.js --symbols validateTaxNo --from-git

# 3. 检索、重建索引与健康审计
qijuzhu biz list --status active
qijuzhu biz reindex --include-git
qijuzhu biz audit

# 4. 反查代码来历（支持行号、文件、符号、BIZ-ID 及调用链穿透）
qijuzhu why src/tax.js:12 --chain 1
qijuzhu why BIZ-20261128-02 --json

# 5. 单文件红线摘要、徽章、Diff 守卫与静态依赖图构建
qijuzhu brief src/tax.js --max-chars 800
qijuzhu badge src/tax.js
qijuzhu audit-diff
qijuzhu graph --save
```

通用选项：所有命令均支持 `--cwd <dir>` 指定目标工作区根目录，以及 `--json` 输出结构化 JSON。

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

## 🤖 MCP Server 工具与接入配置

`qijuzhu` 内置基于 Stdio JSON-RPC 2.0（`protocolVersion: 2024-11-05`）的原生 MCP Server，仅暴露 **2 个核心工具**：

| 工具名称 | 只读 | 职责说明 |
| :--- | :---: | :--- |
| `qijuzhu_biz` | 否 | 管理业务背景档案：`create` / `link` / `list` / `reindex` / `audit` |
| `qijuzhu_why` | 是 | 多模态反查业务背景、源码锚点、Git 历史与调用链红线（支持 `chainDepth` 与 `offset/limit` 分页） |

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

> 配合内置统一技能 [skills/qijuzhu/SKILL.md](skills/qijuzhu/SKILL.md)，Agent 可按意图自动完成「改前反查 (`why`) → 改后建档 (`record`) → 锚点防删改审计 (`audit`)」的完整闭环。

---

## 🎯 内置 Skills 清单

| Skill 名称 | 调用方式 | 路径 | 描述 |
| :--- | :--- | :--- | :--- |
| **`qijuzhu`** | `/qijuzhu` | [skills/qijuzhu/SKILL.md](skills/qijuzhu/SKILL.md) | 起居注 (qijuzhu) 统一入口：代码业务背景反查 (`why`)、任务完成后永久业务档案建档 (`record`)、`supersedes` 口径演化链管理、`@biz`/`@why` 源码锚点固化与防删改审计 |

- **改前反查（Why）**：输入文件、行号、符号名或 `BIZ-ID`，自动聚合源码锚点、生效业务档案（区分 `active` 与 `superseded`）、Git 提交历史及 1~2 跳调用链红线。
- **改后建档（Record）**：任务完成后提炼 `why` / `decisions` / `specialLogic`，默认携带 `fromGit: true` 建档绑定改动文件，维护 `supersedes` 演化链并在关键分支补齐 `// @biz` 注释锚点。
- **健康审计（Audit）**：执行 `biz audit` 与 `audit-diff`，拦截幽灵 `@biz` 引用、失联文件及无授权删改的生效特殊逻辑锚点。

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
