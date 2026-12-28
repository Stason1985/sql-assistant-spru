# Установка sql-assistant-spru

Нужен **Node.js 22 или новее** (нужен модуль `node:sqlite`). Зависимостей у пакета нет.

Проверить версию:

```bash
node -v
```

## 1. Разовая проверка (npx)

```bash
npx sql-assistant-spru --check
```

Ожидаемый вывод — реальный локальный прогон: создаётся временная база, выполняется `SELECT`,
печатается план (`EXPLAIN QUERY PLAN`), затем четыре мутации (`DELETE`, `UPDATE`, `DROP`, `INSERT`)
отклоняются с объяснением.

## 2. Установка в проект

```bash
npm install sql-assistant-spru
npx sql-assistant --version
```

## 3. Глобальная установка

```bash
npm install -g sql-assistant-spru
sql-assistant --check
```

## 4. Установка из tarball (офлайн)

```bash
npm pack            # создаст sql-assistant-spru-0.1.0.tgz
npm install -g ./sql-assistant-spru-0.1.0.tgz
sql-assistant --check
```

## 5. MCP-сервер (stdio)

Пакет содержит MCP-сервер `sql-assistant-spru-mcp`. Конфигурация клиента:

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

Пути к конфигам клиентов:

| Клиент | Файл |
|---|---|
| Claude Code | `~/.claude.json` (секция `mcpServers`) или `.mcp.json` в проекте |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), `%APPDATA%\Claude\claude_desktop_config.json` (Windows) |
| Cursor | `~/.cursor/mcp.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Continue | `~/.continue/config.json` (секция `mcpServers`) |
| VS Code | `.vscode/mcp.json` |

Проверка без клиента:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' | npx sql-assistant-spru-mcp
```

## 6. Python-движок (без Node)

В пакете лежит `files/sql_assistant.py` — та же логика на стандартной библиотеке Python 3.10+:

```bash
python3 files/sql_assistant.py --schema schema.sql --question "Сколько заказов в статусе paid по городам?" --execute
python3 files/sql_assistant.py --check
```

## 7. Репозиторий и MCP Registry

```bash
git clone https://github.com/Stason1985/sql-assistant-spru.git
cd sql-assistant-spru
npm install -g .
sql-assistant --check
```

Сервер в официальном MCP Registry: `io.github.Stason1985/sql-assistant-spru`.

## Частые вопросы

**`node:sqlite` недоступен.** Нужен Node 22+ (`node -v`). На Node 18/20 пакет не запустится.

**`ERR_MODULE_NOT_FOUND` / битый npx.** Проверьте сеть к registry.npmjs.org и версию Node.

**Не находит таблицу.** Нужен полный DDL с колонками: `--schema` принимает `CREATE TABLE ...`
либо CSV вида `orders(id,customer_id,amount,status,city,created_at)`.

**Ошибка «нужно уточнение».** Вопрос неоднозначен (непонятна таблица или колонка агрегата) —
уточните у пользователя, не угадывайте.
