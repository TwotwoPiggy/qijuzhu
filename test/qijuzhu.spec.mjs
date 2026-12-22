import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import {
  resolveQijuzhuConfig,
  createBizContext,
  linkBizContext,
  listBizContexts,
  findBizDocument,
  scanCodeAnchors,
  rebuildBizIndex,
  getFileBizBrief,
  getFileBizBadge,
  queryWhy,
  auditBizContext,
  auditDiffBizAnchors,
  syncGitToBizContext,
  buildDependencyGraph,
  createMcpServer,
} from '../src/index.js';

const cliPath = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

function writeWorkspaceFile(root, relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
  return full;
}

describe('起居注 (qijuzhu) 独立双向溯源引擎全链路测试套件', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qijuzhu-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  it('1. 独立建档、同日 ID 递增、link 更新与 supersedes 纵向演化链', () => {
    const fixedDate = new Date('2026-11-28T10:00:00Z');
    const r1 = createBizContext(tmpDir, {
      title: '老渠道全量豁免税号',
      why: '2023年前老渠道历史订单无税号，月结导出报错',
      decisions: '先放开全部老渠道税号校验以应急止血',
      reqs: ['REQ-01'],
      rules: ['RULE-01'],
      files: ['src/tax.js'],
      date: fixedDate,
    });

    assert.strictEqual(r1.success, true);
    assert.strictEqual(r1.id, 'BIZ-20261128-01');
    assert.ok(fs.existsSync(path.join(tmpDir, r1.filePath)));

    const r2 = createBizContext(tmpDir, {
      title: '老渠道仅2023年前订单豁免税号',
      why: '财务合规审计要求2023年后新单必须强制补录税号',
      decisions: '选A弃B：按渠道白名单 + 创建时间<2023-01-01双条件豁免',
      specialLogic: '[RULE-02] 仅 channel===Legacy 且 createdAt<2023-01-01 跳过校验',
      reqs: ['REQ-02'],
      rules: ['RULE-02'],
      files: ['src/tax.js'],
      supersedes: [r1.id],
      date: fixedDate,
    });

    assert.strictEqual(r2.id, 'BIZ-20261128-02');
    assert.deepStrictEqual(r2.supersededUpdated, ['BIZ-20261128-01']);

    const oldDoc = findBizDocument(tmpDir, 'BIZ-20261128-01');
    assert.strictEqual(oldDoc.status, 'superseded');
    assert.deepStrictEqual(oldDoc.supersededBy, ['BIZ-20261128-02']);

    const linked = linkBizContext(tmpDir, 'BIZ-20261128-02', { symbols: ['validateTax'] });
    assert.strictEqual(linked.success, true);
    assert.ok(linked.symbols.includes('validateTax'));

    const activeList = listBizContexts(tmpDir, { status: 'active' });
    assert.strictEqual(activeList.length, 1);
    assert.strictEqual(activeList[0].id, 'BIZ-20261128-02');
  });

  it('2. 多语言 @biz / @why 锚点扫描、外层符号提取与字符串字面量免疫', () => {
    writeWorkspaceFile(tmpDir, 'src/OrderService.cs', [
      'public class OrderService {',
      '  public bool ValidateTaxNo(Order order) {',
      '    // @biz BIZ-20261128-01 [RULE-01]: 老渠道历史单无税号豁免校验',
      '    if (order.IsLegacy) return true;',
      '    return !string.IsNullOrEmpty(order.TaxNo);',
      '  }',
      '}',
    ].join('\n'));

    writeWorkspaceFile(tmpDir, 'src/pay.ts', [
      'export async function handleCallback(evt: any) {',
      '  // @why: 第三方支付回调偶发乱序，必须先判终态再更新',
      '  if (evt.finalized) return;',
      '}',
    ].join('\n'));

    writeWorkspaceFile(tmpDir, 'src/OrderView.vue', [
      '<template>',
      '  <!-- @why: 兼容运营老浏览器，禁用虚拟滚动吸顶 -->',
      '  <div class="table"></div>',
      '</template>',
    ].join('\n'));

    writeWorkspaceFile(tmpDir, 'scripts/reconcile.py', [
      'def run_reconcile(rows):',
      '    # @biz BIZ-20261128-01: 财务对账按分取整防浮点误差',
      '    return sum(int(r * 100) for r in rows)',
    ].join('\n'));

    writeWorkspaceFile(tmpDir, 'src/logger.js', [
      'export function printTip() {',
      '  console.log("  // @biz BIZ-20261128-99: 字符串内假锚点不应命中");',
      "  const sample = '  // @why: 同样在字符串内部不应命中';",
      '  return sample;',
      '}',
    ].join('\n'));

    const anchors = scanCodeAnchors(tmpDir);
    assert.strictEqual(anchors.length, 4);

    const csAnchor = anchors.find(a => a.file === 'src/OrderService.cs');
    assert.strictEqual(csAnchor.kind, 'biz');
    assert.strictEqual(csAnchor.bizId, 'BIZ-20261128-01');
    assert.strictEqual(csAnchor.ruleRef, 'RULE-01');
    assert.strictEqual(csAnchor.line, 3);
    assert.strictEqual(csAnchor.symbol, 'ValidateTaxNo');

    const tsAnchor = anchors.find(a => a.file === 'src/pay.ts');
    assert.strictEqual(tsAnchor.kind, 'why');
    assert.strictEqual(tsAnchor.symbol, 'handleCallback');

    const pyAnchor = anchors.find(a => a.file === 'scripts/reconcile.py');
    assert.strictEqual(pyAnchor.symbol, 'run_reconcile');
  });

  it('3. queryWhy 四模式反查 + 真实 Git Commit Trailer + 行级 git log -L + 分页预算截断', () => {
    const fixedDate = new Date('2026-11-28T10:00:00Z');
    const biz = createBizContext(tmpDir, {
      title: '订单导出防OOM与老渠道豁免',
      why: '百万行月结导出易 OOM 且老渠道无税号',
      decisions: '采用流式分片导出 + 老渠道时间阈值豁免',
      reqs: ['REQ-01'],
      rules: ['RULE-01'],
      files: ['src/export.js'],
      symbols: ['validateTaxNo'],
      date: fixedDate,
    });

    writeWorkspaceFile(tmpDir, 'src/export.js', [
      'export function validateTaxNo(order) {',
      '  // @biz BIZ-20261128-01 [RULE-01]: 老渠道 2023 前订单豁免税号校验',
      '  if (order.channel === "legacy" && order.year < 2023) {',
      '    return true;',
      '  }',
      '  return Boolean(order.taxNo);',
      '}',
    ].join('\n'));

    execFileSync('git', ['init'], { cwd: tmpDir, stdio: 'ignore', windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmpDir, stdio: 'ignore', windowsHide: true });
    execFileSync('git', ['config', 'user.name', 'Tester'], { cwd: tmpDir, stdio: 'ignore', windowsHide: true });
    execFileSync('git', ['add', '.'], { cwd: tmpDir, stdio: 'ignore', windowsHide: true });
    execFileSync('git', ['commit', '-m', 'feat: 订单导出老渠道税号豁免\n\nBiz-Context: BIZ-20261128-01\nReq-Id: REQ-01'], {
      cwd: tmpDir,
      stdio: 'ignore',
      windowsHide: true,
    });

    rebuildBizIndex(tmpDir, { includeGit: true });

    const lineRes = queryWhy(tmpDir, 'src/export.js:3');
    assert.strictEqual(lineRes.found, true);
    assert.strictEqual(lineRes.mode, 'line');
    assert.strictEqual(lineRes.enclosingSymbol, 'validateTaxNo');
    assert.ok(lineRes.content.includes('BIZ-20261128-01'));
    assert.ok(lineRes.content.includes('老渠道 2023 前订单豁免税号校验'));
    assert.ok(lineRes.content.includes('订单导出老渠道税号豁免'));

    const symRes = queryWhy(tmpDir, 'validateTaxNo');
    assert.strictEqual(symRes.found, true);
    assert.strictEqual(symRes.mode, 'symbol_or_keyword');
    assert.ok(symRes.content.includes('BIZ-20261128-01'));

    const bizRes = queryWhy(tmpDir, biz.id);
    assert.strictEqual(bizRes.found, true);
    assert.strictEqual(bizRes.mode, 'biz');
    assert.ok(bizRes.content.includes('src/export.js:L2'));
    assert.ok(bizRes.related.some(r => r.id === 'REQ-01'));

    const pagedRes = queryWhy(tmpDir, 'src/export.js', { limit: 220 });
    assert.strictEqual(pagedRes.found, true);
    assert.strictEqual(pagedRes.truncated, true);
    assert.ok(Number.isInteger(pagedRes.nextOffset));

    const synced = syncGitToBizContext(tmpDir, { bizIds: [biz.id] });
    assert.strictEqual(synced.skipped, false);
    assert.ok(synced.linkedBizIds.includes(biz.id));
  });

  it('4. 内置依赖图谱调用链穿透 (--chain) + 改前红线简报、微徽章与只读零污染', () => {
    const fixedDate = new Date('2026-11-28T10:00:00Z');

    writeWorkspaceFile(tmpDir, 'src/taxValidator.js', [
      'export function validateTax(order) {',
      '  // @biz BIZ-20261128-02 [RULE-02]: 仅2023年前老渠道免税号',
      '  return order.legacy ? true : !!order.taxNo;',
      '}',
    ].join('\n'));

    writeWorkspaceFile(tmpDir, 'src/orderController.js', [
      "import { validateTax } from './taxValidator.js';",
      'export function submitOrder(order) {',
      '  return validateTax(order);',
      '}',
    ].join('\n'));

    writeWorkspaceFile(tmpDir, 'src/pureUtil.js', [
      'export function add(a, b) {',
      '  return a + b;',
      '}',
    ].join('\n'));

    // 未初始化目录：只读查询绝对不创建 .qijuzhu/
    const preWhy = queryWhy(tmpDir, 'src/orderController.js', { chainDepth: 1, includeGit: false });
    assert.strictEqual(preWhy.found, true);
    assert.ok(preWhy.content.includes('src/taxValidator.js'));
    assert.strictEqual(fs.existsSync(path.join(tmpDir, '.qijuzhu')), false, '只读查询不得污染未初始化仓库');

    // 建档与演化链
    createBizContext(tmpDir, {
      title: '旧口径全量免税号',
      why: '早期临时豁免全部老渠道',
      files: ['src/taxValidator.js'],
      date: fixedDate,
    });
    createBizContext(tmpDir, {
      title: '收紧老渠道税号口径',
      why: '财务审计要求仅 2023 年前订单豁免',
      rules: ['RULE-02'],
      files: ['src/taxValidator.js'],
      supersedes: ['BIZ-20261128-01'],
      date: fixedDate,
    });

    // 显式落盘依赖图谱
    const graph = buildDependencyGraph(tmpDir, { save: true });
    assert.ok(fs.existsSync(path.join(tmpDir, '.qijuzhu', 'codebase_index.json')));
    assert.ok(graph.nodes['src/orderController.js'].dependencies.includes('src/taxValidator.js'));
    assert.ok(graph.nodes['src/taxValidator.js'].dependents.includes('src/orderController.js'));

    // 改前红线简报：仅注入 active，过滤 superseded
    const brief = getFileBizBrief(tmpDir, 'src/taxValidator.js');
    assert.ok(brief.includes('BIZ-20261128-02'));
    assert.ok(!brief.includes('旧口径全量免税号'));

    // 微徽章与纯净文件 0 膨胀
    assert.strictEqual(getFileBizBadge(tmpDir, 'src/taxValidator.js'), ' ⚠️ [BIZ:1, @biz:1]');
    assert.strictEqual(getFileBizBadge(tmpDir, 'src/pureUtil.js'), '');
    assert.strictEqual(getFileBizBrief(tmpDir, 'src/pureUtil.js'), '');

    // Token 护栏截断
    const cappedBrief = getFileBizBrief(tmpDir, 'src/taxValidator.js', { maxChars: 240 });
    assert.ok(cappedBrief.length <= 260);
    assert.ok(cappedBrief.includes('Token 护栏已折叠'));

    // 调用链穿透
    const chainRes = queryWhy(tmpDir, 'src/orderController.js', { chainDepth: 1, includeGit: false });
    assert.strictEqual(chainRes.found, true);
    assert.ok(chainRes.content.includes('调用链关联业务红线'));
    assert.ok(chainRes.content.includes('BIZ-20261128-02'));
  });

  it('5. 防腐化审计 auditBizContext + Diff 锚点防删改预检 auditDiffBizAnchors', () => {
    const fixedDate = new Date('2026-11-28T10:00:00Z');
    createBizContext(tmpDir, {
      title: '旧版折扣策略',
      why: '旧促销期特例',
      files: ['src/deletedFile.js'],
      date: fixedDate,
    });
    createBizContext(tmpDir, {
      title: '新版折扣策略',
      why: '统一折扣上限',
      supersedes: ['BIZ-20261128-01'],
      date: fixedDate,
    });

    writeWorkspaceFile(tmpDir, 'src/price.js', [
      'export function calc() {',
      '  // @biz BIZ-20261128-99: 指向不存在档案的幽灵引用',
      '  // @biz BIZ-20261128-01: 仍指向旧版已废止档案',
      '  return 1;',
      '}',
    ].join('\n'));

    const audit = auditBizContext(tmpDir);
    assert.strictEqual(audit.passed, false);
    assert.strictEqual(audit.orphanAnchors.length, 1);
    assert.strictEqual(audit.orphanAnchors[0].bizId, 'BIZ-20261128-99');
    assert.strictEqual(audit.supersededAnchors.length, 1);
    assert.strictEqual(audit.missingFiles.length, 1);
    assert.strictEqual(audit.unlinkedActiveBiz.length, 1);

    // Diff 防删改：删除 superseded 锚点应豁免，删除 active 锚点应拦截
    const diffSample = [
      'diff --git a/src/price.js b/src/price.js',
      '--- a/src/price.js',
      '+++ b/src/price.js',
      '-  // @biz BIZ-20261128-01: 旧口径可删',
      '-  // @biz BIZ-20261128-02: 生效口径不可擅删',
      '-  // @why: 特殊防抖逻辑不可擅删',
    ].join('\n');

    const diffAudit = auditDiffBizAnchors(tmpDir, diffSample);
    assert.strictEqual(diffAudit.passed, false);
    assert.strictEqual(diffAudit.violations.length, 2);
    assert.ok(diffAudit.summary.includes('起居注拦截'));

    // 配置仅读 .qijuzhu/config.json
    writeWorkspaceFile(tmpDir, '.qijuzhu/config.json', JSON.stringify({ whyBudgetChars: 1800 }));
    const cfg = resolveQijuzhuConfig(tmpDir);
    assert.strictEqual(cfg.whyBudgetChars, 1800);
  });

  it('6. CLI (qijuzhu biz / why / brief / badge / graph) 与原生 MCP Server 端到端验证', async () => {
    writeWorkspaceFile(tmpDir, 'src/auth.js', [
      'export function verifyToken(token) {',
      '  // @why: 兼容移动端旧版本 5 分钟时钟漂移',
      '  return Boolean(token);',
      '}',
    ].join('\n'));

    const createOut = execFileSync(process.execPath, [
      cliPath, 'biz', 'create',
      '--title', '移动端 Token 时钟漂移兼容',
      '--why', '部分老安卓机型系统时间慢 3~5 分钟',
      '--external-ref', 'PC-1234',
      '--files', 'src/auth.js',
      '--json',
    ], { cwd: tmpDir, encoding: 'utf-8', windowsHide: true });
    const createJson = JSON.parse(createOut);
    assert.strictEqual(createJson.success, true);
    assert.ok(/^BIZ-\d{8}-01$/.test(createJson.id));

    const whyOut = execFileSync(process.execPath, [
      cliPath, 'why', 'src/auth.js:2', '--no-git', '--json',
    ], { cwd: tmpDir, encoding: 'utf-8', windowsHide: true });
    const whyJson = JSON.parse(whyOut);
    assert.strictEqual(whyJson.found, true);
    assert.ok(whyJson.content.includes('时钟漂移'));
    assert.ok(whyJson.content.includes(createJson.id));

    const badgeOut = execFileSync(process.execPath, [
      cliPath, 'badge', 'src/auth.js', '--json',
    ], { cwd: tmpDir, encoding: 'utf-8', windowsHide: true });
    assert.ok(JSON.parse(badgeOut).badge.includes('BIZ:1'));

    // MCP Server 完整协议验证
    const server = createMcpServer({ cwd: tmpDir });
    const initRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {},
    });
    assert.strictEqual(initRes.result.serverInfo.name, 'qijuzhu');

    const listToolsRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    const toolNames = listToolsRes.result.tools.map(t => t.name);
    assert.deepStrictEqual(toolNames, ['qijuzhu_biz', 'qijuzhu_why']);

    const bizListRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'qijuzhu_biz', arguments: { action: 'list', query: 'PC-1234' } },
    });
    assert.strictEqual(bizListRes.result.isError, false);
    assert.strictEqual(bizListRes.result.structuredContent.items.length, 1);
    assert.strictEqual(bizListRes.result.structuredContent.items[0].externalRef, 'PC-1234');
    assert.ok(bizListRes.result.content[0].text.includes('PC-1234'));

    const diffAuditFailRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 101,
      method: 'tools/call',
      params: {
        name: 'qijuzhu_biz',
        arguments: {
          action: 'audit-diff',
          diffText: [
            'diff --git a/src/auth.js b/src/auth.js',
            '--- a/src/auth.js',
            '+++ b/src/auth.js',
            '-  // @why: 兼容移动端旧版本 5 分钟时钟漂移',
          ].join('\n'),
        },
      },
    });
    assert.strictEqual(diffAuditFailRes.result.isError, false);
    assert.strictEqual(diffAuditFailRes.result.structuredContent.success, false);
    assert.strictEqual(diffAuditFailRes.result.structuredContent.auditDiff.violations.length, 1);
    assert.ok(diffAuditFailRes.result.content[0].text.includes('src/auth.js'));

    const diffAuditPassRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 102,
      method: 'tools/call',
      params: {
        name: 'qijuzhu_biz',
        arguments: {
          action: 'audit-diff',
          diffText: [
            'diff --git a/src/auth.js b/src/auth.js',
            '--- a/src/auth.js',
            '+++ b/src/auth.js',
            '+  // normal comment',
          ].join('\n'),
        },
      },
    });
    assert.strictEqual(diffAuditPassRes.result.isError, false);
    assert.strictEqual(diffAuditPassRes.result.structuredContent.success, true);

    const whyCallRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'qijuzhu_why', arguments: { target: 'verifyToken', includeGit: false } },
    });
    assert.strictEqual(whyCallRes.result.isError, false);
    assert.strictEqual(whyCallRes.result.structuredContent.found, true);
    assert.ok(whyCallRes.result.content[0].text.includes('时钟漂移'));

    const unknownToolRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'unknown_tool', arguments: {} },
    });
    assert.strictEqual(unknownToolRes.error.code, -32601);
  });
});
