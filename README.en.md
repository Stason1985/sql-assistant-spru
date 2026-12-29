# sql-assistant-spru — SQL Assistant (read-only)

<!-- skills.sh -->
[![skills.sh](https://skills.sh/Stason1985/sql-assistant-spru)](https://skills.sh/Stason1985/sql-assistant-spru) · [skills.sh listing](https://skills.sh/Stason1985/sql-assistant-spru) · [sql-assistant-spru on npm](https://www.npmjs.com/package/sql-assistant-spru)

## Install into an AI agent (skills.sh)

```bash
npx skills add Stason1985/sql-assistant-spru
```

### All 21 S.T. skills in one command

```bash
npx -y @szhmi/st-skills
```
npx -y @szhmi/st-skills

Or from GitHub (the same set of 21 skills):
```bash
npx -y skills add Stason1985/st-skills
```

Installs the whole line (21 skills) into `~/.agents/skills`: meeting notes, SQL, cold email, video,
design, landing pages, motion, brand, documents, leads, research, price tracking and checks.
Site: <https://st-skills.ru> · agent catalog: <https://spru-skills-mcp.spru.run/.well-known/ai-catalog.json>

Строит безопасный SELECT-запрос по схеме БД и вопросу на естественном языке. Installing the skill is free.

The same skill as an npm package (npx, nothing to install in your project):

```bash
npx sql-assistant-spru --help
```


Turns a database schema (DDL, table list, or CSV) plus a natural-language question into a
ready-to-run **SELECT** query and its execution plan. Read-only by design: `INSERT`, `UPDATE`,
`DELETE` and DDL are rejected with an explanation of why the query cannot be executed.

Runs fully offline (Node 22+, standard library only). No API keys, no database access: to verify
the result the package builds a temporary SQLite database from the supplied schema and runs a
real `SELECT` against it in `readOnly` mode.

**Public price: 100 ₽.** Manual payment via SBP QR: [payment link](https://spru.run/) — ask the
seller for current details. Payment is not built into the code in v1: the package is fully functional.

Русский README: [README.md](README.md)

---

## Install

```bash
npx sql-assistant-spru --help
```

Or into a project:

```bash
npm install sql-assistant-spru
npx sql-assistant --version
```

No dependencies; install takes **2–8 seconds**.

## Usage

```bash
# build SQL from a schema and a question
npx sql-assistant-spru --schema schema.sql --question "How many paid orders per city?"

# execute on a temporary database built from that schema (your DB file is never opened)
npx sql-assistant-spru --schema schema.sql --question "Total order amount per city" --execute

# execution plan
npx sql-assistant-spru --schema schema.sql --question "Show the last 5 orders of customer 3" --format explain

# machine-readable output (for agents)
npx sql-assistant-spru --schema schema.sql --question "How many unique customers per city?" --format json

# self-check: a real local SELECT plus verification that mutations are refused
npx sql-assistant-spru --check
```

| Option | Meaning |
|---|---|
| `--schema PATH` | file with DDL (`CREATE TABLE ...`), a table list, or CSV |
| `--question TEXT` | natural-language question (Russian or English) |
| `--dialect sqlite\|postgres` | SQL dialect (default `sqlite`) |
| `--format sql\|explain\|json` | output format; `explain` prints the plan, `json` returns an object |
| `--execute` | run the SELECT on a temporary database built from the schema |
| `--check` | demo check: real SELECT, plan, refusal of four mutations |
| `--help`, `--version` | help and version |

### JSON response

```json
{
  "status": "ok",
  "sql": "SELECT COUNT(*) AS count\nFROM orders\nWHERE status = 'paid'\nGROUP BY city",
  "table": "orders",
  "dialect": "sqlite",
  "result": { "columns": ["count"], "rows": [[1], [1], [1]] }
}
```

`status` values:

- `ok` — the query was built;
- `needs_clarification` — the question is ambiguous (unknown table or aggregate column). **Ask the user a clarifying question instead of guessing**;
- `rejected` — the question or query requires changing data.

## MCP server

The package ships a stdio MCP server (JSON-RPC 2.0, no dependencies) exposing one tool,
`sql_assistant(schema, question, dialect)`. Client configuration:

```json
{
  "mcpServers": {
    "sql-assistant": {
      "command": "npx",
      "args": ["-y", "sql-assistant-spru-mcp"]
    }
  }
}
```

Manual check:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | npx sql-assistant-spru-mcp
```

The tool is annotated `readOnlyHint: true`.

## Read-only guarantees

- The query must start with `SELECT`, `WITH`, `EXPLAIN`, `VALUES` or `TABLE`.
- `INSERT`, `UPDATE`, `DELETE`, `DROP`, `CREATE`, `ALTER`, `TRUNCATE`, `REPLACE`,
  `GRANT`, `REVOKE`, `ATTACH`, `VACUUM`, `PRAGMA` are forbidden — both in the question wording
  and in the generated SQL.
- Execution happens only against a temporary database assembled from the supplied schema, through
  a read-only connection; your files and tables are neither read nor modified.
- String literals are escaped (single quotes doubled).

Example refusal:

```
$ npx sql-assistant-spru --schema schema.sql --question "Delete all orders from the orders table"
the question requires changing data — the SQL assistant only works in read-only mode (SELECT). ...
```

## Examples

Five ready-made scenarios live in [`examples/`](examples/):

| File | What it shows |
|---|---|
| [`examples/01-count-by-city.md`](examples/01-count-by-city.md) | COUNT + GROUP BY by status and city |
| [`examples/02-sum-by-city.md`](examples/02-sum-by-city.md) | SUM per city |
| [`examples/03-last-orders.md`](examples/03-last-orders.md) | last N rows with ORDER BY / LIMIT |
| [`examples/04-distinct-customers.md`](examples/04-distinct-customers.md) | COUNT(DISTINCT) per city |
| [`examples/05-readonly-guard.md`](examples/05-readonly-guard.md) | refusal of DELETE/UPDATE/DROP/INSERT and an ambiguous question |

Run them all:

```bash
bash examples/run-examples.sh
```

## v1 limitations

- Works on a textual schema (DDL/table list/CSV); it does not connect to a live database.
- Handles basic constructs: `SELECT`, `WHERE`, `GROUP BY`, `ORDER BY`, `LIMIT`,
  `COUNT/SUM/AVG/MAX/MIN`, `DISTINCT`.
- No ORM integrations, no migrations, no dashboards; PostgreSQL is supported as a generation dialect.

## Documentation

- Repository: <https://github.com/Stason1985/sql-assistant-spru>
- Installation: [INSTALL.md](INSTALL.md)
- MCP Registry: `io.github.Stason1985/sql-assistant-spru`

## License

MIT — [LICENSE](LICENSE). © 2026 ИП Шакун Станислав Аркадьевич

### The full S.T. line (21 skills)

| Skill | npm | Repository |
|---|---|---|
| meeting-notes | `meeting-notes-spru` | github.com/Stason1985/meeting-notes |
| sql-assistant | `sql-assistant-spru` | github.com/Stason1985/sql-assistant-spru |
| cold-email | `cold-email-spru` | github.com/Stason1985/cold-email-spru |
| video-studio | `video-studio-spru` | github.com/Stason1985/video-studio-spru |
| design-audit | `design-audit-spru` | github.com/Stason1985/design-audit |
| landing-composer | `landing-composer-spru` | github.com/Stason1985/landing-composer |
| motion-rules | `motion-rules-spru` | github.com/Stason1985/motion-rules |
| brand-system | `brand-system-spru` | github.com/Stason1985/brand-system |
| page-anatomy | `@szhmi/page-anatomy-spru` | github.com/Stason1985/page-anatomy |
| doc-extract | `@szhmi/doc-extract-spru` | github.com/Stason1985/doc-extract |
| pdf-report | `@szhmi/pdf-report-spru` | github.com/Stason1985/pdf-report |
| spreadsheet-insights | `@szhmi/spreadsheet-insights-spru` | github.com/Stason1985/spreadsheet-insights |
| lead-qualifier | `@szhmi/lead-qualifier-spru` | github.com/Stason1985/lead-qualifier |
| research-brief | `@szhmi/research-brief-spru` | github.com/Stason1985/research-brief |
| price-tracker | `@szhmi/price-tracker-spru` | github.com/Stason1985/price-tracker |
| trust-check | `@szhmi/trust-check-spru` | pending |
| text-humanizer | `@szhmi/text-humanizer-spru` | pending |
| model-router | `@szhmi/model-router-spru` | pending |
| project-map | `@szhmi/project-map-spru` | pending |
| minimal-code | `@szhmi/minimal-code-spru` | pending |
| plan-verify | `@szhmi/plan-verify-spru` | pending |

Install everything with one command: `npx -y @szhmi/st-skills`
