# Krg-NestJS

Migration of the Krg invoice-billing system (ASP.NET Core 10 + SQL Server + Angular 18) to **NestJS + MongoDB (Mongoose) + Next.js**, with uploads on local disk.

**Status:** All epics E01–E13 are built (login, customers, products, stock, business profile, GST invoices with cancel, dashboard, legacy-data import, Docker/CI, license file, three user types with forced first-login password change, branded Settings, module tabs with overview and table/grid lists; single-invoice PDF download; report exports are researched, not built). Open: run the import on the real export, build the images once on the target machine, report exports.

## Documents (`docs/`)

| File | Contents |
|---|---|
| [01-current-system-analysis.md](docs/01-current-system-analysis.md) | Existing stack, endpoints, data flows, DB inventory, 27 findings (bugs, security, performance) |
| [02-tech-stack.md](docs/02-tech-stack.md) | **Final** stack (decisions confirmed 2026-11-02), repo layout, old→new mapping, risks |
| [03-database-design.md](docs/03-database-design.md) | Optimized MongoDB design: collections, embedding vs references, indexes, transactions, trigger replacement, migration mapping, open questions |
| [08-export-options.md](docs/08-export-options.md) | Research: libraries for invoice PDF, report PDF, Excel and CSV, with a recommendation |
| [07-deployment.md](docs/07-deployment.md) | Running it for real: containers, first start, releases, backups, secret rotation, moving the old data, known limits |

### Backlog

| File | Contents |
|---|---|
| [04-epics.md](docs/04-epics.md) | Roadmap E01–E13, each with description and epic-level ACs (all ✅) |
| [05-user-stories.md](docs/05-user-stories.md) | US01–US40 with covered ACs and task lists |
| [06-tasks.md](docs/06-tasks.md) | T001–T083: definition, ACs, DB, UI flow, API flow, files, verification |

Code locations: `web/` = Next.js UI, `api/` = NestJS API (pnpm monorepo in this folder; layout in doc 02 §4).

## Run (web)
`pnpm` is not installed globally on this machine; use corepack:
```bash
corepack pnpm install
corepack pnpm --filter web dev      # http://localhost:4000
corepack pnpm --filter web build
corepack pnpm --filter web lint
```
Copy `web/.env.example` to `web/.env.local` if you need to change values.

## Workflow
Implement a task → run → verify → mark Done. Story Done when all its tasks are Done; epic Done when all its stories are Done. Then detail the next epic.

## API, tests and data
```powershell
corepack pnpm --filter api test          # 800+ tests, in-process MongoDB replica set
corepack pnpm --filter api build
corepack pnpm --filter api db:import -- --dir C:\export --dry-run   # see api/etl/README.md
docker compose up --build                 # see docs/07-deployment.md
```

## Next steps
1. Run `db:import --dry-run` on a real export of the old database and read the report (doc 07 §6).
2. Build the Docker images on the target machine and walk through the go-live checklist (doc 07).
3. Create the license file (doc 07 §8) before the first real start; `NSInvoiceManager.exe` (doc 07 §2a; `scripts/build-setup.ps1` builds one `NSInvoice-Setup.exe`) does it on a Windows PC, `start-local.bat` for developers. First sign-in is `admin` / `admin`, changed at once; the manager (or the bat) can reset all super admin passwords to `admin`.
4. Put your Namma Socials logo at `web/public/nammasocials.png`.
5. Build the report exports (CSV, XLSX, report PDFs) from doc 08.
