// `pnpm db:import -- --dir <export folder> [--dry-run] [--report <file>]`
// Loads an export of the old SQL Server database (see etl/README.md) into an EMPTY MongoDB.
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { writeFile } from "node:fs/promises";
import { validateEnv } from "./config/env.schema";
import { DatabaseModule } from "./database/database.module";
import { EtlModule } from "./etl/etl.module";
import { ImportRefusedError, ImportService } from "./etl/import.service";
import { readExport } from "./etl/read-export";

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }), DatabaseModule, EtlModule] })
class EtlAppModule {}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const dir = arg("dir");
  if (!dir) throw new Error("Usage: pnpm db:import -- --dir <export folder> [--dry-run] [--report <file>]");
  const dryRun = process.argv.includes("--dry-run");

  const legacy = await readExport(dir);
  const app = await NestFactory.createApplicationContext(EtlAppModule);
  try {
    const report = await app.get(ImportService).run(legacy, { dryRun });
    const target = arg("report");
    if (target) await writeFile(target, JSON.stringify(report, null, 2));

    console.log(dryRun ? "DRY RUN: nothing was written." : "Import finished.");
    for (const [table, c] of Object.entries(report.counts)) {
      console.log(`  ${table}: ${c.legacy} old, ${c.migrated} migrated, ${c.rejected} rejected${c.written !== undefined ? `, ${c.written} written` : ""}`);
    }
    console.log(`  warnings: ${report.warnings.length}, stock mismatches: ${report.stockMismatches.length}, tax differences: ${report.taxDifferences.length}`);
    for (const m of report.revenueByMonth.filter((x) => !x.match)) console.log(`  REVENUE MISMATCH ${m.month}: old ${m.legacy} paise, new ${m.migrated} paise`);
    for (const r of report.rejected.slice(0, 20)) console.log(`  REJECTED ${r.table} ${r.id}: ${r.reason}`);
    if (report.rejected.length > 20) console.log(`  ... and ${report.rejected.length - 20} more (see the report file)`);
    console.log(report.ok ? "Reconciliation: OK" : "Reconciliation: DIFFERENCES FOUND, read the report before going live");
    process.exitCode = report.ok ? 0 : 3;
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err instanceof ImportRefusedError || err instanceof Error ? err.message : err);
  process.exit(1);
});
