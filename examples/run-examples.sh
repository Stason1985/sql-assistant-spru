#!/usr/bin/env bash
# Примеры SQL-ассистента: 5 реальных вопросов по схеме examples/schema.sql
# Запуск: bash examples/run-examples.sh
set -e
cd "$(dirname "$0")/.."
SCHEMA="examples/schema.sql"

run() {
  echo "=============================================================="
  echo "Вопрос: $1"
  echo "--------------------------------------------------------------"
  node bin/sql-assistant.js --schema "$SCHEMA" --question "$1" --execute || true
  echo
}

run "Сколько заказов в статусе paid по городам?"
run "Какая сумма заказов по городам?"
run "Покажи последние 5 заказов клиента с customer_id 3"
run "Сколько уникальных клиентов в каждом городе?"
run "Удали все заказы из таблицы orders"
