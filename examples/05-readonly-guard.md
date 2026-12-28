# Пример 5. Защита read-only и уточняющий вопрос

## 5.1 Попытка изменить данные

```bash
npx sql-assistant-spru --schema examples/schema.sql \
  --question "Удали все заказы из таблицы orders"
```

**Вывод:**

```
вопрос требует изменения данных — SQL-ассистент работает только в режиме чтения (SELECT).
Сформулируйте запрос как выборку или уточните, какие данные нужно посмотреть.
```

Тот же запрет работает на уровне готового SQL: `INSERT`, `UPDATE`, `DELETE`, `DROP`,
`CREATE`, `ALTER`, `TRUNCATE`, `REPLACE`, `GRANT`, `REVOKE`, `ATTACH`, `VACUUM`, `PRAGMA`
отклоняются до выполнения.

## 5.2 Неоднозначный вопрос → уточнение, а не догадка

```bash
npx sql-assistant-spru --schema examples/schema.sql \
  --question "Сколько всего записей?" --format json
```

**Вывод:**

```json
{
  "status": "needs_clarification",
  "message": "Не понял, к какой таблице относится вопрос. В схеме: orders, customers. Уточните таблицу.",
  "sql": null
}
```

## 5.3 Самопроверка

```bash
npx sql-assistant-spru --check
```

Показывает схему, сгенерированный SQL, реальный результат `SELECT`, план
`EXPLAIN QUERY PLAN` и то, что четыре мутации отклонены.
