"""Every CLI-emitted artifact validates against its frozen contract schema."""
import json

import pytest

from conftest import ARTIFACT_NAMES
from hpx_sim.io.contract import ContractError, emit, load_schema, validate


@pytest.mark.parametrize("name", ARTIFACT_NAMES)
def test_pipeline_artifact_validates(artifacts, name):
    assert name in artifacts, f"pipeline.run_all missing artifact {name!r}"
    errors = validate(artifacts[name], name)
    assert not errors, f"{name} schema errors: {errors}"


@pytest.mark.parametrize("name", ARTIFACT_NAMES)
def test_cli_emitted_file_validates(cli_all_dir, name):
    path = cli_all_dir / f"{name}.json"
    assert path.is_file(), f"CLI 'all' did not write {name}.json"
    with open(path) as f:
        obj = json.load(f)
    errors = validate(obj, name)
    assert not errors, f"{name}.json schema errors: {errors}"


def test_cli_writes_exactly_the_contract_artifacts(cli_all_dir):
    written = {p.stem for p in cli_all_dir.glob("*.json")}
    assert written == set(ARTIFACT_NAMES)


@pytest.mark.parametrize("name", ARTIFACT_NAMES)
def test_schema_loads(name):
    schema = load_schema(name)
    assert isinstance(schema, dict) and schema.get("type") == "object"


def test_load_schema_unknown_name_raises():
    with pytest.raises(KeyError):
        load_schema("definitely_not_a_schema")


def test_emit_rejects_invalid_object(tmp_path):
    with pytest.raises(ContractError):
        emit({"not": "a roster"}, "roster", tmp_path)
    assert not (tmp_path / "roster.json").exists(), "emit wrote an invalid artifact"


def test_emit_writes_valid_object(artifacts, tmp_path):
    path = emit(artifacts["roster"], "roster", tmp_path)
    with open(path) as f:
        assert json.load(f) == artifacts["roster"]
