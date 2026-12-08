"""OpenAPI 3.1 specification integrity and Flask route parity tests."""

from __future__ import annotations

from pathlib import Path
import re
from typing import Any

from flask import Flask
from flask.testing import FlaskClient
import yaml

OPENAPI_PATH = Path(__file__).resolve().parents[1] / "openapi.yaml"
HTTP_METHODS = frozenset({"GET", "POST", "PUT", "PATCH", "DELETE"})
META_EXCLUDED_PATHS = frozenset({"/api/v1/openapi.yaml"})
_FLASK_PARAM_RE = re.compile(r"<(?:[^:>]+:)?([^>]+)>")
_OPENAPI_PARAM_RE = re.compile(r"\{[^}]+\}")


def _load_openapi_spec() -> dict[str, Any]:
    raw = OPENAPI_PATH.read_text(encoding="utf-8")
    parsed = yaml.safe_load(raw)
    assert isinstance(parsed, dict), "api/openapi.yaml must parse to a YAML mapping"
    return parsed


def _canonicalize_flask_rule(rule_path: str) -> str:
    """Replace Flask <converter:name> segments with generic {} placeholders for parity matching."""
    return _FLASK_PARAM_RE.sub("{}", rule_path)


def _canonicalize_openapi_path(openapi_path: str) -> str:
    """Replace OpenAPI {param} segments with generic {} placeholders for parity matching."""
    return _OPENAPI_PARAM_RE.sub("{}", openapi_path)


def _iter_refs(node: Any) -> list[str]:
    refs: list[str] = []
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "$ref" and isinstance(value, str):
                refs.append(value)
            else:
                refs.extend(_iter_refs(value))
    elif isinstance(node, list):
        for item in node:
            refs.extend(_iter_refs(item))
    return refs


def test_openapi_spec_is_valid_3_1_with_unique_operations_and_valid_refs() -> None:
    spec = _load_openapi_spec()

    version = str(spec.get("openapi", ""))
    assert version.startswith("3.1."), f"Expected OpenAPI 3.1.x, got {version!r}"

    info = spec.get("info")
    assert isinstance(info, dict)
    assert isinstance(info.get("title"), str) and info["title"].strip()
    assert isinstance(info.get("version"), str) and info["version"].strip()

    paths = spec.get("paths")
    assert isinstance(paths, dict) and len(paths) > 0

    components = spec.get("components")
    assert isinstance(components, dict)
    schemas = components.get("schemas")
    assert isinstance(schemas, dict) and len(schemas) > 0

    # Verify every internal $ref resolves to a defined schema/component
    missing_refs: list[str] = []
    for ref in _iter_refs(spec):
        if ref.startswith("#/components/schemas/"):
            schema_name = ref.removeprefix("#/components/schemas/")
            if schema_name not in schemas:
                missing_refs.append(ref)
        elif ref.startswith("#/"):
            parts = ref.removeprefix("#/").split("/")
            cursor: Any = spec
            for part in parts:
                if isinstance(cursor, dict) and part in cursor:
                    cursor = cursor[part]
                else:
                    missing_refs.append(ref)
                    break
    assert not missing_refs, f"Dangling $ref entries in api/openapi.yaml: {sorted(set(missing_refs))}"

    # Verify unique operationIds and non-empty responses across all documented operations
    seen_operation_ids: set[str] = set()
    duplicate_operation_ids: list[str] = []
    for path_key, path_item in paths.items():
        assert isinstance(path_item, dict), f"Path item {path_key} must be a mapping"
        for method_key, operation in path_item.items():
            if method_key.upper() not in HTTP_METHODS:
                continue
            assert isinstance(operation, dict), f"{method_key.upper()} {path_key} must be a mapping"
            op_id = operation.get("operationId")
            assert isinstance(op_id, str) and op_id.strip(), (
                f"Missing operationId for {method_key.upper()} {path_key}"
            )
            if op_id in seen_operation_ids:
                duplicate_operation_ids.append(op_id)
            seen_operation_ids.add(op_id)

            responses = operation.get("responses")
            assert isinstance(responses, dict) and len(responses) > 0, (
                f"Missing responses for {method_key.upper()} {path_key}"
            )

    assert not duplicate_operation_ids, (
        f"Duplicate operationId values in api/openapi.yaml: {duplicate_operation_ids}"
    )


def test_openapi_spec_documents_every_registered_api_v1_route(app: Flask) -> None:
    spec = _load_openapi_spec()
    paths: dict[str, Any] = spec["paths"]

    documented_routes: set[tuple[str, str]] = set()
    for openapi_path, path_item in paths.items():
        if not openapi_path.startswith("/api/v1/"):
            continue
        canonical = _canonicalize_openapi_path(openapi_path)
        for method_key in path_item:
            method_upper = method_key.upper()
            if method_upper in HTTP_METHODS:
                documented_routes.add((canonical, method_upper))

    registered_routes: set[tuple[str, str]] = set()
    for rule in app.url_map.iter_rules():
        if not rule.rule.startswith("/api/v1/"):
            continue
        if rule.rule in META_EXCLUDED_PATHS:
            continue
        canonical = _canonicalize_flask_rule(rule.rule)
        for method in rule.methods or set():
            if method in HTTP_METHODS:
                registered_routes.add((canonical, method))

    undocumented = sorted(registered_routes - documented_routes)
    orphan_documented = sorted(documented_routes - registered_routes)

    assert not undocumented, f"Registered Flask /api/v1/* routes missing from api/openapi.yaml: {undocumented}"
    assert not orphan_documented, f"Documented OpenAPI routes not registered in Flask: {orphan_documented}"


def test_openapi_yaml_endpoint_serves_valid_spec(client: FlaskClient) -> None:
    resp = client.get("/api/v1/openapi.yaml")
    assert resp.status_code == 200
    assert "yaml" in resp.mimetype
    served = yaml.safe_load(resp.get_data(as_text=True))
    assert isinstance(served, dict)
    assert str(served.get("openapi", "")).startswith("3.1.")
