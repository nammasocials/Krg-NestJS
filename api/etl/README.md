# Moving the old data (SQL Server → MongoDB)

The importer reads six JSON files exported from the old `NSinvoiceBilling` database and loads them into an **empty** MongoDB. It never touches the old database.

## 1. Export
Run each query in [`export-legacy.sql`](export-legacy.sql) and save the result under the file name in the comment above it:
`InvUser.json`, `InvCustomers.json`, `InvProducts.json`, `InvProducts_Stock.json`, `InvInvoice.json`, `InvInvoice_Items.json` (all in one folder).

With `sqlcmd`, the result of `FOR JSON` is split over several lines unless you ask for one: use `-y 0` (unlimited width) and `-h -1` (no header), for example
`sqlcmd -S server -d NSinvoiceBilling -h -1 -y 0 -Q "SET NOCOUNT ON; SELECT … FOR JSON PATH" -o InvUser.json`.
Azure Data Studio's "Save as JSON" on the single result cell also works. UTF-8 and UTF-16 files are both read. A table with no rows may produce an empty file.

## 2. Check first (dry run)
```powershell
corepack pnpm --filter api build
corepack pnpm --filter api db:import -- --dir C:\export --dry-run --report C:\export\report.json
```
Nothing is written. The report lists every rejected row with its reason, warnings (addresses that could not be split, GSTIN check digits, duplicate names), and the reconciliation below.

## 3. Import
Set `DB_MODE=real`, `MONGODB_URI` and `UPLOAD_DIR` in `api/.env`, run `pnpm --filter api db:migrate`, then the same command without `--dry-run`. It refuses to run if the database already has customers, products or invoices. Back up the database and `UPLOAD_DIR` together before and after.

## What is mapped
| Old | New |
|---|---|
| `InvUser` | `users`; the SHA-512 password is kept as `sha512$…` and replaced by argon2id at the person's next login. User type 1 → `SUPER_ADMIN`, 2 → `ADMIN`. Usernames that do not fit the new rule are rejected. |
| `InvCustomers` | `customers`; the address text is split into line / city / pincode (6-digit number) as well as possible; logos become files. A repeated GSTIN is imported as a deleted customer so its invoices keep their link. |
| `InvProducts` | `products`; `gstRate = CentralGstPer + StateGstPer` (warning when they differ; must be an allowed slab); price ×100 in paise; `CurrentStock` → `stock.qtyOnHand`; logos become images. A repeated name is imported as deleted. |
| `InvProducts_Stock` | `stockMovements`; In = positive, Out = negative by transaction type; first In = `OPENING`; `balanceAfter` recomputed in time order. A row that would take the balance below 0 is rejected. |
| `InvInvoice` + `InvInvoice_Items` | `invoices` with `items[]`, customer and product details copied onto them; every old invoice is `ISSUED`, same state (CGST + SGST); the old invoice numbers are kept as they are; dates are the India date of `CreatedOn`. Amounts are kept exactly as stored. E-way bill images become files. |
| `*_Audit`, `ActivityLog`, `Logs` | **not migrated** (archive them as CSV); the new audit trail starts empty. |

The counters for new invoice numbers start at the highest number that already looks like `PREFIX/2026-27/00012`; old numbers in any other shape do not affect them.

## Reconciliation (printed and in the report)
- Per table: old rows = migrated + rejected.
- Per month: total of the old `TotalCost` (in paise) = total of the migrated invoices.
- Per product: `CurrentStock` = sum of its migrated movements. A difference means the old ledger and the stock figure disagreed; decide with the shop what the true count is and correct it with a stock adjustment after the import.
- Every invoice recomputed with the new tax calculator and compared with what was stored (rounding tolerance of 2 paise per line).

The command exits with code 3 when anything differs, so it can gate a go-live checklist.
