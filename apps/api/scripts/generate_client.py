"""Generate the TypeScript client from the FastAPI OpenAPI document."""

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "apps/api"))


def ts(schema: dict[str, Any]) -> str:
    if "$ref" in schema:
        return str(schema["$ref"]).rsplit("/", 1)[1]
    if "enum" in schema:
        return " | ".join(json.dumps(item) for item in schema["enum"])
    if "anyOf" in schema:
        return " | ".join(ts(option) for option in schema["anyOf"])
    if schema.get("type") == "array":
        return f"Array<{ts(schema['items'])}>"
    if schema.get("type") == "object" and "properties" in schema:
        parts = []
        for key, value in sorted(schema["properties"].items()):
            optional = "" if key in schema.get("required", []) else "?"
            parts.append(f"  {key}{optional}: {ts(value)};")
        return "{\n" + "\n".join(parts) + "\n}"
    return {
        "string": "string",
        "integer": "number",
        "number": "number",
        "boolean": "boolean",
        "null": "null",
    }[schema["type"]]


def render(doc: dict[str, Any]) -> str:
    lines = ["// Generated from FastAPI OpenAPI. Run make contracts after changing routes.", ""]
    operations = []
    referenced: set[str] = set()
    for path, methods in sorted(doc["paths"].items()):
        for verb, op in sorted(methods.items()):
            if not path.startswith("/api/v1/"):
                continue
            # OpenAPI may list parameters inherited from dependencies after route parameters.
            # Keep the client's positional arguments in URL order.
            params = [name + ": string" for name in re.findall(r"\{(\w+)\}", path)]
            body = (
                op.get("requestBody", {})
                .get("content", {})
                .get("application/json", {})
                .get("schema")
            )
            if body:
                params.append("body: " + ts(body))
            keyed = any(p["name"].lower() == "idempotency-key" for p in op.get("parameters", []))
            if keyed:
                params.append("key: string")
            success = next(v for k, v in op["responses"].items() if k.startswith("2"))
            schema = success.get("content", {}).get("application/json", {}).get("schema")
            result = ts(schema) if schema else "void"
            for node in (body, schema):
                if node:
                    referenced.update(
                        re.findall(r"#/components/schemas/([A-Za-z0-9_]+)", json.dumps(node))
                    )
            # Template substitutions encode every path component before interpolation.
            url = re.sub(r"\{(\w+)\}", lambda m: "$" + "{encodeURIComponent(" + m[1] + ")}", path)
            args = ", ".join(
                [json.dumps(verb.upper()), chr(96) + url + chr(96)]
                + (["body"] if body else [])
                + (["key"] if keyed else [])
            )
            operations.append(
                f"  {op['operationId']}: ({', '.join(params)}) => send<{result}>({args}),"
            )
    schemas = doc["components"]["schemas"]
    pending = list(referenced)
    while pending:
        key = pending.pop()
        nested = set(re.findall(r"#/components/schemas/([A-Za-z0-9_]+)", json.dumps(schemas[key])))
        pending.extend(nested - referenced)
        referenced.update(nested)
    for key in sorted(referenced):
        lines.extend([f"export type {key} = {ts(schemas[key])};", ""])
    lines.extend(
        [
            "export type Transport = <T>(method: string, path: string, body?: unknown, key?: string) => Promise<T>;",
            "export const createClient = (send: Transport) => ({",
            *sorted(operations),
            "});",
            "",
        ]
    )
    return "\n".join(lines)


if __name__ == "__main__":
    import secrets
    from app.core.config import Settings
    from app.main import create_app

    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--stdout", action="store_true")
    args = parser.parse_args()
    config = Settings.model_validate(
        dict(
            app_env="test",
            auth_mode="sandbox",
            web_origin="http://localhost:3000",
            database_url="postgresql+psycopg://operix_runtime:unused@localhost/test",
            redis_url="redis://localhost",
            sandbox_signing_key=secrets.token_urlsafe(32),
            invitation_secret=secrets.token_urlsafe(32),
            sandbox_owner_password=secrets.token_urlsafe(24),
            sandbox_staff_password=secrets.token_urlsafe(24),
        )
    )
    content = render(create_app(config).openapi())
    if args.stdout:
        sys.stdout.write(content)
        sys.exit(0)
    target = ROOT / "packages/contracts/client.ts"
    if args.check:
        sys.exit(
            0 if target.read_text(encoding="utf-8") == content else "Generated API client differs."
        )
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8", newline="\n")
