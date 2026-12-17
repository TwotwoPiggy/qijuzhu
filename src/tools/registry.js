import { createBizTool } from './biz-tool.js';
import { createWhyTool } from './why-tool.js';

export { createBizTool, createWhyTool };

export function createCoreTools(config = {}) {
  return [createBizTool(config), createWhyTool(config)];
}
