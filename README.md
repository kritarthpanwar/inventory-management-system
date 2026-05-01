# Dorm Inventory Manager

A small full-stack app for students to track personal items while moving dorms.
Add boxes, books, and gadgets, mark them as **packed / unpacked**,
and filter by category or status as the move progresses.

- **Backend:** FastAPI + SQLAlchemy + SQLite
- **Frontend:** React (Vite) + Tailwind CSS
- **API contract:** REST, JSON, CORS-enabled

```
Inventory Management System/
├── backend/
│   ├── main.py
│   ├── database.py
│   ├── models.py
│   ├── schemas.py
│   ├── routers/
│   │   └── items.py
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── index.html
    ├── package.json
    ├── tailwind.config.js
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── api.js
        ├── main.jsx
        ├── index.css
        └── components/
            ├── ItemForm.jsx
            ├── ItemTable.jsx
            └── StatusBadge.jsx
```

## Prerequisites

- Python 3.10+
- Node.js 18+ and npm

## 1. Backend

From the project root:

```bash
cd backend
python -m venv .venv
# Windows (PowerShell):
.venv\Scripts\Activate.ps1
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # Windows: copy .env.example .env
uvicorn main:app --reload
```

The API will be available at `http://localhost:8000`. Interactive docs are at
`http://localhost:8000/docs`. The SQLite database file (`inventory.db`) is
created automatically on first run.

### Environment variables (`backend/.env`)

| Variable        | Default                                                   | Notes                                              |
| --------------- | --------------------------------------------------------- | -------------------------------------------------- |
| `DATABASE_URL`  | `sqlite:///./inventory.db`                                | Any SQLAlchemy URL works (e.g. Postgres on Render).|
| `CORS_ORIGINS`  | `http://localhost:5173,http://127.0.0.1:5173`             | Comma-separated. Use `*` to allow everything.      |

### REST endpoints

| Method | Path           | Description                                                            |
| ------ | -------------- | ---------------------------------------------------------------------- |
| GET    | `/items`       | List items. Optional `?category=` and `?status=` query params.         |
| POST   | `/items`       | Create an item.                                                        |
| PUT    | `/items/{id}`  | Update any subset of fields on an item.                                |
| DELETE | `/items/{id}`  | Delete an item.                                                        |
| GET    | `/health`      | Health check.                                                          |

`status` must be one of: `packed`, `unpacked`.

Example:

```bash
curl -X POST http://localhost:8000/items \
  -H "Content-Type: application/json" \
  -d '{"name":"Desk lamp","category":"Electronics","quantity":1,"location":"Box 3","status":"packed","notes":"Bulb is loose"}'
```

## 2. Frontend

In a second terminal, from the project root:

```bash
cd frontend
npm install
cp .env.example .env   # Windows: copy .env.example .env
npm run dev
```

The app runs at `http://localhost:5173`. During development the Vite dev server
proxies `/api/*` to the FastAPI server on `http://localhost:8000`, so the React
code only ever uses **relative URLs** (`/api/items`). That keeps the same code
working when you deploy.

### Frontend environment variables (`frontend/.env`)

| Variable                 | Default                  | Notes                                                                |
| ------------------------ | ------------------------ | -------------------------------------------------------------------- |
| `VITE_API_BASE_URL`      | `/api`                   | What the app prepends to every request.                              |
| `VITE_API_PROXY_TARGET`  | `http://localhost:8000`  | Where the Vite dev proxy forwards `/api/*` during local development. |

### Pointing at a deployed backend (e.g. Render)

When you deploy the API (Render, Fly, Railway, etc.), set the frontend env var
before building so requests go straight to the deployed origin:

```bash
# frontend/.env (or .env.production)
VITE_API_BASE_URL=https://your-service.onrender.com
```

Then `npm run build` produces a `dist/` folder you can host anywhere
(Netlify, Vercel, Render Static Site, GitHub Pages, etc.). Make sure
`CORS_ORIGINS` on the backend includes the frontend's deployed URL.

## Deploying the backend with persistent storage

Render web services have an **ephemeral filesystem** — every restart, redeploy,
or (on the free tier) cold start gives the container a fresh disk. The default
`sqlite:///./inventory.db` file gets wiped, and any items you added go with
it. The fix is to put the database somewhere that isn't the web service's
local disk.

### Option A (free): Neon Postgres + Render free web service

[Neon](https://neon.tech) gives you a free, always-on Postgres project with
0.5 GB of storage and no credit card.

1. Sign up at <https://neon.tech>, create a project (the defaults are fine),
   and copy the connection string from the project's **Connection Details**
   panel. It looks like:

   ```
   postgresql://USER:PASSWORD@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```

2. Prefix the scheme with `+psycopg` so SQLAlchemy uses the psycopg 3 driver
   we added to `requirements.txt`:

   ```
   postgresql+psycopg://USER:PASSWORD@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```

3. In the Render dashboard, open your backend service → **Environment** and
   set `DATABASE_URL` to that connection string. Make sure the other env vars
   are also set: `CORS_ORIGINS`, `GOOGLE_CLIENT_ID`, `JWT_SECRET`,
   `JWT_ALGORITHM`, `JWT_EXPIRES_MINUTES`.

4. Save and let Render redeploy. On startup the app calls
   `Base.metadata.create_all(...)` which creates the `users` and `items`
   tables in your Neon database; subsequent deploys reuse the same tables, so
   your items stick around.

> Render's free web service still spins down after ~15 minutes of inactivity,
> which means the first request after idle takes 30–60 seconds while the
> container cold-starts. The data is safe in Neon throughout — only the
> request latency is affected.

### Option B (paid): Render Disk + SQLite

If you've upgraded to Render's Starter plan (or higher), you can keep using
SQLite by attaching a Render Disk:

1. Backend service → **Disks** → **Add Disk**, mount at `/var/data`, size 1 GB.
2. Backend service → **Environment** → set
   `DATABASE_URL=sqlite:////var/data/inventory.db` (note the **four** slashes:
   three for the `sqlite://` scheme plus one for the absolute path).
3. Redeploy. The app auto-creates the file and tables on first boot, and the
   disk survives every future restart and redeploy. Render's **Shell** tab
   lets you `sqlite3 /var/data/inventory.db` directly if you want to poke at
   the data.

## Useful scripts

From `backend/`:

```bash
uvicorn main:app --reload          # dev server
python -c "import main"            # quick import smoke test
```

From `frontend/`:

```bash
npm run dev      # Vite dev server with hot reload
npm run build    # production build into dist/
npm run preview  # serve the production build locally
```
