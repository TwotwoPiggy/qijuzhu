/**
 * 工具定义兼容层：将声明式参数映射为标准 MCP JSON Schema
 */
export function defineTool(spec = {}) {
  const properties = {};
  const required = [];

  for (const [key, param] of Object.entries(spec.parameters || {})) {
    if (!param || typeof param !== 'object') continue;
    const { required: isRequired, ...schemaFields } = param;
    properties[key] = { ...schemaFields };
    if (isRequired === true) {
      required.push(key);
    }
  }

  const inputSchema = spec.inputSchema || {
    type: 'object',
    properties,
    required,
  };

  return {
    name: spec.name,
    description: spec.description || '',
    annotations: spec.annotations || {},
    inputSchema,
    readOnly: Boolean(spec.annotations?.readOnlyHint),
    riskLevel: spec.riskLevel || 'low',
    output: spec.output,
    execute: spec.execute,
  };
}
