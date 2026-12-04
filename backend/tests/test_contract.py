"""Run only against the disposable database created by Validate.ps1."""
import json
import os
from datetime import datetime
from decimal import Decimal
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect
from app.main import app
from app.database import engine

SPEC = json.loads((Path(__file__).parent / 'specification.json').read_text())
PATH = '/api/' + SPEC['entity_name']
FIELDS = SPEC['fields']
VALUES = {'text': 'Example customer', 'integer': 2024, 'decimal': '12.34', 'boolean': False, 'date': '2026-01-20', 'datetime': '2026-01-20T12:30:00+00:00'}
CHANGED = {'text': 'Updated customer', 'integer': 2025, 'decimal': '99.50', 'boolean': True, 'date': '2026-02-01', 'datetime': '2026-02-01T18:00:00+00:00'}
INVALID = {'text': '', 'integer': 'not-an-integer', 'decimal': 'not-a-number', 'boolean': 'not-a-boolean', 'date': 'not-a-date', 'datetime': 'not-a-datetime'}

@pytest.fixture()
def client():
    if os.environ.get('CRUD_VERIFY') != '1':
        pytest.fail('Use Validate.ps1: these tests require a disposable database.')
    assert engine.dialect.name == 'postgresql'
    with TestClient(app) as instance:
        yield instance

def payload(values=VALUES):
    return {field['name']: values[field['type']] for field in FIELDS}

def assert_values(record, expected):
    assert type(record['id']) is int
    assert set(record) == {'id', *[f['name'] for f in FIELDS]}
    for field in FIELDS:
        actual, value = record[field['name']], expected[field['name']]
        if value is None:
            assert actual is None
        elif field['type'] == 'decimal':
            assert Decimal(str(actual)) == Decimal(str(value))
        elif field['type'] == 'datetime':
            assert datetime.fromisoformat(actual.replace('Z', '+00:00')) == datetime.fromisoformat(value)
        else:
            assert type(actual) is type(value)
            assert actual == value

def test_migrated_schema(client):
    inspector = inspect(engine)
    columns = {c['name']: c for c in inspector.get_columns(SPEC['entity_name'])}
    assert set(columns) == {'id', *[f['name'] for f in FIELDS]}
    assert inspector.get_pk_constraint(SPEC['entity_name'])['constrained_columns'] == ['id']
    for field in FIELDS:
        assert columns[field['name']]['nullable'] is (not field['required'])
    assert client.get('/health').status_code == 200

def test_crud_roundtrip(client):
    response = client.post(PATH, json=payload())
    assert response.status_code == 201, response.text
    record = response.json(); assert_values(record, payload())
    url = f"{PATH}/{record['id']}"
    assert_values(client.get(url).json(), payload())
    records = client.get(PATH).json()
    assert isinstance(records, list)
    assert any(row['id'] == record['id'] for row in records)
    changed = client.put(url, json=payload(CHANGED))
    assert changed.status_code == 200, changed.text
    assert_values(changed.json(), payload(CHANGED))
    assert_values(client.get(url).json(), payload(CHANGED))
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    assert client.put(url, json=payload()).status_code == 404
    assert client.delete(url).status_code == 404

@pytest.mark.parametrize('field', FIELDS, ids=lambda f: f['name'])
def test_invalid_create_and_update(client, field):
    invalid = payload(); invalid[field['name']] = INVALID[field['type']]
    assert client.post(PATH, json=invalid).status_code == 422
    created = client.post(PATH, json=payload()); assert created.status_code == 201
    url = f"{PATH}/{created.json()['id']}"
    try:
        assert client.put(url, json=invalid).status_code == 422
        assert_values(client.get(url).json(), payload())
    finally:
        client.delete(url)

@pytest.mark.parametrize('field', [f for f in FIELDS if f['required']], ids=lambda f: f['name'])
def test_required_values(client, field):
    data = payload(); data[field['name']] = None
    assert client.post(PATH, json=data).status_code == 422
    created = client.post(PATH, json=payload()); assert created.status_code == 201
    url = f"{PATH}/{created.json()['id']}"
    try:
        assert client.put(url, json=data).status_code == 422
    finally:
        client.delete(url)
    del data[field['name']]
    assert client.post(PATH, json=data).status_code == 422

def test_optional_fields_and_unknown_input(client):
    data = payload()
    for field in FIELDS:
        if not field['required']:
            data[field['name']] = None
    response = client.post(PATH, json=data)
    assert response.status_code == 201, response.text
    assert_values(response.json(), data)
    client.delete(f"{PATH}/{response.json()['id']}")
    assert client.post(PATH, json={**payload(), 'unexpected_field': 'no'}).status_code == 422

@pytest.mark.parametrize('field', [f for f in FIELDS if f['type'] in ('text', 'decimal', 'datetime')], ids=lambda f: f['name'])
def test_value_constraints(client, field):
    invalid_values = {'text': ['   ', 'x' * 256], 'decimal': ['1.12345', '123456789012345.1234'], 'datetime': ['2026-01-20T12:30:00']}
    for value in invalid_values[field['type']]:
        data = payload(); data[field['name']] = value
        assert client.post(PATH, json=data).status_code == 422

def test_optional_fields_can_be_omitted(client):
    data = {f['name']: VALUES[f['type']] for f in FIELDS if f['required']}
    response = client.post(PATH, json=data)
    assert response.status_code == 201, response.text
    expected = {f['name']: data.get(f['name']) for f in FIELDS}
    assert_values(response.json(), expected)
    client.delete(f"{PATH}/{response.json()['id']}")
