# Step 1: Project skeleton

## What was built

**Backend** (`backend/`, CommonJS, Express 5)
- `server.js`: tests the DB connection first, then listens; SIGINT/SIGTERM close the server and the pool.
- `src/app.js`: helmet, CORS (origins from `ALLOWED_ORIGINS`), compression, JSON body, morgan → winston.
- `src/config/database.js`: singleton `mysql2/promise` pool + helpers:
  - `query(sql, params)`: prepared statement (`execute`), returns rows
  - `withTransaction(async (conn) => ...)`: commit / rollback / release handled for you
- `src/utils/response.js`: `sendSuccess`, `sendError`, `sendPaginated`, so every response has the same shape.
- `src/utils/AppError.js`: `throw new AppError('Not found', 404)` → message reaches the client.
  Any other error becomes a generic 500 (details only in logs).
- `src/middlewares/errorHandler.js`: also maps MySQL `ER_DUP_ENTRY` → 409, FK errors → 400, bad JSON → 400.
- `database/migrate.js`: runs `database/migrations/*.sql` in name order, records them in `schema_migrations`.
- `GET /api/v1/health` → `{ status, database: "up" | "down", env, timestamp }`

**Frontend** (`frontend/`, React 19 + Vite 8)
- Vite proxies `/api` → `http://localhost:5000`, so no CORS issues in dev.
- `src/services/api.js`: axios instance; errors are unwrapped to `err.message` from the backend.
- `HomePage` calls `/health` and shows API + DB status.

## Request flow (pattern for every feature)

```
route → (validation) → controller → service → model → db.query()
                             ↓ throws AppError
                        errorHandler → { success: false, message }
```

## Verify

```bash
cd backend && npm run dev
curl http://localhost:5000/api/v1/health     # database: "up" once MySQL user exists
cd frontend && npm run dev                   # open http://localhost:5173
```
