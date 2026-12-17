#!/usr/bin/env node
import path from 'path';
import { startMcpServer } from '../src/mcp/server.js';

function parseArgs(argv) {
  let cwd = process.cwd();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cwd') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('缺少 --cwd 参数值');
      }
      cwd = path.resolve(next);
      i++;
    } else if (arg.startsWith('--cwd=')) {
      const val = arg.slice('--cwd='.length);
      if (!val) {
        throw new Error('缺少 --cwd 参数值');
      }
      cwd = path.resolve(val);
    }
  }
  return { cwd };
}

try {
  const { cwd } = parseArgs(process.argv.slice(2));
  startMcpServer({ cwd });
} catch (err) {
  process.stderr.write(`[qijuzhu-mcp] ${err?.message || err}\n`);
  process.exit(1);
}
