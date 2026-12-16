import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, posix } from 'node:path';
import { parse } from '@babel/parser';

const [baseline = '2f4034a', output] = process.argv.slice(2);
const elements = new Set(['button', 'input', 'select', 'textarea', 'form', 'a', 'summary', 'NavLink', 'Link']);
const custom = new Set(['Tabs', 'Drawer', 'DataTable', 'ErrorState', 'ApiErrorState']);
const baseDir = new URL('../', import.meta.url);

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (!node.type) return;
  visit(node);
  for (const child of Object.values(node)) walk(child, visit);
}

function catalog(reader) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    let source;
    try { source = reader(file); } catch { return null; }
    const record = { imports: new Map(), controls: [], tabs: [], routes: [] };
    modules.set(file, record);
    const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] });
    for (const node of ast.program.body) {
      if (node.type !== 'ImportDeclaration' || !node.source.value.startsWith('.')) continue;
      const path = posix.normalize(posix.join(dirname(file).replaceAll('\\', '/'), node.source.value));
      const resolved = [path, path + '.jsx', path + '.js'].find(candidate => /\.jsx?$/.test(candidate) && load(candidate));
      if (resolved) for (const imported of node.specifiers) record.imports.set(imported.local.name, resolved);
    }
    walk(ast, node => {
      if (node.type !== 'JSXElement') return;
      const opening = node.openingElement;
      if (opening.name.type !== 'JSXIdentifier') return;
      const tag = opening.name.name;
      const attributes = Object.fromEntries(opening.attributes.filter(attr => attr.type === 'JSXAttribute').map(attr => [attr.name.name, attr.value]));
      const value = name => attributes[name]?.value ?? attributes[name]?.expression?.name;
      const expression = name => {
        const attr = attributes[name];
        return attr?.type === 'JSXExpressionContainer' ? source.slice(attr.expression.start, attr.expression.end) : attr?.value;
      };
      if (file === 'src/App.jsx' && tag === 'Route' && typeof value('path') === 'string' && !['*', '/'].includes(value('path'))) {
        const route = value('path').replace(/^\//, '');
        const leaves = [];
        walk(attributes.element?.expression, pathNode => {
          if (pathNode.type === 'JSXOpeningElement' && record.imports.has(pathNode.name.name)) leaves.push(record.imports.get(pathNode.name.name));
        });
        record.routes.push({ route, files: leaves });
      }
      if (tag === 'Tabs') {
        walk(attributes.tabs?.expression, child => {
          if (child.type === 'ObjectProperty' && child.key.name === 'label' && child.value.type === 'StringLiteral') {
            record.tabs.push(child.value.value);
          }
        });
        if (attributes.tabs?.expression?.type === 'Identifier') {
          const identifier = attributes.tabs.expression.name;
          walk(ast, candidate => {
            if (candidate.type !== 'VariableDeclarator' || candidate.id?.name !== identifier) return;
            walk(candidate.init, tab => {
              if (tab.type === 'ObjectProperty' && tab.key.name === 'label' && tab.value.type === 'StringLiteral') record.tabs.push(tab.value.value);
            });
          });
        }
      }
      if (!elements.has(tag) && !custom.has(tag)) return;
      const directText = node.children.filter(child => child.type === 'JSXText').map(child => child.value.trim()).filter(Boolean).join(' ');
      const text = value('aria-label') || value('placeholder') || value('title') || directText || expression('to') || expression('name') || value('type') || tag;
      const binding = ['onClick', 'onSubmit', 'onChange', 'onRowClick', 'onClose', 'onRetry', 'onPageChange'].filter(name => attributes[name]);
      const primary = binding[0] && expression(binding[0]);
      record.controls.push({
        file, line: opening.loc.start.line, col: opening.loc.start.column + 1, tag, text: String(text),
        binding: primary ? `${binding.join(', ')} · ${primary}` : binding.join(', ') || (expression('to') || expression('href') ? 'navigation' : 'native / enclosing form'),
      });
    });
    return record;
  }

  const app = load('src/App.jsx');
  const filesByPage = new Map();
  function include(file, page) {
    const pages = filesByPage.get(file) || new Set();
    if (pages.has(page)) return;
    pages.add(page);
    filesByPage.set(file, pages);
    for (const child of modules.get(file).imports.values()) include(child, page);
  }
  for (const route of app.routes) for (const file of route.files) if (!file.endsWith('ProtectedRoute.jsx')) include(file, `/${route.route}`);
  for (const entry of ['AppShell', 'ProtectedRoute']) include(app.imports.get(entry), 'Shared shell');
  const controls = [...filesByPage].flatMap(([file, pages]) => modules.get(file).controls.map(control => ({ ...control, pages: [...pages] })));
  const tabs = [...filesByPage].flatMap(([file]) => modules.get(file).tabs.map(label => ({ file, label })));
  return { files: filesByPage.size, routes: app.routes.length, controls, tabs };
}

const original = catalog(file => execFileSync('git', ['show', `${baseline}:frontend/${file}`], {
  cwd: baseDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
}));
const current = catalog(file => readFileSync(new URL(file, baseDir), 'utf8'));
const cell = text => String(text).replaceAll('|', '&#124;').replaceAll('<', '&lt;').replace(/\s+/g, ' ').slice(0, 155);
const lines = [
  '# Frontend interaction matrix', '',
  `The static inventory covers ${current.routes} named routes and ${current.files} reachable source files. The root redirect and wildcard fallback are routes without their own page component.`,
  `The baseline contains ${original.controls.length} control declarations and the current build contains ${current.controls.length}. Each declaration is counted once, even when rendered in multiple routes or rows. Conditional declarations and form boundaries are included. Browser execution is recorded in the separate browser report.`,
  '', 'The table records source bindings. A binding alone does not establish that the full workflow passes. Endpoint and persistence ownership are documented in the page-to-database mapping. The defect register tracks verified behavior changes.', '',
  '## JSX control inventory', '',
  '| ID | Page | Source | Element | Label or field | Binding |',
  '| --- | --- | --- | --- | --- | --- |',
  ...current.controls.map((item, index) => {
    const id = `UI-${String(index + 1).padStart(3, '0')}`;
    return `| ${id} | ${item.pages.join(', ')} | [${item.file.replace('src/', '')}:${item.line}](../../frontend/${item.file}#L${item.line}) | ${item.tag} | ${cell(item.text)} | ${cell(item.binding)} |`;
  }),
  '', '## Nested tab declarations', '',
  ...current.tabs.map(tab => `- ${tab.label} in [${tab.file.split('/').at(-1)}](../../frontend/${tab.file}).`),
  '- Maintenance also declares two view buttons for work orders and threshold status.',
  '',
];
if (output) writeFileSync(output, lines.join('\n'));
else console.log(JSON.stringify({ baseline: original.controls.length, current: current.controls.length, routes: current.routes, files: current.files, tabs: current.tabs }));
