#!/usr/bin/env node
'use strict';
// SQL-ассистент — CLI (Node, только стандартная библиотека).
//   npx sql-assistant-spru --check
//   npx sql-assistant-spru --schema schema.sql --question "..." [--dialect sqlite|postgres] [--format sql|explain|json] [--execute]
// Режим только read-only: INSERT/UPDATE/DELETE/DDL отклоняются.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { DatabaseSync } = require('node:sqlite');
const pkg = require('../package.json');

const FORBIDDEN = {
  insert: 'вставка данных (INSERT)', update: 'изменение данных (UPDATE)',
  delete: 'удаление данных (DELETE)', drop: 'удаление объекта (DROP)',
  create: 'создание объекта (CREATE)', alter: 'изменение схемы (ALTER)',
  truncate: 'очистка таблицы (TRUNCATE)', replace: 'замена данных (REPLACE)',
  grant: 'выдача прав (GRANT)', revoke: 'отзыв прав (REVOKE)',
  attach: 'подключение файла (ATTACH)', vacuum: 'VACUUM', pragma: 'PRAGMA',
};
const MUTATION_RE = /\b(insert|update|delete|drop|create|alter|truncate|replace|grant|revoke|attach|vacuum|pragma)\b/i;

class SqlRejected extends Error {}
class Ambiguous extends Error {}

function approxTokens(text) { return Math.max(1, Math.floor(text.length / 4)); }

function guardSql(sql) {
  const s = String(sql).trim().replace(/;\s*$/, '').trim();
  if (!s) throw new SqlRejected('пустой запрос');
  let stripped = s.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/'[^']*'/g, "''");
  const first = (stripped.split(/\s+/)[0] || '').toLowerCase();
  if (!['select', 'with', 'explain', 'values', 'table'].includes(first)) {
    throw new SqlRejected('запрос должен начинаться с SELECT/WITH/EXPLAIN, а начинается с ' + JSON.stringify(first));
  }
  const m = stripped.match(MUTATION_RE);
  if (m) throw new SqlRejected('запрещена операция: ' + (FORBIDDEN[m[1].toLowerCase()] || m[1]));
  return s;
}

// ---------------------------------------------------------------- схема

function parseSchema(ddl) {
  const tables = {};
  const re = /create\s+table\s+(?:if\s+not\s+exists\s+)?["`\[]?([A-Za-z_]\w*)["`\]]?\s*\(([\s\S]*?)\)\s*;/gi;
  let m;
  while ((m = re.exec(ddl)) !== null) {
    const name = m[1].toLowerCase();
    const cols = [];
    let depth = 0, cur = '', parts = [];
    for (const ch of m[2]) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    if (cur.trim()) parts.push(cur);
    for (const part of parts) {
      const p = part.trim();
      if (!p) continue;
      const low = p.toLowerCase();
      if (/^(primary key|foreign key|unique|constraint|check|key\s)/.test(low)) continue;
      const cm = p.match(/^["`\[]?([A-Za-z_]\w*)["`\]]?\s+[A-Za-z]/);
      if (cm) cols.push(cm[1].toLowerCase());
    }
    tables[name] = { columns: cols };
  }
  if (!Object.keys(tables).length) {
    for (const line of ddl.split(/[\n;]/)) {
      const t = line.trim();
      if (t && t.includes(',') && !t.includes('(')) {
        for (const part of t.split(',')) {
          const p = part.trim().replace(/["`\[\]]/g, '');
          if (/^[A-Za-z_]\w*$/.test(p) && !tables[p.toLowerCase()]) tables[p.toLowerCase()] = { columns: [] };
        }
      }
    }
  }
  return tables;
}

// ---------------------------------------------------------------- словари

const SYNONYMS = {
  клиент: ['client', 'customer', 'buyer', 'users', 'user'], клиенты: ['client', 'customer', 'buyer', 'users', 'user'],
  пользователь: ['user', 'users', 'customer'], заказ: ['order', 'orders', 'purchase'], заказы: ['order', 'orders'],
  покупка: ['order', 'orders'], товар: ['product', 'item', 'goods'], товары: ['product', 'items', 'goods'],
  платеж: ['payment', 'payments', 'transaction'], платежи: ['payment', 'payments'],
  сделка: ['deal', 'sale', 'order'], сделки: ['deal', 'sales'], дата: ['date', 'created_at', 'day', 'dt'],
  день: ['day', 'date'], дни: ['day', 'date'], месяц: ['month'], год: ['year'],
  сумма: ['amount', 'sum', 'total', 'price', 'cost'], суммы: ['amount', 'sum', 'total'], сумму: ['amount', 'sum', 'total'],
  цена: ['price', 'cost'], цену: ['price'], стоимость: ['cost', 'price', 'amount'],
  количество: ['qty', 'quantity', 'count', 'amount'], шт: ['qty', 'quantity'],
  статус: ['status', 'state'], имя: ['name', 'title', 'first_name'], название: ['name', 'title'],
  город: ['city', 'town'], регион: ['region'], ид: ['id'], категория: ['category', 'cat', 'type'],
  добавлен: ['created_at'], создан: ['created_at', 'created'], выручка: ['revenue', 'amount', 'total'],
};
const COL_WORDS = {
  id: 'id', ид: 'id', идентификатор: 'id', дата: 'date', день: 'date', сумма: 'amount', сумму: 'amount',
  цена: 'price', стоимость: 'price', количество: 'qty', колво: 'qty', шт: 'qty', статус: 'status',
  имя: 'name', название: 'name', город: 'city', категория: 'category', тип: 'type', email: 'email',
  почта: 'email', телефон: 'phone', описание: 'description', комментарий: 'comment', комментарии: 'comment',
  создан: 'created_at', создана: 'created_at', добавлен: 'created_at', обновлен: 'updated_at',
};
const norm = (t) => t.toLowerCase().replace(/[^a-z0-9а-яё_]/g, '');
const tokens = (t) => t.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(Boolean);

function findTable(question, tables) {
  const qt = tokens(question);
  const qset = new Set(qt);
  const names = Object.keys(tables);
  const scores = new Map();
  const firstPos = new Map();
  const bump = (t, w) => {
    scores.set(t, (scores.get(t) || 0) + 1);
    if (!firstPos.has(t)) firstPos.set(t, qt.indexOf(w));
  };
  for (const t of names) {
    const tw = tokens(t);
    if (qset.has(t)) bump(t, t);
    for (const w of tw) if (qset.has(w)) bump(t, w);
  }
  for (const [key, cands] of Object.entries(SYNONYMS)) {
    for (const w of qt) {
      if (w !== key && !w.startsWith(key)) continue;
      for (const cand of cands) {
        for (const t of names) {
          const tw = tokens(t);
          if (tw.includes(cand)) bump(t, w);
          else if (cand.length >= 4 && tw.some((x) => x.startsWith(cand) || cand.startsWith(x))) bump(t, w);
        }
      }
    }
  }
  let best = null, bestScore = 0;
  for (const t of names) {
    const sc = scores.get(t) || 0;
    if (sc > bestScore) { bestScore = sc; best = t; }
  }
  if (!best) return null;
  const tied = names.filter((t) => (scores.get(t) || 0) === bestScore);
  if (tied.length > 1) {
    tied.sort((a, b) => (firstPos.get(a) ?? 999) - (firstPos.get(b) ?? 999));
    if (firstPos.get(tied[0]) === firstPos.get(tied[1])) {
      throw new Ambiguous('Вопрос ссылается сразу на несколько таблиц (' + tied.join(', ') + ') — уточните, по какой нужен запрос.');
    }
  }
  return best;
}

function expandSynonyms(q) {
  const out = [];
  const push = (arr) => { for (const x of arr) if (!out.includes(x)) out.push(x); };
  if (SYNONYMS[q]) push(SYNONYMS[q]);
  for (const [key, arr] of Object.entries(SYNONYMS)) {
    if (q !== key && q.startsWith(key)) push(arr);
  }
  return out;
}

function findColumn(qword, cols) {
  let q = norm(qword);
  if (COL_WORDS[q]) q = COL_WORDS[q];
  for (const c of cols) if (c === q) return c;
  for (const c of cols) if (q && (q.includes(c) || c.includes(q))) return c;
  for (const cand of expandSynonyms(q)) {
    for (const c of cols) if (c === cand || cand.includes(c)) return c;
    for (const c of cols) if (cand.length >= 4 && (c.startsWith(cand) || cand.startsWith(c))) return c;
  }
  return null;
}

const hasWord = (text, re) => tokens(text).some((w) => re.test(w));

function detectIntent(question) {
  const q = question.toLowerCase();
  const it = { agg: null, aggCol: null, groupBy: null, where: [], order: null, limit: null, distinct: false };
  if (hasWord(q, /^(count|сколько|количество|число|cnt)$/)) it.agg = 'COUNT';
  if (hasWord(q, /^(sum|сумма|сумму|суммы|итого|всего|общая)$/)) it.agg = 'SUM';
  if (hasWord(q, /^(avg|average|среднее|средняя|средню)$/)) it.agg = 'AVG';
  if (hasWord(q, /^(max|максимум|максимальная|максимальный|самый|самая)$/)) it.agg = 'MAX';
  if (hasWord(q, /^(min|минимум|минимальный|минимальная)$/)) it.agg = 'MIN';
  if (hasWord(q, /^distinct$/) || /уникальн/.test(q)) it.distinct = true;
  const lm = q.match(/(?:top|перв\p{L}*|топ|последн\p{L}*|свежих)\s+(\d+)/u);
  if (lm) {
    it.limit = parseInt(lm[1], 10);
    if (!/последн|свежих/.test(lm[0])) it.agg = it.agg || 'COUNT';
    if (/последн|свежих/.test(lm[0])) it.order = ['created_at', 'desc'];
  }
  if (['SUM', 'AVG', 'MAX', 'MIN'].includes(it.agg)) {
    for (const w of tokens(question)) {
      const c = COL_WORDS[w] || w;
      if (/^(сумма|сумму|суммы|выручка|цена|цену|стоимость|количество|колво|шт|amount|price|cost|total|sum|qty|revenue)$/.test(c)) { it.aggCol = c; break; }
    }
  }
  const gm = q.match(/(?:group\s+by\s+|по\s+|для\s+каждого\s+|в\s+каждом\s+|в\s+каждой\s+|в\s+разрезе\s+)([a-zа-яё_]+)/i);
  if (gm) it.groupBy = gm[1];
  const wRe = /(?:где|where|у\s+которых|при)\s+([a-zа-яё_]+)\s*(=|>|<|>=|<=|не\s+равно\s*)?\s*([^\s,;а-яёa-z]+)?/g;
  let m;
  while ((m = wRe.exec(q)) !== null) it.where.push([m[1], m[2] || null, m[3]]);
  // "в статусе paid", "со статусом open" -> status = 'paid'
  const sRe = /(?:в\s+|со\s+)?статус(?:е|ом|а)?\s+([a-zа-яё_0-9-]+)/g;
  while ((m = sRe.exec(q)) !== null) it.where.push(['status', '=', m[1]]);
  const idRe = /(?:^|\s)([a-zа-яё_]+_id)\s*(?:=|равно|:)?\s*(\d+)/g;
  while ((m = idRe.exec(q)) !== null) it.where.push([m[1], '=', m[2]]);
  const om = q.match(/(?:sort|sortby|сортир\w*|order\s+by)\s+([a-zа-яё_]+)\s*(asc|desc|возрастающ\w*|убывающ\w*)?/);
  if (om) it.order = [om[1], om[2]];
  return it;
}

// ---------------------------------------------------------------- SQL

const MUTATION_INTENT = /\b(delete|update|insert|drop|create|alter|truncate|replace|grant|revoke|attach|vacuum|pragma)\b|(?:удал\w*|обнов\w*|измен\w*|встав\w*|добав\w*|создай\w*|очист\w*|переимен\w*|удал\w*)/u;

function buildSql(question, ddl) {
  if (MUTATION_INTENT.test(question.toLowerCase())) {
    throw new SqlRejected('вопрос требует изменения данных — SQL-ассистент работает только в режиме чтения (SELECT). Сформулируйте запрос как выборку или уточните, какие данные нужно посмотреть.');
  }
  const tables = parseSchema(ddl);
  const names = Object.keys(tables);
  if (!names.length) throw new Ambiguous('Не удалось разобрать схему: нет ни одной таблицы.');
  const tname = findTable(question, tables);
  if (!tname) throw new Ambiguous('Не понял, к какой таблице относится вопрос. В схеме: ' + names.join(', ') + '. Уточните таблицу.');
  const cols = tables[tname].columns;
  if (!cols.length) throw new Ambiguous('В таблице ' + tname + ' нет разобранных колонок — нужен полный DDL.');
  const it = detectIntent(question);
  const colFor = (w) => findColumn(w, cols);
  let sel;
  if (['SUM', 'AVG', 'MAX', 'MIN'].includes(it.agg)) {
    let aggCol = it.aggCol ? colFor(it.aggCol) : null;
    if (!aggCol) aggCol = cols.find((c) => /amount|price|cost|sum|total|qty|count|value/.test(c));
    if (!aggCol) throw new Ambiguous('Не понял, какую колонку суммировать/усреднять. Колонки таблицы ' + tname + ': ' + cols.join(', ') + '.');
    sel = [it.agg + '(' + aggCol + ') AS ' + it.agg.toLowerCase()];
  } else if (it.agg === 'COUNT') {
    if (it.distinct) {
      let target = null;
      const idLike = cols.find((c) => /(^|_)id$/.test(c));
      const afterWord = question.toLowerCase().match(/уникальн\p{L}*\s+([a-zа-яё_]+)/u);
      if (afterWord) { const c = colFor(afterWord[1]); if (c) target = c; }
      if (!target) {
        for (const w of tokens(question)) {
          const c = colFor(w);
          if (c && c !== it.groupBy && !/^(id|city)$/.test(c)) { target = c; break; }
        }
      }
      if (!target) target = idLike || null;
      sel = [target ? 'COUNT(DISTINCT ' + target + ') AS count' : 'COUNT(*) AS count'];
    } else sel = ['COUNT(*) AS count'];
  } else {
    const picked = [];
    for (const w of tokens(question)) { const c = colFor(w); if (c && !picked.includes(c)) picked.push(c); }
    if (/покажи|выведи|список|все\s+записи|покажите/.test(question.toLowerCase()) || !picked.length) sel = ['*'];
    else sel = picked;
    if (it.distinct) sel = ['DISTINCT ' + sel.join(', ')];
  }
  const where = [];
  for (const [w, op, val] of it.where) {
    const c = colFor(w);
    if (!c) continue;
    if ((op === null || op === '=') && val) {
      const raw = val.replace(/^['"]|['"]$/g, '');
      where.push(c + ' = ' + (/^\d+$/.test(raw) ? raw : "'" + raw.replace(/'/g, "''") + "'"));
    }
    else if (op && val) where.push(c + ' ' + op + ' ' + val);
  }
  const groupBy = it.groupBy ? colFor(it.groupBy) : null;
  let order = '';
  if (it.order) {
    const oc = colFor(it.order[0]);
    if (oc) order = ' ORDER BY ' + oc + ' ' + ((it.order[1] || '').startsWith('desc') || (it.order[1] || '').startsWith('убыва') ? 'DESC' : 'ASC');
  }
  const limit = it.limit ? ' LIMIT ' + it.limit : '';
  const parts = ['SELECT ' + sel.join(', '), 'FROM ' + tname];
  if (where.length) parts.push('WHERE ' + where.join(' AND '));
  if (groupBy) parts.push('GROUP BY ' + groupBy);
  if (order) parts.push(order.trim());
  if (limit) parts.push(limit.trim());
  const sql = guardSql(parts.join('\n') + ';');
  return { sql, table: tname, columns: cols };
}

// ---------------------------------------------------------------- прогон

function sampleRows(cols) {
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const row = [];
    cols.forEach((col, ci) => {
      if (/id$/.test(col) && ci === 0) row.push(i + 1);
      else if (/date|day|_at$/.test(col)) row.push('2026-01-0' + (i + 1));
      else if (/price|amount|cost|sum|total|qty/.test(col)) row.push((i + 1) * 100);
      else if (/status|state/.test(col)) row.push(i % 2 === 0 ? 'paid' : 'new');
      else row.push('val' + (i + 1));
    });
    rows.push(row);
  }
  return rows;
}

function buildDb(ddl, tables, seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sql-assistant-'));
  const file = path.join(dir, 'demo.db');
  const db = new DatabaseSync(file);
  db.exec(ddl);
  if (seed) {
    for (const [t, info] of Object.entries(tables)) {
      if (!info.columns.length) continue;
      const ph = info.columns.map(() => '?').join(',');
      const stmt = db.prepare('INSERT INTO ' + t + ' (' + info.columns.join(',') + ') VALUES (' + ph + ')');
      for (const r of sampleRows(info.columns)) stmt.run(...r);
    }
  }
  db.close();
  return file;
}

function runSqlite(sql, ddl, limitRows = 20) {
  const tables = parseSchema(ddl);
  const file = buildDb(ddl, tables, true);
  const ro = new DatabaseSync(file, { readOnly: true });
  let columns = [], rows = [];
  try {
    const stmt = ro.prepare(sql);
    columns = stmt.columns().map((c) => c.name);
    rows = stmt.all().slice(0, limitRows).map((r) => Object.values(r));
  } finally { ro.close(); }
  return { columns, rows };
}

function explainSqlite(sql, ddl) {
  const tables = parseSchema(ddl);
  const file = buildDb(ddl, tables, true);
  const ro = new DatabaseSync(file, { readOnly: true });
  try {
    return ro.prepare('EXPLAIN QUERY PLAN ' + sql).all().map((r) => Object.values(r).join(' | '));
  } finally { ro.close(); }
}

// ---------------------------------------------------------------- CLI

const HELP = `SQL-ассистент ${pkg.version} — схема БД + вопрос -> SQL (только SELECT, read-only).

Использование:
  sql-assistant --check                      реальная локальная проверка: temp sqlite, SELECT, план, отказ мутаций
  sql-assistant --schema <файл.sql> --question "<вопрос>"
                                           собрать SQL по схеме и вопросу
                     [--dialect sqlite|postgres] [--format sql|explain|json] [--execute]
  sql-assistant --version                   версия пакета
  sql-assistant --help                      эта справка

Read-only: INSERT/UPDATE/DELETE/DDL отклоняются. Если вопрос неоднозначен, пакет задаёт уточняющий вопрос.
Документация: https://sql-assistant-spru.spru.site/
`;

const DEMO_SCHEMA = `
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER,
  amount INTEGER,
  price INTEGER,
  status TEXT,
  created_at TEXT,
  city TEXT
);
`;

function doCheck(out) {
  out('== SQL-ассистент: проверка ==');
  out('');
  out('-- 1. Схема (демо)');
  out(DEMO_SCHEMA.trim());
  out('');
  const question = 'Сколько заказов в статусе paid по городам?';
  out('-- 2. Вопрос: ' + question);
  const built = buildSql(question, DEMO_SCHEMA);
  out('');
  out('-- 3. Сгенерированный SQL');
  out(built.sql);
  out('');
  out('-- 4. Локальный прогон (временная sqlite-база, read-only)');
  const res = runSqlite(built.sql, DEMO_SCHEMA);
  out('Колонки: ' + res.columns.join(', '));
  for (const r of res.rows) out('  ' + r.join(' | '));
  out('');
  out('-- 5. План (EXPLAIN QUERY PLAN)');
  for (const l of explainSqlite(built.sql, DEMO_SCHEMA)) out('  ' + l);
  out('');
  out('-- 6. Read-only защита: попытка изменить данные');
  for (const bad of ['DELETE FROM orders WHERE id = 1;', 'UPDATE orders SET amount = 0;', 'DROP TABLE orders;', 'INSERT INTO orders (id) VALUES (9);']) {
    try { guardSql(bad); out('  ' + bad.padEnd(42) + ' -> ОШИБКА: мутация не отклонена!'); }
    catch (e) { out('  ' + bad.padEnd(42) + ' -> отклонено: ' + e.message); }
  }
  out('');
  out('Экономия токенов: ~' + (approxTokens(DEMO_SCHEMA) - approxTokens(built.sql)) +
      ' (DDL целиком ' + approxTokens(DEMO_SCHEMA) + ' токенов -> SQL ' + approxTokens(built.sql) + ' токенов)');
  out('Готово. Это локальный реальный вызов: временная база создана, SELECT выполнен.');
  return 0;
}

function main(argv) {
  let schema = null, question = null, dialect = 'sqlite', format = 'sql', execute = false, check = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') check = true;
    else if (a === '--version' || a === '-v') { console.log(pkg.version); return 0; }
    else if (a === '--help' || a === '-h') { console.log(HELP); return 0; }
    else if (a === '--schema') schema = argv[++i];
    else if (a === '--question') question = argv[++i];
    else if (a === '--dialect') dialect = argv[++i];
    else if (a === '--format') format = argv[++i];
    else if (a === '--execute') execute = true;
    else if (a.startsWith('--schema=')) schema = a.slice(9);
    else if (a.startsWith('--question=')) question = a.slice(11);
    else if (a.startsWith('--dialect=')) dialect = a.slice(10);
    else if (a.startsWith('--format=')) format = a.slice(9);
    else { console.error('Неизвестный аргумент: ' + a); console.error(HELP); return 2; }
  }
  if (check) return doCheck(console.log);
  if (!schema || !question) { console.error('Нужны --schema и --question (или --check).'); console.error(HELP); return 2; }
  const ddl = fs.readFileSync(schema, 'utf8');
  let built;
  try { built = buildSql(question, ddl); }
  catch (e) {
    if (format === 'json') {
      console.log(JSON.stringify({ status: e instanceof Ambiguous ? 'needs_clarification' : 'rejected', message: e.message, sql: null }, null, 2));
    } else console.log(e.message);
    return 2;
  }
  if (format === 'json') {
    const payload = { status: 'ok', sql: built.sql, table: built.table, dialect };
    if (execute) payload.result = runSqlite(built.sql, ddl);
    console.log(JSON.stringify(payload, null, 2));
    return 0;
  }
  console.log(built.sql);
  if (format === 'explain') for (const l of explainSqlite(built.sql, ddl)) console.log(l);
  if (execute) {
    const res = runSqlite(built.sql, ddl);
    console.log('');
    console.log('Колонки: ' + res.columns.join(', '));
    for (const r of res.rows) console.log('  ' + r.join(' | '));
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error('Ошибка: ' + (e && e.message ? e.message : e));
  process.exit(1);
}
