#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import * as qijuzhu from '../src/qijuzhu.js';
import * as depGraph from '../src/dep-graph.js';
import { startMcpServer } from '../src/mcp/server.js';

const BOOLEAN_FLAGS = new Set([
  'json',
  'from-git',
  'include-git',
  'no-git',
  'save',
  'help',
  'h',
  'version',
  'v',
]);

const VALUE_FLAGS = new Set([
  'cwd',
  'id',
  'title',
  'why',
  'decisions',
  'special-logic',
  'reqs',
  'rules',
  'files',
  'symbols',
  'commits',
  'supersedes',
  'related-biz',
  'external-ref',
  'superagent-refs',
  'status',
  'query',
  'chain',
  'offset',
  'limit',
  'max-chars',
]);

function readVersion() {
  try {
    const pkgUrl = new URL('../package.json', import.meta.url);
    const pkg = JSON.parse(fs.readFileSync(pkgUrl, 'utf-8'));
    return pkg?.version || '1.0.0';
  } catch (_) {
    return '1.0.0';
  }
}

function parseCliArgs(argv) {
  const positionals = [];
  const flags = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];

    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }

    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        appendFlag(flags, key, val);
        continue;
      }

      const key = token.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }

      if (VALUE_FLAGS.has(key)) {
        if (i + 1 >= argv.length) {
          throw new Error(`选项 --${key} 缺少参数值`);
        }
        appendFlag(flags, key, argv[++i]);
        continue;
      }

      // 未知长选项：若后跟非 '-' 参数则按值处理，否则按布尔处理
      if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        appendFlag(flags, key, argv[++i]);
      } else {
        flags[key] = true;
      }
      continue;
    }

    if (token.startsWith('-') && token.length > 1) {
      const shortKey = token.slice(1);
      if (BOOLEAN_FLAGS.has(shortKey)) {
        flags[shortKey] = true;
        continue;
      }
    }

    positionals.push(token);
  }

  return { positionals, flags };
}

function appendFlag(flags, key, val) {
  if (Object.prototype.hasOwnProperty.call(flags, key)) {
    if (Array.isArray(flags[key])) {
      flags[key].push(val);
    } else {
      flags[key] = [flags[key], val];
    }
  } else {
    flags[key] = val;
  }
}

function getStringFlag(flags, key) {
  const val = flags[key];
  if (val === undefined || val === true) return undefined;
  return Array.isArray(val) ? String(val[val.length - 1]) : String(val);
}

function getListFlag(flags, key) {
  const val = flags[key];
  if (val === undefined || val === true) return undefined;
  const rawList = Array.isArray(val) ? val : [val];
  return rawList
    .flatMap(item => String(item).split(','))
    .map(s => s.trim())
    .filter(Boolean);
}

function getNumberFlag(flags, key) {
  const raw = getStringFlag(flags, key);
  if (raw === undefined) return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`选项 --${key} 需要数字参数，收到: ${raw}`);
  }
  return num;
}

function printHelp(stream = process.stdout) {
  const helpText = `起居注 (qijuzhu) — 源码业务背景与特殊逻辑双向溯源引擎

用法:
  qijuzhu <command> [options]

核心命令:
  biz create --title <t> [options]     创建永久业务背景档案 (BIZ-YYYYMMDD-xx)
  biz link <BIZ-ID> [options]          为已有档案绑定文件、符号、提交或演化链
  biz list [--status <s>] [--query k]  列出业务背景档案 (active|superseded|deprecated|all)
  biz reindex [--include-git]          0-Token 重建 .qijuzhu/context/index.json
  biz audit                            审计幽灵 @biz 锚点、过期引用与失联文件

  why <target> [options]               反查文件/行号/符号/BIZ-ID 对应的业务背景与红线
    --chain <0|1|2>                    沿调用链穿透上下游红线跳数 (默认 0)
    --no-git                           跳过只读 Git Trailer / 行历史检索
    --offset <n> --limit <n>           分页续读偏移量与字符预算 (默认 2400)

  brief <file> [--max-chars <n>]       提取单文件超轻量业务红线摘要 (无记录返回空)
  badge <file>                         输出单文件微预警徽章 (如 ⚠️ [BIZ:1, @biz:1])
  audit-diff                           静态扫描 Git Diff，拦截未授权删改 @biz/@why 锚点
  graph [--save]                       构建项目静态依赖图 (可保存至 .qijuzhu/codebase_index.json)
  mcp [--cwd <dir>]                    启动零依赖 stdio MCP Server

通用选项:
  --cwd <dir>                          指定目标工作区根目录 (默认当前目录)
  --json                               以 JSON 格式输出结构化结果
  -v, --version / version              显示版本号
  -h, --help / help                    显示本帮助信息
`;
  stream.write(helpText);
}

function failWithUsage(message, stream = process.stderr) {
  stream.write(`[qijuzhu] 错误: ${message}\n\n`);
  printHelp(stream);
  process.exit(1);
}

function outputResult(data, textFormatter, asJson) {
  if (asJson) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }
  const text = textFormatter(data);
  if (text) {
    process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
  }
}

function handleBizCommand(subArgs, flags, cwd) {
  const subCmd = subArgs[0];
  const asJson = Boolean(flags.json);

  if (!subCmd) {
    failWithUsage('请指定 biz 子命令: create | link | list | reindex | audit');
  }

  if (subCmd === 'create') {
    const title = getStringFlag(flags, 'title');
    if (!title) {
      failWithUsage('biz create 缺少必填参数 --title <t>');
    }
    const payload = {
      title,
      ...(getStringFlag(flags, 'id') ? { id: getStringFlag(flags, 'id') } : {}),
      ...(getStringFlag(flags, 'why') ? { why: getStringFlag(flags, 'why') } : {}),
      ...(getStringFlag(flags, 'decisions') ? { decisions: getStringFlag(flags, 'decisions') } : {}),
      ...(getStringFlag(flags, 'special-logic') ? { specialLogic: getStringFlag(flags, 'special-logic') } : {}),
      ...(getListFlag(flags, 'reqs') ? { reqs: getListFlag(flags, 'reqs') } : {}),
      ...(getListFlag(flags, 'rules') ? { rules: getListFlag(flags, 'rules') } : {}),
      ...(getListFlag(flags, 'files') ? { files: getListFlag(flags, 'files') } : {}),
      ...(getListFlag(flags, 'symbols') ? { symbols: getListFlag(flags, 'symbols') } : {}),
      ...(getListFlag(flags, 'commits') ? { commits: getListFlag(flags, 'commits') } : {}),
      ...(getListFlag(flags, 'supersedes') ? { supersedes: getListFlag(flags, 'supersedes') } : {}),
      ...(getListFlag(flags, 'related-biz') ? { relatedBiz: getListFlag(flags, 'related-biz') } : {}),
      ...(getStringFlag(flags, 'external-ref') ? { externalRef: getStringFlag(flags, 'external-ref') } : {}),
      ...(getListFlag(flags, 'superagent-refs') ? { superagentRefs: getListFlag(flags, 'superagent-refs') } : {}),
      ...(getStringFlag(flags, 'status') ? { status: getStringFlag(flags, 'status') } : {}),
      fromGit: Boolean(flags['from-git']),
    };
    const res = qijuzhu.createBizContext(cwd, payload);
    outputResult(res, (r) => {
      const sup = (r.supersededUpdated || []).length > 0
        ? `（已将旧口径 ${r.supersededUpdated.join(', ')} 标记为 superseded）`
        : '';
      return `✅ 已创建业务背景档案 [${r.id}] -> ${r.filePath}${sup}`;
    }, asJson);
    return;
  }

  if (subCmd === 'link') {
    const bizId = subArgs[1] || getStringFlag(flags, 'id');
    if (!bizId) {
      failWithUsage('biz link 缺少必填参数 <BIZ-ID>');
    }
    const linkData = {
      ...(getListFlag(flags, 'files') ? { files: getListFlag(flags, 'files') } : {}),
      ...(getListFlag(flags, 'symbols') ? { symbols: getListFlag(flags, 'symbols') } : {}),
      ...(getListFlag(flags, 'commits') ? { commits: getListFlag(flags, 'commits') } : {}),
      ...(getListFlag(flags, 'reqs') ? { reqs: getListFlag(flags, 'reqs') } : {}),
      ...(getListFlag(flags, 'rules') ? { rules: getListFlag(flags, 'rules') } : {}),
      ...(getStringFlag(flags, 'why') ? { why: getStringFlag(flags, 'why') } : {}),
      ...(getStringFlag(flags, 'decisions') ? { decisions: getStringFlag(flags, 'decisions') } : {}),
      ...(getStringFlag(flags, 'special-logic') ? { specialLogic: getStringFlag(flags, 'special-logic') } : {}),
      ...(getListFlag(flags, 'supersedes') ? { supersedes: getListFlag(flags, 'supersedes') } : {}),
      ...(getListFlag(flags, 'related-biz') ? { relatedBiz: getListFlag(flags, 'related-biz') } : {}),
      ...(getStringFlag(flags, 'status') ? { status: getStringFlag(flags, 'status') } : {}),
      fromGit: Boolean(flags['from-git']),
    };
    const res = qijuzhu.linkBizContext(cwd, bizId, linkData);
    outputResult(res, (r) => {
      if (!r.success) return `⚠️ ${r.message || `未找到档案 ${bizId}`}`;
      return `✅ 已更新 [${r.id}] 关联坐标（文件 ${r.files.length} 个 / 符号 ${r.symbols.length} 个 / 提交 ${r.commits.length} 个）`;
    }, asJson);
    if (!res.success && !asJson) process.exit(1);
    return;
  }

  if (subCmd === 'list') {
    const items = qijuzhu.listBizContexts(cwd, {
      status: getStringFlag(flags, 'status'),
      query: getStringFlag(flags, 'query'),
    });
    outputResult({ success: true, action: 'list', items }, (r) => {
      if (r.items.length === 0) return '📚 当前尚无匹配的业务背景档案。';
      return [
        `📚 业务背景档案列表 (共 ${r.items.length} 条):`,
        ...r.items.map(i => `- [${i.id}] (${i.status}) ${i.title} [文件: ${i.files.length}]`),
      ].join('\n');
    }, asJson);
    return;
  }

  if (subCmd === 'reindex') {
    const idx = qijuzhu.rebuildBizIndex(cwd, { includeGit: Boolean(flags['include-git']) });
    outputResult({ success: true, action: 'reindex', stats: idx.stats }, (r) => (
      `✅ 已完成 0-Token 索引重建（档案 ${r.stats.totalBiz} 条，源码锚点 ${r.stats.totalAnchors} 处，关联文件 ${r.stats.linkedFiles} 个）`
    ), asJson);
    return;
  }

  if (subCmd === 'audit') {
    const audit = qijuzhu.auditBizContext(cwd);
    outputResult(audit, (a) => {
      const lines = [
        `${a.passed ? '✅ 审计通过' : '⚠️ 审计发现异常'} | 档案: ${a.stats?.totalBiz ?? 0} (生效 ${a.stats?.activeBiz ?? 0}) | 源码锚点: ${a.stats?.totalAnchors ?? 0}`,
      ];
      if ((a.orphanAnchors || []).length > 0) {
        lines.push(`- 幽灵 @biz 锚点 (${a.orphanAnchors.length}): ${a.orphanAnchors.map(x => `${x.file}:L${x.line}->${x.bizId}`).join(', ')}`);
      }
      if ((a.supersededAnchors || []).length > 0) {
        lines.push(`- 已废止旧口径锚点 (${a.supersededAnchors.length}): ${a.supersededAnchors.map(x => `${x.file}:L${x.line}->${x.bizId}`).join(', ')}`);
      }
      if ((a.missingFiles || []).length > 0) {
        lines.push(`- 失联文件路径 (${a.missingFiles.length}): ${a.missingFiles.map(x => `${x.bizId}:${x.file}`).join(', ')}`);
      }
      if ((a.unlinkedActiveBiz || []).length > 0) {
        lines.push(`- 尚未绑定代码的生效档案 (${a.unlinkedActiveBiz.length}): ${a.unlinkedActiveBiz.map(x => x.id).join(', ')}`);
      }
      return lines.join('\n');
    }, asJson);
    return;
  }

  failWithUsage(`未知的 biz 子命令: ${subCmd}`);
}

function handleGraphCommand(flags, cwd) {
  const asJson = Boolean(flags.json);
  const save = Boolean(flags.save);
  const buildFn = depGraph.buildCodebaseIndex
    || depGraph.buildDepGraph
    || depGraph.buildDependencyGraph
    || depGraph.generateCodebaseIndex
    || depGraph.analyzeDependencies;

  if (typeof buildFn !== 'function') {
    throw new Error('dep-graph 模块未提供依赖图构建函数');
  }

  const graph = buildFn(cwd, { save });
  let savedPath = graph?.indexPath || graph?.filePath || null;

  if (save && !savedPath && typeof depGraph.saveCodebaseIndex === 'function') {
    const saved = depGraph.saveCodebaseIndex(cwd, graph);
    savedPath = typeof saved === 'string' ? saved : (saved?.indexPath || saved?.filePath || path.join('.qijuzhu', 'codebase_index.json'));
  } else if (save && !savedPath) {
    const outPath = path.join(cwd, '.qijuzhu', 'codebase_index.json');
    if (fs.existsSync(outPath)) {
      savedPath = '.qijuzhu/codebase_index.json';
    }
  }

  const nodeCount = graph?.nodes ? Object.keys(graph.nodes).length : (graph?.stats?.totalFiles ?? 0);
  const payload = {
    success: true,
    saved: save,
    ...(savedPath ? { indexPath: savedPath } : {}),
    nodeCount,
    ...graph,
  };

  outputResult(payload, (r) => {
    const saveNote = save ? `，已保存至 ${r.indexPath || '.qijuzhu/codebase_index.json'}` : '';
    return `✅ 依赖图构建完成（共 ${r.nodeCount} 个节点${saveNote}）`;
  }, asJson);
}

function main() {
  const { positionals, flags } = parseCliArgs(process.argv.slice(2));
  const cmd = positionals[0];
  const asJson = Boolean(flags.json);
  const cwd = getStringFlag(flags, 'cwd') ? path.resolve(getStringFlag(flags, 'cwd')) : process.cwd();

  if (flags.version || flags.v || cmd === 'version') {
    const version = readVersion();
    outputResult({ version }, () => `qijuzhu v${version}`, asJson);
    return;
  }

  if (flags.help || flags.h || cmd === 'help' || !cmd) {
    printHelp(process.stdout);
    return;
  }

  if (cmd === 'biz') {
    handleBizCommand(positionals.slice(1), flags, cwd);
    return;
  }

  if (cmd === 'why') {
    const target = positionals[1];
    if (!target) {
      failWithUsage('why 命令缺少必填参数 <target>');
    }
    const chainDepth = getNumberFlag(flags, 'chain');
    const offset = getNumberFlag(flags, 'offset');
    const limit = getNumberFlag(flags, 'limit');
    const res = qijuzhu.queryWhy(cwd, target, {
      ...(chainDepth !== undefined ? { chainDepth } : {}),
      includeGit: !flags['no-git'],
      ...(offset !== undefined ? { offset } : {}),
      ...(limit !== undefined ? { limit } : {}),
    });
    outputResult(res, (r) => {
      if (!r.found) return `⚠️ ${r.message || '未检索到关联业务背景'}`;
      const hint = r.truncated
        ? `\n\n📄 [已截断 ${r.offset}~${r.offset + r.content.length}/${r.totalLength}，传 --offset ${r.nextOffset} 可续读]`
        : '';
      return `${r.content}${hint}`;
    }, asJson);
    return;
  }

  if (cmd === 'brief') {
    const file = positionals[1];
    if (!file) {
      failWithUsage('brief 命令缺少必填参数 <file>');
    }
    const maxChars = getNumberFlag(flags, 'max-chars');
    const brief = qijuzhu.getFileBizBrief(cwd, file, {
      ...(maxChars !== undefined ? { maxChars } : {}),
      respectAutoInject: false,
    });
    outputResult({ file, found: Boolean(brief), brief }, (r) => r.brief || '', asJson);
    return;
  }

  if (cmd === 'badge') {
    const file = positionals[1];
    if (!file) {
      failWithUsage('badge 命令缺少必填参数 <file>');
    }
    const badge = qijuzhu.getFileBizBadge(cwd, file);
    outputResult({ file, hasBadge: Boolean(badge), badge }, (r) => r.badge.trim(), asJson);
    return;
  }

  if (cmd === 'audit-diff') {
    const auditDiffFn = qijuzhu.auditDiffBizAnchors || qijuzhu.auditDiff;
    if (typeof auditDiffFn !== 'function') {
      throw new Error('qijuzhu 核心模块未提供 auditDiffBizAnchors 函数');
    }
    const res = auditDiffFn(cwd);
    outputResult(res, (r) => {
      const lines = [r.summary || (r.passed ? '✅ Diff @biz/@why 锚点审计通过' : '❌ Diff 检测到未授权锚点变更')];
      for (const v of r.violations || []) {
        lines.push(`- ${v.file}: ${v.title} (${v.reason})`);
      }
      return lines.join('\n');
    }, asJson);
    return;
  }

  if (cmd === 'graph') {
    handleGraphCommand(flags, cwd);
    return;
  }

  if (cmd === 'mcp') {
    startMcpServer({ cwd });
    return;
  }

  failWithUsage(`未知命令: ${cmd}`);
}

try {
  main();
} catch (err) {
  process.stderr.write(`[qijuzhu] ${err?.message || err}\n`);
  process.exit(1);
}
