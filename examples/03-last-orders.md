# Пример 3. Последние N записей: ORDER BY + LIMIT

**Вход:** вопрос «Покажи последние 5 заказов клиента с customer_id 3»

```bash
npx sql-assistant-spru --schema examples/schema.sql \
  --question "Покажи последние 5 заказов клиента с customer_id 3" --execute
```

**Вывод:**

```
SELECT *
FROM orders
WHERE customer_id = 3
ORDER BY created_at DESC
LIMIT 5

Колонки: id, customer_id, amount, status, city, created_at
```

Число «последние 5» распознано как `LIMIT 5`, «последние» — как сортировка по дате
по убыванию (`created_at DESC`), `customer_id = 3` — как условие по идентификатору.
