"""Flask app for greataction.org.

Serves the existing static site unchanged and adds a small JSON API for
managing blog posts. The blog itself stays file-based: posts are listed in
blog/index.json and each post's body lives in its own markdown file, which is
exactly what blog/script.js already reads.

API (GET is public; POST, PUT, PATCH and DELETE need
"Authorization: Bearer <token>"):

    GET    /api/blog/posts          list posts (index order, newest first)
    GET    /api/blog/posts/<id>     one post, with its markdown content
    POST   /api/blog/posts          create a post
    PUT    /api/blog/posts/<id>     update a post (any subset of fields)
    PATCH  /api/blog/posts/<id>     same as PUT
    DELETE /api/blog/posts/<id>     delete a post and its markdown file

<id> is the markdown file's name without ".md" (post "2.md" has id "2").
The token is read from the BLOG_API_TOKEN environment variable.
"""

import hmac
import json
import os
import re
import tempfile
import threading
from datetime import date
from functools import wraps
from pathlib import Path

from flask import Flask, abort, jsonify, redirect, request, send_from_directory

SITE_ROOT = Path(__file__).resolve().parent
BLOG_DIR = Path(os.environ.get("BLOG_DIR", SITE_ROOT / "blog")).resolve()
INDEX_FILE = "index.json"

POST_ID_RE = re.compile(r"^[0-9]+$")
POST_FIELDS = ("title", "description", "date")

# Files that exist in the repo but must never be served to visitors.
BLOCKED_SUFFIXES = {".php", ".py", ".pyc", ".env", ".ini", ".cfg", ".toml", ".txt"}
BLOCKED_NAMES = {"LICENSE", "README.md", "requirements.txt"}

app = Flask(__name__, static_folder=None)
app.json.sort_keys = False

_write_lock = threading.Lock()


# --------------------------------------------------------------------------
# Auth
# --------------------------------------------------------------------------

def require_token(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        expected = os.environ.get("BLOG_API_TOKEN", "")
        if not expected:
            # Fail closed: without a configured token nothing gets in.
            return error(503, "API token is not configured on the server.")
        header = request.headers.get("Authorization", "")
        scheme, _, supplied = header.partition(" ")
        if scheme.lower() != "bearer" or not hmac.compare_digest(
            supplied.strip().encode(), expected.encode()
        ):
            resp = error(401, "Missing or invalid bearer token.")
            resp.headers["WWW-Authenticate"] = 'Bearer realm="blog-api"'
            return resp
        return view(*args, **kwargs)

    return wrapper


@app.after_request
def allow_public_reads(resp):
    # Reads are public, so any origin (e.g. a dev server on another port) may
    # fetch them. Writes get no CORS headers: browsers on other origins can't
    # call them, though bearer-token clients like curl still can.
    if request.method in ("GET", "HEAD"):
        resp.headers["Access-Control-Allow-Origin"] = "*"
    return resp


def error(status, message):
    resp = jsonify({"error": message})
    resp.status_code = status
    return resp


# --------------------------------------------------------------------------
# Storage helpers (blog/index.json + blog/<id>.md)
# --------------------------------------------------------------------------

def _atomic_write(path: Path, text: str):
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=path.suffix)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            fh.write(text)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def load_index():
    path = BLOG_DIR / INDEX_FILE
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def save_index(index):
    # Match the existing file's 4-space formatting.
    _atomic_write(BLOG_DIR / INDEX_FILE, json.dumps(index, indent=4, ensure_ascii=False))


def post_id(entry):
    return entry["url"][:-3] if entry.get("url", "").endswith(".md") else entry.get("url")


def find_post(index, pid):
    for i, entry in enumerate(index):
        if entry.get("url") == f"{pid}.md":
            return i, entry
    return None, None


def read_content(pid):
    path = BLOG_DIR / f"{pid}.md"
    return path.read_text(encoding="utf-8") if path.exists() else ""


def next_post_id(index):
    used = set()
    for entry in index:
        pid = post_id(entry)
        if pid and POST_ID_RE.match(pid):
            used.add(int(pid))
    for md in BLOG_DIR.glob("*.md"):
        if POST_ID_RE.match(md.stem):
            used.add(int(md.stem))
    return str(max(used, default=0) + 1)


def today_str():
    d = date.today()
    return f"{d.strftime('%B')} {d.day}, {d.year}"  # e.g. "December 20, 2026"


def serialize(entry, include_content=False):
    data = {"id": post_id(entry), **entry}
    if include_content:
        data["content"] = read_content(data["id"])
    return data


def validate_id(pid):
    if not POST_ID_RE.match(pid):
        abort(error(400, "Post id must be numeric."))


def get_json_body():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        abort(error(400, "Request body must be a JSON object."))
    for key in (*POST_FIELDS, "content"):
        if key in body and not isinstance(body[key], str):
            abort(error(400, f"'{key}' must be a string."))
    return body


# --------------------------------------------------------------------------
# Blog API
# --------------------------------------------------------------------------

@app.get("/api/blog/posts")
def list_posts():
    return jsonify([serialize(e) for e in load_index()])


@app.get("/api/blog/posts/<pid>")
def get_post(pid):
    validate_id(pid)
    _, entry = find_post(load_index(), pid)
    if entry is None:
        return error(404, "Post not found.")
    return jsonify(serialize(entry, include_content=True))


@app.post("/api/blog/posts")
@require_token
def create_post():
    body = get_json_body()
    title = body.get("title", "").strip()
    if not title:
        return error(400, "'title' is required.")

    with _write_lock:
        index = load_index()
        pid = next_post_id(index)
        entry = {
            "title": title,
            "description": body.get("description", title),
            "date": body.get("date") or today_str(),
            "url": f"{pid}.md",
        }
        _atomic_write(BLOG_DIR / entry["url"], body.get("content", ""))
        index.insert(0, entry)  # newest first, like the existing index
        save_index(index)

    resp = jsonify(serialize(entry, include_content=True))
    resp.status_code = 201
    resp.headers["Location"] = f"/api/blog/posts/{pid}"
    return resp


@app.route("/api/blog/posts/<pid>", methods=["PUT", "PATCH"])
@require_token
def update_post(pid):
    validate_id(pid)
    body = get_json_body()
    if "title" in body and not body["title"].strip():
        return error(400, "'title' cannot be empty.")

    with _write_lock:
        index = load_index()
        i, entry = find_post(index, pid)
        if entry is None:
            return error(404, "Post not found.")
        for key in POST_FIELDS:
            if key in body:
                entry[key] = body[key].strip() if key == "title" else body[key]
        if "content" in body:
            _atomic_write(BLOG_DIR / f"{pid}.md", body["content"])
        index[i] = entry
        save_index(index)

    return jsonify(serialize(entry, include_content=True))


@app.delete("/api/blog/posts/<pid>")
@require_token
def delete_post(pid):
    validate_id(pid)
    with _write_lock:
        index = load_index()
        i, entry = find_post(index, pid)
        if entry is None:
            return error(404, "Post not found.")
        del index[i]
        save_index(index)
        (BLOG_DIR / f"{pid}.md").unlink(missing_ok=True)
    return "", 204


@app.route("/api/<path:_rest>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def api_not_found(_rest):
    return error(404, "Not found.")


# --------------------------------------------------------------------------
# Static site (served as-is)
# --------------------------------------------------------------------------

def _is_servable(rel_path: str) -> bool:
    parts = Path(rel_path).parts
    if any(p.startswith(".") for p in parts):  # .env, .git, .vscode, ...
        return False
    name = parts[-1] if parts else ""
    if name in BLOCKED_NAMES or Path(name).suffix.lower() in BLOCKED_SUFFIXES:
        return False
    if parts and parts[0] == "__pycache__":
        return False
    return True


@app.get("/", defaults={"path": ""})
@app.get("/<path:path>")
def static_site(path):
    if path and not _is_servable(path):
        abort(404)
    target = SITE_ROOT / path
    if target.is_dir():
        if path and not path.endswith("/"):
            # Keep relative links inside the directory working (blog/ -> style.css).
            return redirect(f"/{path}/", code=301)
        path = f"{path}index.html"
    return send_from_directory(SITE_ROOT, path)


if __name__ == "__main__":
    # blog/script.js fetches from http://localhost:8000/blog/ during development.
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 8000)),
            debug=os.environ.get("FLASK_DEBUG") == "1")
