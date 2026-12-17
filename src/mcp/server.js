import fs from 'fs';
import { createCoreTools } from '../tools/registry.js';

const PROTOCOL_VERSION = '2024-11-05';

function readPackageVersion() {
  try {
    const pkgUrl = new URL('../../package.json', import.meta.url);
    const parsed = JSON.parse(fs.readFileSync(pkgUrl, 'utf-8'));
    return parsed?.version || '1.0.0';
  } catch (_) {
    return '1.0.0';
  }
}

function makeError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: err,
  };
}

/**
 * 创建原生零依赖 MCP Server 实例
 */
export function createMcpServer(options = {}) {
  const defaultCwd = options.cwd || process.cwd();
  const tools = Array.isArray(options.tools) ? options.tools : createCoreTools({ cwd: defaultCwd });
  const toolMap = new Map(tools.map(t => [t.name, t]));
  const version = options.version || readPackageVersion();

  async function handleRequest(msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.method !== 'string') {
      return makeError(msg?.id, -32600, 'Invalid Request');
    }

    const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
    const { method, params = {} } = msg;

    if (method === 'initialize') {
      if (!hasId) return null;
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: 'qijuzhu',
            version,
          },
        },
      };
    }

    if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
      return hasId ? { jsonrpc: '2.0', id: msg.id, result: {} } : null;
    }

    if (method === 'ping') {
      return hasId ? { jsonrpc: '2.0', id: msg.id, result: {} } : null;
    }

    if (method === 'tools/list') {
      if (!hasId) return null;
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          tools: tools.map(t => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: t.annotations,
          })),
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = (params?.arguments && typeof params.arguments === 'object') ? params.arguments : {};
      const tool = toolMap.get(toolName);

      if (!tool) {
        return hasId ? makeError(msg.id, -32601, `Unknown tool: ${String(toolName || '')}`) : null;
      }

      try {
        const result = await tool.execute(toolArgs, { cwd: toolArgs.cwd || defaultCwd });
        const content = typeof tool.output?.render === 'function'
          ? tool.output.render(toolArgs, result)
          : [{ type: 'text', text: JSON.stringify(result, null, 2) }];

        if (!hasId) return null;
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content,
            structuredContent: result,
            isError: false,
          },
        };
      } catch (err) {
        if (!hasId) return null;
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [{ type: 'text', text: err?.message || String(err) }],
            isError: true,
          },
        };
      }
    }

    if (!hasId) return null;
    return makeError(msg.id, -32601, `Method not found: ${method}`);
  }

  return {
    tools,
    handleRequest,
    handleMessage: handleRequest,
  };
}

/**
 * 启动基于 stdio 的 JSON-RPC 2.0 MCP Server
 */
export function startMcpServer(options = {}) {
  const server = createMcpServer(options);
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  let buffer = '';

  const writeResponse = (res) => {
    if (res !== null && res !== undefined) {
      output.write(`${JSON.stringify(res)}\n`);
    }
  };

  let chain = Promise.resolve();

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    chain = chain.then(async () => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (err) {
        writeResponse(makeError(null, -32700, `Parse error: ${err?.message || 'Invalid JSON'}`));
        return;
      }

      if (Array.isArray(msg)) {
        const responses = [];
        for (const item of msg) {
          const r = await server.handleRequest(item);
          if (r !== null && r !== undefined) responses.push(r);
        }
        if (responses.length > 0) {
          output.write(`${JSON.stringify(responses)}\n`);
        }
        return;
      }

      const res = await server.handleRequest(msg);
      writeResponse(res);
    }).catch((err) => {
      process.stderr.write(`[qijuzhu-mcp] Internal error: ${err?.stack || err?.message || err}\n`);
    });
  };

  input.setEncoding('utf-8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let nlIdx;
    while ((nlIdx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nlIdx);
      buffer = buffer.slice(nlIdx + 1);
      processLine(line);
    }
  });

  input.on('end', () => {
    if (buffer.trim()) {
      processLine(buffer);
      buffer = '';
    }
  });

  if (typeof input.resume === 'function') {
    input.resume();
  }

  return server;
}
