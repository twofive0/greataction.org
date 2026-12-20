import json
import shutil
from pathlib import Path

import pytest

import app as site

TOKEN = "test-token-123"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
REPO_BLOG = Path(__file__).resolve().parent.parent / "blog"


@pytest.fixture
def client(tmp_path, monkeypatch):
    blog = tmp_path / "blog"
    shutil.copytree(REPO_BLOG, blog)
    monkeypatch.setattr(site, "BLOG_DIR", blog)
    monkeypatch.setenv("BLOG_API_TOKEN", TOKEN)
    site.app.config["TESTING"] = True
    with site.app.test_client() as c:
        c.blog = blog
        yield c


def test_reads_are_public(client):
    assert client.get("/api/blog/posts").status_code == 200
    assert client.get("/api/blog/posts/1").status_code == 200


def test_writes_require_token(client):
    for headers in ({}, {"Authorization": "Bearer nope"}, {"Authorization": TOKEN}):
        assert client.post("/api/blog/posts", json={"title": "x"}, headers=headers).status_code == 401
        assert client.put("/api/blog/posts/1", json={"title": "x"}, headers=headers).status_code == 401
        assert client.patch("/api/blog/posts/1", json={"title": "x"}, headers=headers).status_code == 401
        assert client.delete("/api/blog/posts/1", headers=headers).status_code == 401
    assert (client.blog / "1.md").exists()


def test_no_token_configured_fails_closed(client, monkeypatch):
    monkeypatch.delenv("BLOG_API_TOKEN")
    assert client.post("/api/blog/posts", json={"title": "x"}, headers={"Authorization": "Bearer "}).status_code == 503
    assert client.get("/api/blog/posts").status_code == 200


def test_list_and_get(client):
    r = client.get("/api/blog/posts", headers=AUTH)
    assert r.status_code == 200
    assert [p["id"] for p in r.json] == ["2", "1"]
    r = client.get("/api/blog/posts/1", headers=AUTH)
    assert r.json["title"] == "Me and a Notepad"
    assert "attempt" in r.json["content"]
    assert client.get("/api/blog/posts/99", headers=AUTH).status_code == 404
    assert client.get("/api/blog/posts/..%2Fapp", headers=AUTH).status_code in (400, 404)


def test_create_update_delete(client):
    r = client.post("/api/blog/posts", headers=AUTH,
                    json={"title": "New", "description": "d", "content": "# Hi"})
    assert r.status_code == 201
    assert r.json["id"] == "3" and r.json["url"] == "3.md"
    assert (client.blog / "3.md").read_text() == "# Hi"
    index = json.loads((client.blog / "index.json").read_text())
    assert index[0]["url"] == "3.md" and set(index[0]) == {"title", "description", "date", "url"}

    r = client.patch("/api/blog/posts/3", headers=AUTH, json={"content": "changed", "title": "Renamed"})
    assert r.status_code == 200 and r.json["title"] == "Renamed"
    assert (client.blog / "3.md").read_text() == "changed"

    assert client.delete("/api/blog/posts/3", headers=AUTH).status_code == 204
    assert not (client.blog / "3.md").exists()
    assert client.get("/api/blog/posts/3", headers=AUTH).status_code == 404


def test_validation(client):
    assert client.post("/api/blog/posts", headers=AUTH, json={}).status_code == 400
    assert client.post("/api/blog/posts", headers=AUTH, data="x").status_code == 400
    assert client.put("/api/blog/posts/1", headers=AUTH, json={"title": 5}).status_code == 400


def test_static_site_and_secrets(client):
    assert client.get("/").status_code == 200
    assert client.get("/blog/").status_code == 200
    assert client.get("/blog").status_code == 301
    assert client.get("/blog/index.json").status_code == 200
    for path in ("/.env", "/api.php", "/app.py", "/.git/config", "/requirements.txt"):
        assert client.get(path).status_code == 404, path


def test_cors_on_reads_only(client):
    r = client.get("/api/blog/posts", headers={"Origin": "http://localhost:8080"})
    assert r.headers["Access-Control-Allow-Origin"] == "*"
    r = client.post("/api/blog/posts", json={"title": "x"}, headers=AUTH)
    assert "Access-Control-Allow-Origin" not in r.headers
