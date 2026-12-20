# greataction.org
Personal website for greataction.org — a static site served by a small Flask app (`app.py`), which also provides an API for managing blog posts.

- `index.html` — main page
- `weather/` — Super Weather Smasher, an installable progressive web app (own manifest, service worker and icons)
- `news/` — News Desk, an installable progressive web app (own manifest, service worker and icons)

`weather.html`, `news.html` and the root `sw.js` exist only to move visitors and older installs to the new locations.

## Running

```sh
pip install -r requirements.txt
export BLOG_API_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
python app.py                                   # development, http://localhost:8000
gunicorn -w 1 -b 0.0.0.0:8000 app:app           # production
```

Use one worker: posts are written to files, and writes are serialized within a single process.

## Blog API

The blog is still just `blog/index.json` plus one markdown file per post; the API edits those files.
Every request needs `Authorization: Bearer $BLOG_API_TOKEN`. If the variable is unset, the API answers 503.
A post's id is its markdown file name without `.md` (`2.md` is id `2`).

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/api/blog/posts` | | list of posts, newest first |
| GET | `/api/blog/posts/<id>` | | post with its `content` |
| POST | `/api/blog/posts` | `title` (required), `description`, `date`, `content` | 201, new post added at the top |
| PUT / PATCH | `/api/blog/posts/<id>` | any of `title`, `description`, `date`, `content` | updated post |
| DELETE | `/api/blog/posts/<id>` | | 204, entry and markdown file removed |

`description` defaults to the title and `date` to today (for example "December 20, 2026").

```sh
curl -X POST http://localhost:8000/api/blog/posts \
  -H "Authorization: Bearer $BLOG_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"title": "New post", "content": "Hello **world**"}'
```

Tests: `pip install pytest && pytest tests`

This is a (slow) work in progress...
