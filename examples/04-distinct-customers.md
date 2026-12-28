# Пример 4. COUNT(DISTINCT): уникальные клиенты по городам

**Вход:** вопрос «Сколько уникальных клиентов в каждом городе?»

```bash
npx sql-assistant-spru --schema examples/schema.sql \
  --question "Сколько уникальных клиентов в каждом городе?" --execute
```

**Вывод:**

```
SELECT COUNT(DISTINCT id) AS count
FROM customers
GROUP BY city

Колонки: count
  1
  1
  1
  1
  1
```

Слово «уникальных» включает `DISTINCT`, таблица выбрана `customers`
(а не `orders`) — по совпадению синонимов «клиент/клиенты».
