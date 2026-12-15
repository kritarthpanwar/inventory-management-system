from __future__ import annotations

from sqlalchemy import create_engine, inspect, text

import migrations

ITEM = {"name": "Mini fridge", "category": "Appliances", "quantity": 1, "location": "Room 412"}


def _floor_pair(client, make_user):
    alice, bob = make_user("Alice"), make_user("Bob")
    floor = client.post("/floors", json={"name": "4th floor"}, headers=alice).json()
    joined = client.post("/floors/join", json={"invite_code": floor["invite_code"].lower()}, headers=bob)
    assert joined.status_code == 200
    assert [m["name"] for m in joined.json()["members"]] == ["Alice", "Bob"]
    return alice, bob


def test_floor_members_share_one_list(client, make_user):
    alice, bob = _floor_pair(client, make_user)
    created = client.post("/items", json=ITEM, headers=alice)
    assert created.status_code == 201
    assert created.json()["added_by"] == "Alice"

    bobs_view = client.get("/items", headers=bob).json()
    assert [i["name"] for i in bobs_view] == ["Mini fridge"]


def test_personal_lists_stay_private(client, make_user):
    alice, _ = _floor_pair(client, make_user)
    carol = make_user("Carol")
    client.post("/items", json=ITEM, headers=alice)
    assert client.get("/items", headers=carol).json() == []
    item_id = client.get("/items", headers=alice).json()[0]["id"]
    assert client.put(f"/items/{item_id}", json={"quantity": 9}, headers=carol).status_code == 404
    assert client.delete(f"/items/{item_id}", headers=carol).status_code == 404


def test_etag_polling_returns_304_until_something_changes(client, make_user):
    alice, bob = _floor_pair(client, make_user)
    client.post("/items", json=ITEM, headers=alice)

    first = client.get("/items", headers=bob)
    etag = first.headers["etag"]
    unchanged = client.get("/items", headers={**bob, "If-None-Match": etag})
    assert unchanged.status_code == 304

    item = first.json()[0]
    client.put(f"/items/{item['id']}", json={"status": "packed", "version": item["version"]}, headers=alice)
    changed = client.get("/items", headers={**bob, "If-None-Match": etag})
    assert changed.status_code == 200
    assert changed.json()[0]["status"] == "packed"
    assert changed.json()[0]["updated_by"] == "Alice"


def test_concurrent_edits_one_wins_other_gets_409(client, make_user):
    alice, bob = _floor_pair(client, make_user)
    item = client.post("/items", json=ITEM, headers=alice).json()
    assert item["version"] == 1

    # Both opened the edit form on version 1.
    a = client.put(f"/items/{item['id']}", json={"location": "Kitchen", "version": 1}, headers=alice)
    b = client.put(f"/items/{item['id']}", json={"location": "Lounge", "version": 1}, headers=bob)
    assert a.status_code == 200 and a.json()["version"] == 2
    assert b.status_code == 409
    detail = b.json()["detail"]
    assert detail["code"] == "conflict"
    assert detail["item"]["location"] == "Kitchen"  # Bob gets the winning copy
    assert "Alice" in detail["message"]

    # Bob retries on the fresh version and succeeds.
    retry = client.put(f"/items/{item['id']}", json={"location": "Lounge", "version": 2}, headers=bob)
    assert retry.status_code == 200 and retry.json()["version"] == 3


def test_delete_of_stale_version_is_rejected(client, make_user):
    alice, bob = _floor_pair(client, make_user)
    item = client.post("/items", json=ITEM, headers=alice).json()
    client.put(f"/items/{item['id']}", json={"quantity": 2, "version": 1}, headers=alice)

    stale = client.delete(f"/items/{item['id']}", params={"version": 1}, headers=bob)
    assert stale.status_code == 409
    fresh = client.delete(f"/items/{item['id']}", params={"version": 2}, headers=bob)
    assert fresh.status_code == 204
    assert client.get("/items", headers=alice).json() == []


def test_duplicate_purchase_is_flagged(client, make_user):
    alice, bob = _floor_pair(client, make_user)
    client.post("/items", json=ITEM, headers=alice)

    dup = client.post("/items", json={**ITEM, "name": "  mini FRIDGE "}, headers=bob)
    assert dup.status_code == 409
    assert dup.json()["detail"]["code"] == "duplicate"
    assert "Alice" in dup.json()["detail"]["message"]

    anyway = client.post("/items", json={**ITEM, "allow_duplicate": True}, headers=bob)
    assert anyway.status_code == 201
    assert len(client.get("/items", headers=alice).json()) == 2


def test_leaving_keeps_floor_items_and_restores_personal_list(client, make_user):
    alice = make_user("Alice")
    client.post("/items", json={**ITEM, "name": "Personal lamp"}, headers=alice)
    floor = client.post("/floors", json={"name": "4th floor"}, headers=alice).json()
    client.post("/items", json=ITEM, headers=alice)
    assert [i["name"] for i in client.get("/items", headers=alice).json()] == ["Mini fridge"]

    assert client.post("/floors/leave", headers=alice).status_code == 204
    assert client.get("/floors/me", headers=alice).json() is None
    assert [i["name"] for i in client.get("/items", headers=alice).json()] == ["Personal lamp"]

    bob = make_user("Bob")
    client.post("/floors/join", json={"invite_code": floor["invite_code"]}, headers=bob)
    assert [i["name"] for i in client.get("/items", headers=bob).json()] == ["Mini fridge"]


def test_bad_invite_code(client, make_user):
    alice = make_user("Alice")
    assert client.post("/floors/join", json={"invite_code": "NOPE1234"}, headers=alice).status_code == 404


def test_migration_upgrades_a_pre_floor_database(tmp_path):
    """A database created by the old app gains the new columns, data intact."""

    legacy = create_engine(f"sqlite:///{tmp_path}/legacy.db")
    with legacy.begin() as conn:
        conn.execute(text(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE, "
            "name VARCHAR(120) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        ))
        conn.execute(text(
            "CREATE TABLE items (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), "
            "name VARCHAR(120) NOT NULL, category VARCHAR(60) NOT NULL, quantity INTEGER NOT NULL, "
            "location VARCHAR(120) NOT NULL, status VARCHAR(20) NOT NULL, notes TEXT NOT NULL, "
            "created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "
            "updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        ))
        conn.execute(text("INSERT INTO users (id, email, name) VALUES (1, 'a@example.test', 'Alice')"))
        conn.execute(text(
            "INSERT INTO items (user_id, name, category, quantity, location, status, notes) "
            "VALUES (1, 'Kettle', 'Kitchen', 1, '', 'unpacked', '')"
        ))
        conn.execute(text("CREATE TABLE floors (id INTEGER PRIMARY KEY, name VARCHAR(80) NOT NULL, "
                          "invite_code VARCHAR(16) NOT NULL UNIQUE, created_at DATETIME NOT NULL "
                          "DEFAULT CURRENT_TIMESTAMP)"))

    added = migrations.upgrade(legacy)
    assert set(added) == {"users.floor_id", "items.floor_id", "items.version", "items.updated_by_id"}
    assert migrations.upgrade(legacy) == []  # idempotent

    cols = {c["name"] for c in inspect(legacy).get_columns("items")}
    assert {"floor_id", "version", "updated_by_id"} <= cols
    with legacy.connect() as conn:
        row = conn.execute(text("SELECT name, version, floor_id FROM items")).one()
    assert tuple(row) == ("Kettle", 1, None)
