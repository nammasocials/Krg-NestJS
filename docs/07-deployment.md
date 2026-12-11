# 07 — Deployment, operations and data migration

How to run the system outside a developer machine, keep it safe, and move the old data in. Stack decisions: [02-tech-stack.md](02-tech-stack.md). Data design: [03-database-design.md](03-database-design.md).

## 1. What runs where
| Piece | Image / process | Notes |
|---|---|---|
| MongoDB 8 | `mongo:8` as a **replica set** (one node is enough) | Transactions (invoices, stock, audit) need a replica set. The API refuses to start without them. |
| API | `api/Dockerfile` (Node 24) | Port 5000. Uploaded files in the volume mounted at `/data/uploads`. |
| Web | `web/Dockerfile` (Next.js standalone) | Port 4000. Forwards `/api/*` to the API; the address is fixed at **build** time (`API_BASE_URL`). |
| Reverse proxy | Nginx or Caddy (not included) | Terminates TLS; forward everything to the web container. Set `TRUST_PROXY` to the number of proxies in front so login rate limiting sees the real client address. |

`docker-compose.yml` wires these together for a prod-like run on one machine (`docker compose up --build`, with a `.env` copied from `.env.docker.example`). It also runs the migrations as a one-shot `migrate` service before the API starts. The compose file and the Dockerfiles were written and checked piece by piece (the pnpm deploy step, the standalone web build) but the images were **not built in this environment** (no Docker daemon was running): build them once on the target machine before relying on them.

## 2. First start
1. Copy `.env.docker.example` to `.env`; fill `MONGO_ROOT_PASSWORD` and `JWT_ACCESS_SECRET` (48+ random characters); set `PUBLIC_URL` to the address people will use.
2. `docker compose up --build -d`.
3. First admin: if `SEED_ADMIN_PASSWORD` is empty, a random password is printed once in `docker compose logs api` ("Created first admin"). Sign in, then create staff as needed.
4. Open `PUBLIC_URL`, sign in, fill **Settings → Business details** (invoices are refused with `BUSINESS_PROFILE_MISSING` until then).

For production, replace the root MongoDB user with the two users of doc 03 §7: `krg_migrator` (collections and indexes) for the `migrate` job and `krg_app` (read/write; insert and find only on `stockMovements` and `auditLogs`) for the API, and put each in its own connection string.

## 3. Releases
- CI (`.github/workflows/ci.yml`): lint, typecheck, tests and build for the API and the web app, then both images.
- To release: `git pull`, `docker compose up --build -d`. The `migrate` service runs first and is safe to repeat (every migration checks before it creates).
- Roll back by starting the previous images; migrations only add collections and indexes, so older code keeps working.

## 4. Backups
Back up **the database and the upload volume together, on the same schedule**, and restore them together: documents point at files by hash.
```
mongodump --uri "<uri>" --gzip --archive=krg-YYYYMMDD.gz
tar czf uploads-YYYYMMDD.tgz <the uploads volume>
```
Test a restore on another machine at least once before go-live.

## 5. Secret rotation
- **MongoDB password**: change the user in MongoDB, update `.env`, `docker compose up -d`.
- **`JWT_ACCESS_SECRET`** (signs the 15-minute access tokens): set the new value in `JWT_ACCESS_SECRET` and put the **old** one in `JWT_ACCESS_SECRET_PREVIOUS`; restart the API. People stay signed in: old tokens are still accepted (never issued). After `JWT_ACCESS_TTL` (15 minutes) empty `JWT_ACCESS_SECRET_PREVIOUS` and restart again. Refresh tokens are random values stored hashed in the database, so they are not affected.
- **A leaked secret** or lost laptop: rotate as above and also revoke every session by emptying the `refreshTokens` collection (everyone signs in again).
- **Admin passwords**: changed by signing in as that user; legacy SHA-512 passwords from the old system are replaced by argon2id at each person's next login.

## 6. Moving the old data
See [`api/etl/README.md`](../api/etl/README.md): export six tables from SQL Server with `api/etl/export-legacy.sql`, run `db:import --dry-run`, read the report (rejected rows, warnings, reconciliation), fix the source data or accept, then import into the empty database. Old audit tables, activity log and request logs are archived (CSV), not migrated.

Go-live checklist: dry run clean or every difference explained · import done · stock differences corrected by adjustments · business profile saved · one invoice issued and cancelled as a smoke test (then the test invoice is left as it is: invoices are never deleted) · backup taken and restore tested · TLS and `TRUST_PROXY` set · default admin password changed.

## 7. Known limits
- Login rate limiting is in memory: run **one** API instance (or move the counters to a shared store first).
- Files are on local disk (`StorageService` hides this; moving to S3-compatible storage later does not change callers). A clean-up job for files stuck `PENDING`/`ORPHANED` is not built yet; they cost only disk space.
- No PDF invoice yet (waiting for the agreed structure); the invoice details page is the on-screen invoice.
