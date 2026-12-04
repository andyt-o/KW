#!/usr/bin/env python3
# Generates src/lib/api/generated.ts from packages/contracts (openapi.yaml and schemas/*.json).
import json
import re
import sys
from pathlib import Path

import yaml

WEB_ROOT = Path(__file__).resolve().parent.parent
CONTRACT_ROOT = WEB_ROOT.parent.parent / "packages" / "contracts"
OUTPUT = WEB_ROOT / "src" / "lib" / "api" / "generated.ts"

RESERVED_NAMES = {"Map": "MapModel", "Error": "ErrorEnvelope"}
HTTP_METHODS = ("get", "post", "put", "patch", "delete")
IDENTIFIER = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")


class Generator:
    def __init__(self, spec: dict, schema_files: dict[str, dict]):
        self.spec = spec
        self.schema_files = schema_files
        self.file_names: dict[str, str] = {}
        self.emitted: list[str] = []
        self.emitted_names: set[str] = set()

    def type_name_for_file(self, filename: str) -> str:
        if filename in self.file_names:
            return self.file_names[filename]
        title = self.schema_files[filename].get("title") or filename.removesuffix(".json")
        name = RESERVED_NAMES.get(title, title)
        self.file_names[filename] = name
        body = self.ts(self.schema_files[filename], base_dir=None)
        self.add_declaration(name, body)
        return name

    def add_declaration(self, name: str, body: str) -> None:
        if name in self.emitted_names:
            raise SystemExit(f"duplicate generated type name: {name}")
        self.emitted_names.add(name)
        self.emitted.append(f"export type {name} = {body};")

    def resolve_ref(self, ref: str) -> str:
        if ref.startswith("#/components/schemas/"):
            comp_name = ref.rsplit("/", 1)[1]
            comp = self.spec["components"]["schemas"][comp_name]
            if set(comp.keys()) == {"$ref"}:
                return self.resolve_ref(comp["$ref"])
            name = RESERVED_NAMES.get(comp_name, comp_name)
            if name not in self.emitted_names:
                self.add_declaration(name, self.ts(comp, base_dir=None))
            return name
        if ref.startswith("#/"):
            raise SystemExit(f"unsupported local ref: {ref}")
        location, _, pointer = ref.partition("#")
        filename = location.rsplit("/", 1)[-1]
        if filename not in self.schema_files:
            raise SystemExit(f"unknown schema file in $ref: {ref}")
        if pointer:
            return self.ts(self.json_pointer(self.schema_files[filename], pointer), base_dir=None)
        return self.type_name_for_file(filename)

    def json_pointer(self, document: dict, pointer: str) -> dict:
        node: object = document
        for segment in pointer.lstrip("/").split("/"):
            key = segment.replace("~1", "/").replace("~0", "~")
            if not isinstance(node, dict) or key not in node:
                raise SystemExit(f"unresolved JSON pointer: #{pointer}")
            node = node[key]
        if not isinstance(node, dict):
            raise SystemExit(f"JSON pointer is not a schema object: #{pointer}")
        return node

    def ts(self, schema: dict, base_dir) -> str:
        if "$ref" in schema:
            return self.resolve_ref(schema["$ref"])
        if "const" in schema:
            return json.dumps(schema["const"])
        if "enum" in schema:
            return " | ".join(json.dumps(v) for v in schema["enum"])
        if "allOf" in schema:
            return self.all_of(schema, base_dir)
        if "oneOf" in schema:
            return " | ".join(self.ts(part, base_dir) for part in schema["oneOf"])
        kind = schema.get("type")
        if isinstance(kind, list):
            parts = []
            for single in kind:
                if single == "null":
                    parts.append("null")
                else:
                    parts.append(self.ts({**schema, "type": single}, base_dir))
            return " | ".join(dict.fromkeys(parts))
        if kind == "string":
            return "Blob" if schema.get("format") == "binary" else "string"
        if kind in ("integer", "number"):
            return "number"
        if kind == "boolean":
            return "boolean"
        if kind == "null":
            return "null"
        if kind == "array":
            item = self.ts(schema.get("items", {}), base_dir)
            return f"({item})[]" if ("|" in item or "&" in item) else f"{item}[]"
        if kind == "object" or "properties" in schema or "additionalProperties" in schema:
            return self.object_type(schema, base_dir)
        return "unknown"

    def all_of(self, schema: dict, base_dir) -> str:
        base_schema = {k: v for k, v in schema.items() if k != "allOf"}
        parts = [base_schema] if base_schema.keys() - {"$schema", "$id", "title", "description"} else []
        conditionals = []
        for part in schema["allOf"]:
            if "if" in part:
                conditionals.append(part)
            else:
                parts.append(part)
        if len(conditionals) > 1:
            raise SystemExit("unsupported: more than one if/then/else in allOf")
        base_ts = " & ".join(f"({self.ts(part, base_dir)})" for part in parts) or "{}"
        if not conditionals:
            return base_ts
        return self.conditional(base_ts, schema, conditionals[0], base_dir)

    def conditional(self, base_ts: str, schema: dict, cond: dict, base_dir) -> str:
        then_ts = self.ts(cond["then"], base_dir) if "then" in cond else "{}"
        else_ts = self.ts(cond["else"], base_dir) if "else" in cond else "{}"
        if_props = cond["if"].get("properties", {})
        if len(if_props) != 1 or "const" not in next(iter(if_props.values())):
            return f"({base_ts} & ({then_ts} | {else_ts}))"
        key, guard = next(iter(if_props.items()))
        value = guard["const"]
        base_prop = schema.get("properties", {}).get(key, {})
        all_values = base_prop.get("enum")
        if all_values is None:
            raise SystemExit(f"unsupported: discriminator {key} has no enum in base schema")
        rest = [v for v in all_values if v != value]
        then_branch = f"({base_ts} & {{ {json.dumps(key)}: {json.dumps(value)} }} & ({then_ts}))"
        if not rest:
            return f"({then_branch} | ({base_ts} & ({else_ts})))" if "else" in cond else then_branch
        rest_ts = " | ".join(json.dumps(v) for v in rest)
        else_branch = f"({base_ts} & {{ {json.dumps(key)}: {rest_ts} }} & ({else_ts}))"
        return f"({then_branch} | {else_branch})"

    def object_type(self, schema: dict, base_dir) -> str:
        properties = schema.get("properties")
        additional = schema.get("additionalProperties", False if properties else True)
        if not properties:
            if additional is False:
                return "Record<string, never>"
            if additional is True:
                return "Record<string, unknown>"
            return f"Record<string, {self.ts(additional, base_dir)}>"
        required = set(schema.get("required", []))
        lines = []
        for key, prop in properties.items():
            optional = "" if key in required else "?"
            label = key if IDENTIFIER.match(key) else json.dumps(key)
            lines.append(f"{label}{optional}: {self.ts(prop, base_dir)};")
        if additional is True:
            lines.append("[key: string]: unknown;")
        elif isinstance(additional, dict):
            lines.append(f"[key: string]: {self.ts(additional, base_dir)};")
        inner = " ".join(lines)
        return "{ " + inner + " }"

    def parameter(self, param: dict) -> dict:
        if "$ref" in param:
            return self.spec["components"]["parameters"][param["$ref"].rsplit("/", 1)[1]]
        return param

    def operation_entries(self) -> list[dict]:
        entries = []
        for path, item in self.spec["paths"].items():
            shared = [self.parameter(p) for p in item.get("parameters", [])]
            for method in HTTP_METHODS:
                op = item.get(method)
                if not op:
                    continue
                entries.append(self.operation(path, method, op, shared))
        return entries

    def operation(self, path: str, method: str, op: dict, shared: list[dict]) -> dict:
        params = [self.parameter(p) for p in op.get("parameters", [])]
        all_params = shared + params
        path_fields = []
        query_fields = []
        for param in all_params:
            if param["name"] == "X-WayTogether-Client":
                continue
            field_type = self.ts(param["schema"], None)
            optional = "" if param.get("required") else "?"
            label = param["name"] if IDENTIFIER.match(param["name"]) else json.dumps(param["name"])
            if param["in"] == "path":
                path_fields.append(f"{label}: {field_type};")
            elif param["in"] == "query":
                query_fields.append(f"{label}{optional}: {field_type};")

        body_type = "undefined"
        body_kind = "none"
        request_body = op.get("requestBody")
        if request_body:
            for content_type, media in request_body["content"].items():
                body_kind = "multipart" if content_type == "multipart/form-data" else "json"
                body_type = self.ts(media["schema"], None)
                break

        output_types: list[str] = []
        output_kind = "none"
        for code, response in op["responses"].items():
            if not str(code).startswith("2"):
                continue
            content = response.get("content", {})
            if not content:
                continue
            first_type, media = next(iter(content.items()))
            if first_type == "application/json":
                output_kind = "json"
                output_types.append(self.ts(media["schema"], None))
            else:
                output_kind = "blob"
                output_types.append("Blob")
        output_type = " | ".join(dict.fromkeys(output_types)) if output_types else "void"

        input_fields = []
        if path_fields:
            input_fields.append(f"params: {{ {' '.join(path_fields)} }};")
        if query_fields:
            input_fields.append(f"query?: {{ {' '.join(query_fields)} }};")
        if body_kind != "none":
            input_fields.append(f"body: {body_type};")
        input_type = "{ " + " ".join(input_fields) + " }" if input_fields else "undefined"

        return {
            "id": op["operationId"],
            "method": method.upper(),
            "path": path,
            "body": body_kind,
            "output": output_kind,
            "input_type": input_type,
            "output_type": output_type,
        }


def load_inputs() -> tuple[dict, dict[str, dict]]:
    spec = yaml.safe_load((CONTRACT_ROOT / "openapi.yaml").read_text(encoding="utf-8"))
    schema_files = {}
    for path in sorted((CONTRACT_ROOT / "schemas").glob("*.json")):
        schema_files[path.name] = json.loads(path.read_text(encoding="utf-8"))
    return spec, schema_files


def render(gen: Generator, operations: list[dict]) -> str:
    lines = [
        "// @generated by apps/web/scripts/gen-api-types.py from packages/contracts. Do not edit.",
        "",
    ]
    lines.extend(gen.emitted)
    lines.append("")
    lines.append("export const OPERATIONS = {")
    for op in operations:
        lines.append(
            f"  {op['id']}: {{ method: {json.dumps(op['method'])}, path: {json.dumps(op['path'])}, "
            f"body: {json.dumps(op['body'])}, output: {json.dumps(op['output'])} }},"
        )
    lines.append("} as const;")
    lines.append("")
    lines.append("export type OperationName = keyof typeof OPERATIONS;")
    lines.append("")
    lines.append("export interface OperationTypes {")
    for op in operations:
        lines.append(f"  {op['id']}: {{ input: {op['input_type']}; output: {op['output_type']} }};")
    lines.append("}")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    spec, schema_files = load_inputs()
    gen = Generator(spec, schema_files)
    for filename in schema_files:
        gen.type_name_for_file(filename)
    for comp_name in spec["components"]["schemas"]:
        gen.resolve_ref(f"#/components/schemas/{comp_name}")
    operations = gen.operation_entries()
    ids = [op["id"] for op in operations]
    if len(ids) != len(set(ids)):
        raise SystemExit("duplicate operationId in openapi.yaml")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(render(gen, operations), encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(WEB_ROOT)}: {len(operations)} operations, {len(gen.emitted)} types")
    return 0


if __name__ == "__main__":
    sys.exit(main())
