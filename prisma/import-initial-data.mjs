import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { connect, FORMAT, FORMAT_VERSION, latestMigration, listColumns, listTables, quoteIdentifier, toSqlValue } from "./initial-data-common.mjs";

/**
 * Loads the JSON from export-initial-data.mjs into a new, empty database. Run once, after
 * `prisma migrate deploy` has created the tables.
 *
 *   node --env-file=.env.production prisma/import-initial-data.mjs [input.json]          # check only
 *   node --env-file=.env.production prisma/import-initial-data.mjs [input.json] --apply  # write
 *
 * Refuses to write unless every table is empty and the schema is at the export's migration.
 * Everything is inserted in one transaction: on any error nothing is kept.
 */
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const input = path.resolve(args.find(arg => !arg.startsWith("--")) || path.join("prisma", "seed-data", "initial-data.json"));
const BATCH = 200;

const data = JSON.parse(await readFile(input, "utf8"));
if (data.format !== FORMAT || data.version !== FORMAT_VERSION || !data.tables || typeof data.tables !== "object") {
  throw new Error(`${input} is not an e-SMART QA initial-data file`);
}

const connection = await connect(process.env.DATABASE_URL);
try {
  const migration = await latestMigration(connection);
  if (migration !== data.migration) {
    throw new Error(`Schema mismatch: database is at ${migration ?? "(no migrations)"}, the file needs ${data.migration}. Run prisma migrate deploy with the same code version first.`);
  }

  const existing = await listTables(connection);
  const missing = Object.keys(data.tables).filter(table => !existing.includes(table));
  if (missing.length) throw new Error(`Tables missing in the database: ${missing.join(", ")}`);

  const plan = [];
  for (const [table, content] of Object.entries(data.tables)) {
    const columns = await listColumns(connection, table);
    const known = new Map(columns.map(column => [column.name, column]));
    const unknown = content.columns.filter(name => !known.has(name));
    if (unknown.length) throw new Error(`${table}: columns not in the database: ${unknown.join(", ")}`);
    const [{ count }] = await connection.query(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`);
    plan.push({ table, columns: content.columns.map(name => known.get(name)), rows: content.rows, existing: Number(count) });
  }

  const notEmpty = plan.filter(item => item.existing > 0);
  console.log(`File: ${input} (exported ${data.exportedAt}, migration ${data.migration})`);
  for (const item of plan) console.log(`  ${item.table.padEnd(32)} ${String(item.rows.length).padStart(6)} rows${item.existing ? `   (database already has ${item.existing})` : ""}`);
  if (notEmpty.length) throw new Error(`The database is not empty (${notEmpty.map(item => item.table).join(", ")}). Import is only for a new database.`);
  if (!apply) console.log("\nCheck passed. Nothing written. Run again with --apply to import.");
  else await importAll(connection, plan);
} finally {
  await connection.end();
}

async function importAll(connection, plan) {
  await connection.beginTransaction();
  try {
    // Rows reference each other (and themselves, e.g. criteria.parent_id); check keys after loading all.
    await connection.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const item of plan) {
      if (!item.rows.length) continue;
      const names = item.columns.map(column => quoteIdentifier(column.name)).join(", ");
      const placeholders = `(${item.columns.map(() => "?").join(", ")})`;
      for (let start = 0; start < item.rows.length; start += BATCH) {
        const batch = item.rows.slice(start, start + BATCH);
        const values = batch.flatMap(row => item.columns.map(column => toSqlValue(row[column.name], column)));
        await connection.query(`INSERT INTO ${quoteIdentifier(item.table)} (${names}) VALUES ${batch.map(() => placeholders).join(", ")}`, values);
      }
    }
    await connection.query("SET FOREIGN_KEY_CHECKS = 1");
    for (const item of plan) {
      const [{ count }] = await connection.query(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(item.table)}`);
      if (Number(count) !== item.rows.length) throw new Error(`${item.table}: expected ${item.rows.length} rows, found ${count}`);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    await connection.query("SET FOREIGN_KEY_CHECKS = 1").catch(() => undefined);
  }

  console.log(`\nImported ${plan.reduce((sum, item) => sum + item.rows.length, 0)} rows into ${plan.length} tables.`);
  console.log("Remember to copy the storage folder (qa-documents, work-documents) to STORAGE_ROOT.");
}
