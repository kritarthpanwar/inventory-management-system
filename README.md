# Dorm Inventory Manager

A full-stack React + FastAPI app that gives a dorm floor **one shared, live inventory**,
so things stop getting lost and nobody buys a second mini fridge.

Live app: <https://inventory-management-system-eta-three.vercel.app>

- **Frontend:** React (Vite) + Tailwind CSS, deployed on Vercel
- **Backend:** FastAPI + SQLAlchemy, Google Sign-In, session JWTs
- **Database:** PostgreSQL (Supabase or Neon) in production, SQLite for local development

## What it does

- **Shared floor lists.** One resident starts a floor and shares an 8-character invite code.
  Everyone who joins sees and edits the same list, with who added and last edited each item.
- **Live sync.** Open tabs check for changes every 4 seconds (and as soon as a tab is
  focused). Each check is a conditional `GET` with `If-None-Match`, so when nothing changed
  the server answers with an empty `304` and the UI does no work.
- **No lost writes.** Every item has a `version`. Saves and deletes are a single conditional
  `UPDATE/DELETE ... WHERE version = :seen`, so if two residents edit the same item at once,
  exactly one save wins and the other gets `409 Conflict` with the winning copy loaded back
  into their form. The UI also warns you if someone changes an item while you have it open.
- **Duplicate-purchase check.** Adding an item whose name is already on the list
  (case-insensitive) is flagged with who added it. You can still add it on purpose.
- **Printing.** The Print button prints just the table (or saves it as a PDF), using
  whatever filters are active, with the list name, item count and time on top.
- **Personal lists.** Not on a floor? You get a private list. Leaving a floor never
  deletes anything: floor items stay with the floor and your personal list comes back.
- **Indexed schema.** Indexes on name, category, status, and `(floor_id, category)` keep
  filtered lookups fast as the list grows.

```
Inventory Management System/
├── backend/
│   ├── main.py            # app, CORS (exposes ETag), startup migrations
│   ├── database.py        # engine/session from DATABASE_URL
│   ├── models.py          # Floor, User, Item (with version)
│   ├── migrations.py      # additive, idempotent column upgrades
│   ├── schemas.py
│   ├── routers/
│   │   ├── auth.py        # Google Sign-In -> session JWT
│   │   ├── floors.py      # create / join / leave a floor
│   │   └── items.py       # CRUD, ETag polling, optimistic concurrency
│   ├── tests/             # pytest suite (floors, sync, conflicts, migrations)
│   ├── requirements.txt
│   └── requirements-dev.txt
└── frontend/
    └── src/
        ├── App.jsx        # polling loop, conflict + duplicate handling
        ├── api.js
        ├── auth.js
        └── components/
            ├── FloorPanel.jsx
            ├── ItemForm.jsx
            ├── ItemTable.jsx
            ├── LoginModal.jsx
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

The API runs at `http://localhost:8000`, with interactive docs at
`http://localhost:8000/docs`. Tables are created on first run. On an existing
database, startup adds any missing columns in place (see `migrations.py`), so
upgrading keeps all existing items.

### Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest tests
```

The suite covers shared lists, privacy between users, `304` polling, concurrent edits
(one wins, one gets `409`), stale deletes, duplicate detection, leaving a floor, and
upgrading a database created by the previous version of the app.

### Environment variables (`backend/.env`)

| Variable              | Default                                       | Notes                                                    |
| --------------------- | --------------------------------------------- | -------------------------------------------------------- |
| `DATABASE_URL`        | `sqlite:///./inventory.db`                    | Any SQLAlchemy URL. Use Postgres in production (below).  |
| `CORS_ORIGINS`        | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated. Use `*` to allow everything.            |
| `GOOGLE_CLIENT_ID`    |                                               | Web OAuth client ID, same as the frontend's.             |
| `JWT_SECRET`          |                                               | Long random string for signing session tokens.           |
| `JWT_ALGORITHM`       | `HS256`                                       |                                                          |
| `JWT_EXPIRES_MINUTES` | `10080`                                       | 7 days.                                                  |

### REST endpoints

All routes except `/health`, `/` and `/auth/google` need `Authorization: Bearer <session JWT>`.

| Method | Path            | Description                                                                 |
| ------ | --------------- | --------------------------------------------------------------------------- |
| GET    | `/items`        | List your floor's (or personal) items. `?category=`, `?status=`. Returns `ETag`; send `If-None-Match` to get `304` when unchanged. |
| POST   | `/items`        | Create an item. `409` (`code: "duplicate"`) if the name is already listed, unless `allow_duplicate: true`. |
| PUT    | `/items/{id}`   | Update any subset of fields. Send `version`; a stale one returns `409` (`code: "conflict"`) with the latest item. |
| DELETE | `/items/{id}`   | Delete. `?version=` works like `PUT`.                                       |
| GET    | `/floors/me`    | Your floor with members and invite code, or `null`.                         |
| POST   | `/floors`       | Start a floor `{ "name": ... }`. You join it automatically.                 |
| POST   | `/floors/join`  | Join with `{ "invite_code": ... }` (case-insensitive).                      |
| POST   | `/floors/leave` | Go back to your personal list.                                              |
| POST   | `/auth/google`  | Exchange a Google token for a session JWT.                                  |
| GET    | `/health`       | Health check.                                                               |

`status` must be one of: `packed`, `unpacked`.

## 2. Frontend

In a second terminal, from the project root:

```bash
cd frontend
npm install
cp .env.example .env   # Windows: copy .env.example .env
npm run dev
```

The app runs at `http://localhost:5173`. During development the Vite dev server
proxies `/api/*` to the FastAPI server, so the React code only uses **relative URLs**
(`/api/items`), and the same code works when deployed.

### Frontend environment variables (`frontend/.env`)

| Variable                | Default                 | Notes                                                                 |
| ----------------------- | ----------------------- | --------------------------------------------------------------------- |
| `VITE_API_BASE_URL`     | `/api`                  | What the app prepends to every request.                               |
| `VITE_API_PROXY_TARGET` | `http://localhost:8000` | Where the Vite dev proxy forwards `/api/*` during local development. |
| `VITE_GOOGLE_CLIENT_ID` |                         | Google Sign-In web client ID.                                         |

### Google sign-in setup

Sign-in sends the tab to Google and back (no pop-up), so Google has to know where to
send it back to. On your OAuth client in Google Cloud Console, add each address the
app runs at under **Authorized redirect URIs**, exactly as written with the trailing
slash. For example, `http://localhost:5173/` and `https://your-app.vercel.app/`.

### Pointing at a deployed backend

Set the frontend env var before building so requests go straight to the deployed API:

```bash
# frontend/.env.production
VITE_API_BASE_URL=https://your-service.onrender.com
```

`npm run build` produces `dist/`, which Vercel (or any static host) serves. Make sure
`CORS_ORIGINS` on the backend includes the frontend's deployed URL.

## Production database

Hosts like Render have an **ephemeral filesystem**, so the SQLite default is wiped on
every redeploy. Point `DATABASE_URL` at a managed Postgres instead. The app only needs
a connection string, so any Postgres host works.

### Supabase

1. Create a project at <https://supabase.com>.
2. **Connect** → copy the **Session pooler** connection string (port `5432`). The
   transaction pooler (port `6543`) needs extra prepared-statement settings with psycopg,
   so the session pooler is the simpler choice.
3. Change the scheme to `postgresql+psycopg://` so SQLAlchemy uses psycopg 3:

   ```
   postgresql+psycopg://postgres.PROJECT_REF:PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres
   ```

4. Set it as `DATABASE_URL` on the backend service and redeploy. The tables are created on
   first boot.

### Neon

Same idea: copy the connection string from the Neon dashboard and prefix the scheme:

```
postgresql+psycopg://USER:PASSWORD@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
```

> Render's free web service spins down after ~15 minutes idle, so the first request after
> that takes 30–60 seconds. The data is safe in Postgres throughout.

### Upgrading an existing deployment

Deploying this version on top of the old personal-list version is safe: on startup it
creates the `floors` table and adds `floor_id`, `version` and `updated_by_id` columns
without touching existing rows. Everyone's existing items stay on their personal list.
Deploy the backend before (or together with) the frontend.

## Useful scripts

From `backend/`:

```bash
uvicorn main:app --reload          # dev server
python -m pytest tests             # test suite
```

From `frontend/`:

```bash
npm run dev      # Vite dev server with hot reload
npm run build    # production build into dist/
npm run preview  # serve the production build locally
```
