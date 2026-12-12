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
3. First super admin: user name `SEED_ADMIN_USERNAME` (default `admin`), password `admin` unless `SEED_ADMIN_PASSWORD` is set (then it is used as given). With the default you are sent to the change-password page at first sign-in. Create the license first (§8). Then open Settings → Users and add admins and users; they choose their own password at first sign-in.
4. Open `PUBLIC_URL`, sign in, fill **Settings → Business details** (invoices are refused with `BUSINESS_PROFILE_MISSING` until then).

For production, replace the root MongoDB user with the two users of doc 03 §7: `krg_migrator` (collections and indexes) for the `migrate` job and `krg_app` (read/write; insert and find only on `stockMovements` and `auditLogs`) for the API, and put each in its own connection string.

## 2a. Windows without Docker: NS Invoice Setup and Manager
For a Windows PC without Docker, one installer file, **`NSInvoice-Setup.exe`** (about 31 MB), installs the site and a control panel, **`NSInvoiceManager.exe`**. The site runs on the **Node.js 24+ installed on that PC** and on a MongoDB you choose (nothing else is bundled, no Electron).

**The setup wizard** (double-click, no administrator rights):
1. **Install folder:** type or browse to any drive and folder, for example `D:\NSInvoice`. The folder is created; running the setup again on the same folder is an update and keeps `data\`.
2. **MongoDB**, one of: (a) *a MongoDB ZIP you already have*: extracted into `mongodb\` in the install folder and used by the manager; (b) *a connection string* (a server on your network or Atlas; optional user name and password boxes; database defaults to `krg`); (c) *decide later* in the manager's Setup tab.
3. It extracts only the program files into `app\` and creates `data\`, adds **Start menu and Desktop shortcuts**, an entry in Windows' *Installed apps* (uninstall), and offers to start the manager.

```
D:\NSInvoice\
  NSInvoiceManager.exe   control panel (Run, Setup, License, Admin)
  app\                   program files: api and web (hidden, locked against edits)
  data\                  settings.ini, license.lic, mongo\, uploads\, logs\
  mongodb\               only if a ZIP was chosen
```
**Locking `app\`:** the folder is Hidden + System, its files are read-only, and a deny rule (no write, no new files, no attribute changes for the installing Windows user; reading is untouched) stops edits and new files by accident. It is a guard against accidents, **not security**: the Windows user who installed can undo it, and the setup itself unlocks and re-locks it for an update. (Denying DELETE is not used: Node cannot open files that deny it.) Next.js needs one writable folder inside, `app\web\web\.next\cache`, which stays writable.

**The manager** tabs:

| Tab | What it does |
|---|---|
| **Setup** | **Node.js:** shows the installed version (needs 24+); if missing or too old it shows the download link (the manager downloads and installs nothing itself), with Browse for a `node.exe` elsewhere. **MongoDB**, one of two choices: (1) *run from this PC*: pick `mongod.exe` or the folder you extracted the ZIP to; the manager starts it as a one-node replica set on port 27018 (data in `data\mongo`); (2) *connection string* for a MongoDB on your network or Atlas (`mongodb://` or `mongodb+srv://`), with optional user name and password boxes that are added to the string (database name defaults to `krg`). **Test connection** checks that it connects and is a replica set (invoices need transactions; Atlas is). **Save** stores the choice; **First-time setup** then runs the migrations and creates the first super admin `admin` / `admin`. The connection string, with its password, is stored in `data\settings.ini`, so keep that file private. |
| **License** | Passphrase (masked, in memory only), expiry date picker. **Check license** opens the file and shows created date, expiry and days left; **Create license** (passphrase typed twice) when the file is missing; **Change expiry** to renew. |
| **Admin** | **Reset ALL super admin passwords to admin**, or reset one named user. Enabled only after the license has been opened with the right passphrase, so only the license holder can do it. The person must choose a new password at the next sign-in and is signed out everywhere. |
| **Run** | **Start site** needs an opened license (an expired one asks to continue read-only). It starts MongoDB if needed, runs migrations and seed, starts the API (5000) and the web app (4000), waits until both answer, then opens the browser. Shows the status of each part, the site link (http://localhost:4000) with **Open** and **Copy**, and **Stop**. Log lines are also written to `data\logs`. |

Files it keeps in `data\` next to the exe (or the fallback above): `settings.ini` (generated JWT secret, ports; **keep private**), `license.lic`, `mongo\`, `uploads\`, `logs\`. Back up `mongo` (or use `mongodump`) and `uploads` together. `settings.ini` also accepts `WebPort`, `MongoPort`, `NodePath`, `MongodPath`, `MongoMode` (`local` or `uri`) and `MongoUri`; the Setup tab writes them.

**Limits:** the API port is fixed at 5000 (the web app is built to forward `/api` there). Closing the window stops the site; it is not a Windows service. The site is meant to be opened as `http://localhost:4000` on that PC (production cookies are marked Secure, which browsers accept on localhost only). The exe is not code-signed, so Windows SmartScreen may warn. `start-local.bat` stays as the developer launcher (it runs the dev servers from the repo).

**Silent install and removal (roll-outs):** `NSInvoice-Setup.exe /silent /dir=D:\NSInvoice [/mongozip=C:\x\mongodb.zip | /uri=mongodb://...]` (result code 0 = installed, details in `%TEMP%\ns-setup.log`); `NSInvoiceManager.exe /uninstall` asks before removing (keeping or deleting `data\`), or `/uninstall /silent [/wipe]`.

**Building the installer** (on a machine with the repo, Node 24, corepack and the .NET SDK): `powershell -ExecutionPolicy Bypass -File scripts\build-setup.ps1` (add `-SkipApp` to reuse `manager\app`). It runs `scripts\prepare-app.ps1` (API collected with `pnpm deploy --config.node-linker=hoisted`, Next.js standalone app flattened, both into `manager\app`), publishes the manager (`manager\` is a .NET Framework 4.8 project, built into Windows 10/11; `dotnet publish` copies `app\` next to the exe), packs exe + `app\` into a payload and embeds it in the wizard project `setup\`, giving `release\NSInvoice-Setup.exe`. If the build stops once on the Next.js security notice, run it again.

**Limits:** the API port is fixed at 5000. Closing the manager stops the site (it is not a Windows service). Open the site as `http://localhost:4000` on that PC (production cookies are Secure; browsers accept that on localhost only). The exe is not code-signed: Windows SmartScreen may warn, and some security products may remove or block an unsigned installer (this happened on the development PC; sign the exe or whitelist it). `start-local.bat` stays as the developer launcher.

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

Go-live checklist: dry run clean or every difference explained · import done · stock differences corrected by adjustments · business profile saved · one invoice issued and cancelled as a smoke test (then the test invoice is left as it is: invoices are never deleted) · backup taken and restore tested · TLS and `TRUST_PROXY` set · the license created and the default `admin` password changed.

## 7. Known limits
- Login rate limiting is in memory: run **one** API instance (or move the counters to a shared store first).
- Files are on local disk (`StorageService` hides this; moving to S3-compatible storage later does not change callers). A clean-up job for files stuck `PENDING`/`ORPHANED` is not built yet; they cost only disk space.
- No PDF invoice yet (waiting for the agreed structure); the invoice details page is the on-screen invoice.
- The license file can be re-created by anyone who knows its passphrase (see §8).

## 8. License
**What it is:** `license.lic`, an encrypted text file (AES-256-GCM, key from your passphrase). Inside: created date and expiry date. Nothing else. It is git-ignored.

**Create it (once per deployment)** on any machine with the API built:
```powershell
corepack pnpm --filter api build
$env:LICENSE_FILE = "C:\path\to\license\license.lic"
corepack pnpm --filter api license:create      # asks passphrase and expiry date (YYYY-MM-DD)
corepack pnpm --filter api license:show        # prints created and expiry dates and the status
```
`start-local.bat` does the same for the local test setup and asks for the passphrase on every run.

**Run with it:** the API needs `LICENSE_FILE` and `LICENSE_PASSPHRASE`. In Docker, put `license.lic` in the folder named by `LICENSE_DIR` (default `./license`, mounted read-only) and the passphrase in `.env` (or a Docker/Compose secret). Without a valid license the API refuses to start in real mode.

**Passwords are not in the license.** Everyone, super admins included, has a password in the database and changes their own under Settings → My account. A super admin can reset anyone's password in Settings → Users. If the only super admin forgot theirs, `start-local.bat` offers to reset every super admin to `admin` (or one named user); elsewhere run `RESET_USER=<name>` (or `RESET_ALL_SUPER_ADMINS=1`) with `MONGODB_URI=<uri>` and `node api/reset-admin.cjs`.

**Renew / change the expiry:** `corepack pnpm --filter api license:renew` (asks for the new date, which must be after today; created date stays) and restart the API. `license:show` also prints the status and exits with code 3 when the license is expired. `start-local.bat` uses these: with no license file it creates one, with an expired license it asks for a new expiry date first, and on every run it offers 1 keep, 2 change the expiry date; it then offers to reset all super admins (y/N) or one named user to `admin`. `db:seed` creates the first super admin (`admin` / `admin`) and also adds the named super admin when other users exist but that name does not. To change the passphrase itself, create a new file with `license:create --force`.

**Expiry:** valid through the end of the expiry day (India time). Afterwards the system is **read-only**: signing in, viewing and reading work; every create / change / cancel returns 403 `LICENSE_EXPIRED`. Settings → License shows the status for everyone; "Expiring" appears 30 days before.

**Limits:** the clock of the server decides expiry. Anyone with the passphrase can write a new file with any expiry, so keep the passphrase to the license issuer; signed (asymmetric) licenses would be needed to prevent that. Losing the passphrase means creating a new license; nothing in the database depends on it. Mock mode (`DB_MODE=mock`) with no file uses a development stand-in (expiry 2099); never use it for real data.

## 9. First sign-in rules
Local test runs (`start-local.bat`): sign in as `admin` / `admin` and choose a new password at once. If super admin passwords are lost, answer `y` to "Reset ALL super admin passwords to admin?" at the next run (or type one user name at the next prompt). Both reset to `admin` and force a new password again.
Admins and users created in Settings → Users (or reset by an admin) get a temporary password and must choose their own before anything else works. The same applies to the seeded `admin` / `admin` super admin and to a password reset by someone else.
