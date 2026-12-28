#!/usr/bin/env python3
"""SQL-ассистент — клиент публичного MCP-сервера (только стандартная библиотека).

Использование:
    python3 sql_assistant_client.py --schema schema.sql --question "..." [--execute] [--json]

Если MCP-эндпоинт недоступен, скрипт сообщает об этом и подсказывает
локальный оффлайн-режим: python3 sql_assistant.py --schema ... --question ...
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

ENDPOINT = os.environ.get("SPRU_SQL_ASSISTANT_MCP_URL", "https://sql-assistant-mcp.spru.run/mcp")
PROTOCOL_VERSION = "2025-06-18"


def _post(payload: dict, session: str | None) -> tuple[dict, str | None]:
    body = json.dumps(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if session:
        headers["Mcp-Session-Id"] = session
    req = urllib.request.Request(ENDPOINT, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=90) as resp:
        raw = resp.read().decode("utf-8", "replace")
        new_session = resp.headers.get("Mcp-Session-Id") or session
    if raw.startswith("event:") or "\ndata:" in raw:
        raw = "".join(line[5:].strip() for line in raw.splitlines() if line.startswith("data:"))
    if not raw.strip():
        return {}, new_session
    return json.loads(raw), new_session


def call_tool(schema: str, question: str, dialect: str, execute: bool) -> dict:
    init, session = _post(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {},
                "clientInfo": {"name": "sql-assistant-skill", "version": "0.1.0"},
            },
        },
        None,
    )
    if "error" in init:
        raise RuntimeError("initialize failed: %s" % init["error"])
    _post({"jsonrpc": "2.0", "method": "notifications/initialized", "params": {}}, session)
    res, _ = _post(
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "sql_assistant",
                "arguments": {
                    "schema": schema,
                    "question": question,
                    "dialect": dialect,
                    "execute": execute,
                },
            },
        },
        session,
    )
    if "error" in res:
        raise RuntimeError("tools/call failed: %s" % res["error"])
    return res.get("result", {})


def main() -> int:
    p = argparse.ArgumentParser(description="SQL-ассистент через MCP")
    p.add_argument("--schema", required=True)
    p.add_argument("--question", required=True)
    p.add_argument("--dialect", default="sqlite", choices=["sqlite", "postgres"])
    p.add_argument("--execute", action="store_true")
    p.add_argument("--json", action="store_true")
    args = p.parse_args()

    schema = open(args.schema, encoding="utf-8").read()
    try:
        result = call_tool(schema, args.question, args.dialect, args.execute)
    except (urllib.error.URLError, RuntimeError, TimeoutError) as e:
        print("MCP-эндпоинт недоступен: %s" % e, file=sys.stderr)
        print("Оффлайн-режим: python3 sql_assistant.py --schema %s --question %r" % (args.schema, args.question), file=sys.stderr)
        return 1
    texts = [c.get("text", "") for c in result.get("content", [])]
    body = "\n".join(texts)
    if args.json:
        print(body)
        return 0
    try:
        data = json.loads(body)
    except Exception:  # noqa: BLE001
        print(body)
        return 0
    if data.get("status") == "ok":
        print(data.get("sql", ""))
        if data.get("plan"):
            print("")
            for line in data["plan"]:
                print(line)
        res = data.get("result")
        if res and res.get("columns"):
            print("")
            print("Колонки: " + ", ".join(res["columns"]))
            for row in res.get("rows", []):
                print("  " + " | ".join(str(x) for x in row))
        return 0
    print(body)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
