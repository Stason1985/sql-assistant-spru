# sql-assistant-spru — SQL-ассистент (read-only)

<!-- skills.sh -->
[![skills.sh](https://skills.sh/Stason1985/sql-assistant-spru)](https://skills.sh/Stason1985/sql-assistant-spru) · [каталог skills.sh](https://skills.sh/Stason1985/sql-assistant-spru) · [sql-assistant-spru на npm](https://www.npmjs.com/package/sql-assistant-spru)

## Установка в ИИ-агента (skills.sh)

```bash
npx skills add Stason1985/sql-assistant-spru
```

Строит безопасный SELECT-запрос по схеме БД и вопросу на естественном языке. Установка скилла бесплатная.

Тот же скилл как npm-пакет (npx, без установки в проект):

```bash
npx sql-assistant-spru --help
```


Из схемы базы данных (DDL, список таблиц или CSV) и вопроса на естественном языке —
готовый **SELECT**-запрос и план его выполнения. Только чтение: `INSERT`, `UPDATE`,
`DELETE` и DDL отклоняются с объяснением, почему запрос нельзя выполнить.

Работает оффлайн (Node 22+, только стандартная библиотека). API-ключи и базы данных не нужны:
для проверки пакет сам создаёт временную SQLite-базу из присланной схемы и выполняет на ней
настоящий `SELECT` в режиме `readOnly`.

**Публичная цена: 100 ₽.** Оплата вручную через СБП QR: [ссылка для оплаты](https://spru.run/) —
уточните актуальные реквизиты у продавца. В v1 оплата не встроена в код: пакет полностью функционален.

English README: [README.en.md](README.en.md)

---

## Установка

```bash
npx sql-assistant-spru --help
```

Или в проект:

```bash
npm install sql-assistant-spru
npx sql-assistant --version
```

Зависимостей нет, время установки — **2–8 секунд**.

## Использование

```bash
# собрать SQL по схеме и вопросу
npx sql-assistant-spru --schema schema.sql --question "Сколько заказов в статусе paid по городам?"

# выполнить на временной базе из этой схемы (ваш файл БД не открывается)
npx sql-assistant-spru --schema schema.sql --question "Какая сумма заказов по городам?" --execute

# план выполнения
npx sql-assistant-spru --schema schema.sql --question "Покажи последние 5 заказов клиента 3" --format explain

# машиночитаемый ответ (для агентов)
npx sql-assistant-spru --schema schema.sql --question "Сколько уникальных клиентов в каждом городе?" --format json

# самопроверка: реальный локальный SELECT + проверка отказа мутаций
npx sql-assistant-spru --check
```

| Опция | Смысл |
|---|---|
| `--schema PATH` | файл с DDL (`CREATE TABLE ...`), списком таблиц или CSV |
| `--question TEXT` | вопрос на естественном языке (русский или английский) |
| `--dialect sqlite\|postgres` | диалект SQL (по умолчанию `sqlite`) |
| `--format sql\|explain\|json` | формат вывода; `explain` печатает план, `json` — объект для агентов |
| `--execute` | выполнить SELECT на временной базе, собранной из схемы |
| `--check` | демо-проверка: реальный SELECT, план, отказ четырёх мутаций |
| `--help`, `--version` | справка и версия |

### Ответ в JSON

```json
{
  "status": "ok",
  "sql": "SELECT COUNT(*) AS count\nFROM orders\nWHERE status = 'paid'\nGROUP BY city",
  "table": "orders",
  "dialect": "sqlite",
  "result": { "columns": ["count"], "rows": [[1], [1], [1]] }
}
```

`status` бывает:

- `ok` — запрос построен;
- `needs_clarification` — вопрос неоднозначен (непонятна таблица или колонка агрегата). **Задайте уточняющий вопрос пользователю, а не угадывайте**;
- `rejected` — вопрос/запрос требует изменения данных.

## MCP-сервер

В пакете есть stdio MCP-сервер (JSON-RPC 2.0, без зависимостей) с одним инструментом
`sql_assistant(schema, question, dialect)`. Настройка клиента:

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

Проверка вручную:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | npx sql-assistant-spru-mcp
```

Инструмент помечен `readOnlyHint: true`.

## Безопасность (read-only)

- Запрос должен начинаться с `SELECT`, `WITH`, `EXPLAIN`, `VALUES` или `TABLE`.
- Запрещены `INSERT`, `UPDATE`, `DELETE`, `DROP`, `CREATE`, `ALTER`, `TRUNCATE`, `REPLACE`,
  `GRANT`, `REVOKE`, `ATTACH`, `VACUUM`, `PRAGMA` — и по слову в вопросе, и по тексту SQL.
- Исполнение идёт только по временной базе, собранной из присланной схемы, через
  read-only-соединение; ваши файлы и таблицы не читаются и не меняются.
- Строковые значения экранируются (одинарные кавычки удваиваются).

Пример отказа:

```
$ npx sql-assistant-spru --schema schema.sql --question "Удали все заказы из таблицы orders"
вопрос требует изменения данных — SQL-ассистент работает только в режиме чтения (SELECT). ...
```

## Примеры

Три-пять готовых сценариев — в каталоге [`examples/`](examples/):

| Файл | Что показывает |
|---|---|
| [`examples/01-count-by-city.md`](examples/01-count-by-city.md) | COUNT + GROUP BY по статусу и городу |
| [`examples/02-sum-by-city.md`](examples/02-sum-by-city.md) | SUM по городу |
| [`examples/03-last-orders.md`](examples/03-last-orders.md) | выборка последних N записей с ORDER BY / LIMIT |
| [`examples/04-distinct-customers.md`](examples/04-distinct-customers.md) | COUNT(DISTINCT) по городам |
| [`examples/05-readonly-guard.md`](examples/05-readonly-guard.md) | отказ DELETE/UPDATE/DROP/INSERT и неоднозначный вопрос |

Прогнать все сценарии одним скриптом:

```bash
bash examples/run-examples.sh
```

## Ограничения v1

- Работает по текстовой схеме (DDL/список таблиц/CSV), а не подключается к живой базе.
- Понимает базовые конструкции: `SELECT`, `WHERE`, `GROUP BY`, `ORDER BY`, `LIMIT`,
  `COUNT/SUM/AVG/MAX/MIN`, `DISTINCT`.
- Нет ORM-интеграций, нет миграций, нет витрин; PostgreSQL — как диалект генерации.

## Документация

- Репозиторий: <https://github.com/Stason1985/sql-assistant-spru>
- Установка: [INSTALL.md](INSTALL.md)
- MCP Registry: `io.github.Stason1985/sql-assistant-spru`

## Лицензия

MIT — [LICENSE](LICENSE). © 2026 ИП Шакун Станислав Аркадьевич
