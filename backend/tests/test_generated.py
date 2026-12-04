import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app

BASE = "/api/client"
MISSING_ID = 2000000000


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


def make_payload(**overrides):
    data = {
        "name": f"Test Client {uuid.uuid4().hex[:8]}",
        "birthdate": "1990-05-17",
        "nationality": "French",
        "age": 34,
    }
    data.update(overrides)
    return data


def test_crud_roundtrip(client):
    created_id = None
    try:
        payload = make_payload()
        response = client.post(BASE, json=payload)
        assert response.status_code == 201, response.text
        body = response.json()
        created_id = body["id"]
        assert isinstance(created_id, int)
        for key, value in payload.items():
            assert body[key] == value

        response = client.get(f"{BASE}/{created_id}")
        assert response.status_code == 200
        assert response.json() == body

        response = client.get(BASE)
        assert response.status_code == 200
        assert any(item["id"] == created_id for item in response.json())

        update = make_payload(name="Updated Name", birthdate="1985-12-01", nationality="Belgian", age=39)
        response = client.put(f"{BASE}/{created_id}", json=update)
        assert response.status_code == 200, response.text
        updated = response.json()
        assert updated["id"] == created_id
        for key, value in update.items():
            assert updated[key] == value

        response = client.get(f"{BASE}/{created_id}")
        assert response.json() == updated

        response = client.delete(f"{BASE}/{created_id}")
        assert response.status_code == 204
        assert response.content == b""

        response = client.get(f"{BASE}/{created_id}")
        assert response.status_code == 404
        created_id = None
    finally:
        if created_id is not None:
            client.delete(f"{BASE}/{created_id}")


def test_text_is_stripped(client):
    created_id = None
    try:
        response = client.post(BASE, json=make_payload(name="  Alice  ", nationality=" Swiss "))
        assert response.status_code == 201, response.text
        body = response.json()
        created_id = body["id"]
        assert body["name"] == "Alice"
        assert body["nationality"] == "Swiss"
    finally:
        if created_id is not None:
            client.delete(f"{BASE}/{created_id}")


@pytest.mark.parametrize("field", ["name", "birthdate", "nationality", "age"])
def test_missing_required_field_rejected(client, field):
    payload = make_payload()
    payload.pop(field)
    response = client.post(BASE, json=payload)
    assert response.status_code == 422


@pytest.mark.parametrize("field", ["name", "birthdate", "nationality", "age"])
def test_null_required_field_rejected(client, field):
    response = client.post(BASE, json=make_payload(**{field: None}))
    assert response.status_code == 422


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": "   "},
        {"name": "x" * 256},
        {"nationality": ""},
        {"birthdate": "not-a-date"},
        {"age": "abc"},
        {"age": True},
        {"age": 3000000000},
        {"unexpected": "value"},
    ],
)
def test_invalid_values_rejected(client, overrides):
    response = client.post(BASE, json=make_payload(**overrides))
    assert response.status_code == 422


def test_put_requires_full_payload(client):
    response = client.put(f"{BASE}/{MISSING_ID}", json={"name": "Partial"})
    assert response.status_code == 422


def test_missing_record_returns_404(client):
    assert client.get(f"{BASE}/{MISSING_ID}").status_code == 404
    assert client.put(f"{BASE}/{MISSING_ID}", json=make_payload()).status_code == 404
    assert client.delete(f"{BASE}/{MISSING_ID}").status_code == 404
