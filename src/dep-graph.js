import fs from 'fs';
import path from 'path';

const CODEBASE_INDEX_REL = path.join('.qijuzhu', 'codebase_index.json');

const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.qijuzhu',
  'dist',
  'build',
  'coverage',
  'vendor',
  'target',
  '__pycache__',
  'bin',
  'obj',
  '.vscode',
  '.idea',
]);

const SUPPORTED_EXTS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.vue',
  '.py',
  '.go',
  '.cs',
]);

const JS_LIKE_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue']);
const RESOLVE_EXT_ORDER = ['', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue'];
const INDEX_EXT_ORDER = ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue'];

function normalizeRelPath(p = '') {
  return String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').trim();
}

function loadIgnoredDirs(cwd) {
  const ignored = new Set(DEFAULT_IGNORED_DIRS);
  const gitignorePath = path.join(cwd, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    try {
      const lines = fs.readFileSync(gitignorePath, 'utf-8').split('\n');
      for (const raw of lines) {
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
        const clean = trimmed.replace(/^\//, '').replace(/\/$/, '');
        if (clean && !clean.includes('/') && !clean.includes('*')) {
          ignored.add(clean);
        }
      }
    } catch (_) {}
  }
  return ignored;
}

function collectSourceFiles(cwd, maxDepth = 10) {
  if (!cwd || !fs.existsSync(cwd)) return [];
  const ignored = loadIgnoredDirs(cwd);
  const files = [];

  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }

    for (const entry of entries) {
      if (ignored.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) continue;
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > 1024 * 1024) continue;
          const relPath = normalizeRelPath(path.relative(cwd, fullPath));
          if (relPath) files.push(relPath);
        } catch (_) {}
      }
    }
  };

  walk(cwd, 0);
  files.sort();
  return files;
}

function resolveJsRelativeSpecifier(fromFile, rawSpec, fileSet) {
  const spec = String(rawSpec || '').split(/[?#]/)[0].trim();
  if (!spec || (!spec.startsWith('./') && !spec.startsWith('../') && spec !== '.' && spec !== '..')) {
    return null;
  }

  const fromDir = path.posix.dirname(fromFile);
  const rawJoined = fromDir === '.' ? spec : path.posix.join(fromDir, spec);
  const normalized = path.posix.normalize(rawJoined);
  if (!normalized || normalized.startsWith('..')) return null;

  const candidateBase = normalized === '.' ? '' : normalizeRelPath(normalized);

  if (candidateBase) {
    for (const ext of RESOLVE_EXT_ORDER) {
      const candidate = `${candidateBase}${ext}`;
      if (fileSet.has(candidate)) return candidate;
    }

    // 兼容 TS ESM 中写 import './foo.js' 指向 './foo.ts' / './foo.tsx'
    const specExt = path.posix.extname(candidateBase).toLowerCase();
    if (specExt === '.js' || specExt === '.mjs' || specExt === '.cjs') {
      const stem = candidateBase.slice(0, -specExt.length);
      for (const tsExt of ['.ts', '.tsx', '.jsx']) {
        const candidate = `${stem}${tsExt}`;
        if (fileSet.has(candidate)) return candidate;
      }
    }
  }

  for (const ext of INDEX_EXT_ORDER) {
    const candidate = candidateBase ? `${candidateBase}/index${ext}` : `index${ext}`;
    if (fileSet.has(candidate)) return candidate;
  }

  return null;
}

function extractJsLikeDependencies(fromFile, content, fileSet) {
  const deps = new Set();
  const patterns = [
    /\bimport\s+['"](\.[^'"]+)['"]/g,
    /\bimport\s+(?:type\s+)?[^;'"]+?\s+from\s+['"](\.[^'"]+)['"]/g,
    /\bexport\s+(?:\*|\{[^}]*\})\s+from\s+['"](\.[^'"]+)['"]/g,
    /\brequire\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
    /\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  ];

  for (const re of patterns) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(content)) !== null) {
      const resolved = resolveJsRelativeSpecifier(fromFile, match[1], fileSet);
      if (resolved && resolved !== fromFile) {
        deps.add(resolved);
      }
    }
  }

  return [...deps];
}

function resolvePythonRelativeImport(fromFile, dotsAndMod, importedNamesRaw, fileSet) {
  const resolved = new Set();
  const dotMatch = dotsAndMod.match(/^(\.+)(.*)$/);
  if (!dotMatch) return [];

  const dotCount = dotMatch[1].length;
  const modPart = dotMatch[2] || '';

  let baseDir = path.posix.dirname(fromFile);
  for (let i = 1; i < dotCount; i++) {
    if (baseDir === '.' || baseDir === '') {
      return [];
    }
    baseDir = path.posix.dirname(baseDir);
  }

  const joinBase = (sub) => {
    const joined = baseDir === '.' ? sub : path.posix.join(baseDir, sub);
    return normalizeRelPath(path.posix.normalize(joined));
  };

  if (modPart) {
    const modRel = modPart.replace(/\./g, '/');
    const target = joinBase(modRel);
    if (fileSet.has(`${target}.py`)) resolved.add(`${target}.py`);
    if (fileSet.has(`${target}/__init__.py`)) resolved.add(`${target}/__init__.py`);

    // 也兼容 from .pkg import submod
    const names = String(importedNamesRaw || '')
      .replace(/[()]/g, '')
      .split(',')
      .map(s => s.trim().split(/\s+as\s+/i)[0].trim())
      .filter(Boolean);
    for (const name of names) {
      if (name === '*') continue;
      const subTarget = `${target}/${name}`;
      if (fileSet.has(`${subTarget}.py`)) resolved.add(`${subTarget}.py`);
      if (fileSet.has(`${subTarget}/__init__.py`)) resolved.add(`${subTarget}/__init__.py`);
    }
  } else {
    const names = String(importedNamesRaw || '')
      .replace(/[()]/g, '')
      .split(',')
      .map(s => s.trim().split(/\s+as\s+/i)[0].trim())
      .filter(Boolean);
    for (const name of names) {
      if (name === '*') continue;
      const target = joinBase(name);
      if (fileSet.has(`${target}.py`)) resolved.add(`${target}.py`);
      if (fileSet.has(`${target}/__init__.py`)) resolved.add(`${target}/__init__.py`);
    }
    const initFile = joinBase('__init__.py');
    if (fileSet.has(initFile)) resolved.add(initFile);
  }

  resolved.delete(fromFile);
  return [...resolved];
}

function extractPythonDependencies(fromFile, content, fileSet) {
  const deps = new Set();
  const re = /^\s*from\s+(\.+[\w.]*)\s+import\s+([^\n#]+)/gm;
  let match;
  while ((match = re.exec(content)) !== null) {
    for (const dep of resolvePythonRelativeImport(fromFile, match[1], match[2], fileSet)) {
      deps.add(dep);
    }
  }
  return [...deps];
}

/**
 * 零依赖轻量静态依赖图谱扫描器：扫描工作区相对导入并构建双向依赖图
 */
export function buildDependencyGraph(cwd = process.cwd(), options = {}) {
  const maxDepth = options.maxDepth ?? 10;
  const files = collectSourceFiles(cwd, maxDepth);
  const fileSet = new Set(files);

  const depSets = new Map();
  const revSets = new Map();
  for (const rel of files) {
    depSets.set(rel, new Set());
    revSets.set(rel, new Set());
  }

  for (const rel of files) {
    const fullPath = path.join(cwd, rel);
    const ext = path.extname(rel).toLowerCase();
    let content = '';
    try {
      content = fs.readFileSync(fullPath, 'utf-8');
    } catch (_) {
      continue;
    }

    let deps = [];
    if (JS_LIKE_EXTS.has(ext)) {
      deps = extractJsLikeDependencies(rel, content, fileSet);
    } else if (ext === '.py') {
      deps = extractPythonDependencies(rel, content, fileSet);
    }

    for (const dep of deps) {
      if (!fileSet.has(dep) || dep === rel) continue;
      depSets.get(rel).add(dep);
      revSets.get(dep).add(rel);
    }
  }

  const nodes = {};
  for (const rel of files) {
    nodes[rel] = {
      dependencies: [...depSets.get(rel)].sort(),
      dependents: [...revSets.get(rel)].sort(),
    };
  }

  const result = {
    version: 1,
    generatedAt: new Date().toISOString(),
    nodes,
  };

  if (options.save === true) {
    const outPath = path.join(cwd, CODEBASE_INDEX_REL);
    const outDir = path.dirname(outPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf-8');
  }

  return result;
}

/**
 * 优先读取 .qijuzhu/codebase_index.json 中的 nodes；若不存在则在内存中按需构建（零磁盘写入）
 */
export function loadOrBuildDependencyGraph(cwd = process.cwd(), options = {}) {
  const indexPath = path.join(cwd, CODEBASE_INDEX_REL);
  if (fs.existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
      if (parsed?.nodes && typeof parsed.nodes === 'object') {
        return parsed.nodes;
      }
    } catch (_) {}
  }

  return buildDependencyGraph(cwd, { ...options, save: false }).nodes;
}
