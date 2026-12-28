# LAUNCHGUIDE.md — SQL-ассистент read-only

## What it does
Turns a database schema (DDL) plus a natural-language question into a safe **read-only**
`SELECT` query, shows the execution plan (`EXPLAIN QUERY PLAN`) and the result of a local
run on a temporary SQLite database.

## Tool
- `sql_assistant(schema: string, question: string, dialect?: "sqlite" | "postgres", execute?: boolean)`
  → JSON: `{status, sql, table, dialect, plan, result}`
  `status` is one of `ok`, `needs_clarification`, `rejected`, `error`.

## Safety
- Only `SELECT` / `WITH` / `EXPLAIN` are allowed. `INSERT`, `UPDATE`, `DELETE`, `DROP`,
  `CREATE`, `ALTER`, `TRUNCATE`, `REPLACE`, `GRANT`, `REVOKE`, `ATTACH`, `VACUUM`, `PRAGMA`
  are rejected with an explanation — the server never changes data.
- Ambiguous questions return `needs_clarification` instead of a guess.
- Local execution uses a throwaway SQLite file opened read-only (`file:...?mode=ro`).

## Install (no API key, no account)
```bash
npx sql-assistant-spru --check     # local self-test: builds a temp DB and runs a real SELECT
npx sql-assistant-spru --schema schema.sql --question "Сколько оплаченных заказов по городам?"
```

## Remote MCP endpoint (Streamable HTTP)
```
POST https://spru-skills-mcp.spru.run/mcp/sql-assistant/mcp
GET  https://spru-skills-mcp.spru.run/health
```

## License
MIT.
