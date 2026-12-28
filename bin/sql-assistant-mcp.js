#!/usr/bin/env node
'use strict';
// SQL-ассистент — MCP-сервер (stdio, JSON-RPC 2.0), без зависимостей.
// Только read-only: SELECT/WITH/EXPLAIN. Мутации отклоняются с объяснением.
//   npx sql-assistant-spru-mcp
const path = require('path');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');

const CLI = path.join(__dirname, 'sql-assistant.js');

function runCli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

function answer(args) {
  const schema = args.schema || '';
  const question = args.question || '';
  const dialect = args.dialect || 'sqlite';
  if (!schema) return { status: 'needs_clarification', message: 'Не передан параметр schema (DDL или список таблиц). Уточните схему базы.', sql: null };
  if (!question) return { status: 'needs_clarification', message: 'Не передан параметр question. Уточните, что нужно посчитать или выбрать.', sql: null };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sql-assistant-mcp-'));
  const file = path.join(tmp, 'schema.sql');
  fs.writeFileSync(file, schema, 'utf8');
  try {
    const r = runCli(['--schema', file, '--question', question, '--dialect', dialect, '--format', 'json', '--execute']);
    if (r.code === 0) {
      try { return JSON.parse(r.out); } catch { /* fallthrough */ }
    }
    try {
      const j = JSON.parse(r.out);
      return j;
    } catch {
      return { status: r.code === 0 ? 'ok' : 'rejected', message: r.err || r.out || 'не удалось построить запрос', sql: null };
    }
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

const TOOLS = [
  {
    name: 'sql_assistant',
    description: 'Строит read-only SELECT-запрос по схеме БД и вопросу на естественном языке. Отклоняет INSERT/UPDATE/DELETE/DDL. Если вопрос неоднозначен — возвращает needs_clarification.',
    inputSchema: {
      type: 'object',
      properties: {
        schema: { type: 'string', description: 'DDL (CREATE TABLE ...) или список таблиц/колонок' },
        question: { type: 'string', description: 'Вопрос на естественном языке (русский или английский)' },
        dialect: { type: 'string', enum: ['sqlite', 'postgres'], description: 'Диалект SQL, по умолчанию sqlite' },
      },
      required: ['schema', 'question'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }

function handle(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return { protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'sql-assistant', version: require('../package.json').version } };
  }
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    if (name !== 'sql_assistant') return { content: [{ type: 'text', text: 'Неизвестный инструмент: ' + name }], isError: true };
    const res = answer(args);
    return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }], structuredContent: res, isError: res.status === 'rejected' };
  }
  return null;
}

let buf = '';
process.stdin.on('data', (chunk) => {
  buf += chunk.toString('utf8');
  let idx;
  while ((idx = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    if (msg.id === undefined || msg.id === null) continue; // уведомление
    try {
      const result = handle(msg);
      if (result === null) { send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found: ' + msg.method } }); continue; }
      send({ jsonrpc: '2.0', id: msg.id, result });
    } catch (e) {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: (e && e.message) || String(e) } });
    }
  }
});
process.stdin.on('end', () => process.exit(0));
