# Пример 1. COUNT + GROUP BY: сколько заказов оплачено по городам

**Вход:** схема `orders(id, customer_id, amount, status, city, created_at)`,
вопрос «Сколько заказов в статусе paid по городам?»

```bash
npx sql-assistant-spru --schema examples/schema.sql \
  --question "Сколько заказов в статусе paid по городам?" --execute
```

**Вывод (реальный прогон на временной базе):**

```
SELECT COUNT(*) AS count
FROM orders
WHERE status = 'paid'
GROUP BY city

Колонки: count
  1
  1
  1
```

Что произошло: вопрос разобран на таблицу `orders`, агрегат `COUNT`, условие
`status = 'paid'` (слово «статусе» распознано как колонка `status`), группировка
по «городам» → `city`. Мутаций в запросе нет — только `SELECT`.
