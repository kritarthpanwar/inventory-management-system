# Dorm Move Inventory

A small full-stack app for students to track personal items while moving dorms.
Add boxes, books, and gadgets, mark them as **packed / unpacked / in-transit**,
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

`status` must be one of: `packed`, `unpacked`, `in-transit`.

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
