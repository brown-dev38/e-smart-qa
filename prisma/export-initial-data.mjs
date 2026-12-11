import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { connect, EXCLUDED_TABLES, FORMAT, FORMAT_VERSION, latestMigration, listColumns, listTables, quoteIdentifier, toJsonValue } from "./initial-data-common.mjs";

/**
 * Exports every table except audit_logs (and Prisma's own _prisma_migrations) to one JSON file,
 * for loading into the production database once. Read-only on the source database.
 *
 *   node prisma/export-initial-data.mjs [output.json]
 *
 * Default output: prisma/seed-data/initial-data.json (git-ignored: it contains password hashes).
 * The uploaded files are not inside the JSON: copy the storage folder alongside it.
 */
const output = path.resolve(process.argv[2] || path.join("prisma", "seed-data", "initial-data.json"));
const connection = await connect(process.env.DATABASE_URL);
try {
  // One consistent snapshot of all tables.
  await connection.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await connection.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
  const migration = await latestMigration(connection);
  const tables = {};
  for (const table of await listTables(connection)) {
    const columns = await listColumns(connection, table);
    const names = columns.map(column => quoteIdentifier(column.name)).join(", ");
    const primary = await connection.query(
      "SELECT column_name AS name FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = 'PRIMARY' ORDER BY ordinal_position",
      [table],
    );
    const order = primary.length ? ` ORDER BY ${primary.map(row => quoteIdentifier(row.name)).join(", ")}` : "";
    const rows = await connection.query(`SELECT ${names} FROM ${quoteIdentifier(table)}${order}`);
    tables[table] = {
      columns: columns.map(column => column.name),
      rows: rows.map(row => Object.fromEntries(columns.map(column => [column.name, toJsonValue(row[column.name])]))),
    };
  }
  await connection.query("COMMIT");

  const data = {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    // Import refuses a database whose schema is at a different migration.
    migration,
    timestampsAreUtc: true,
    excludedTables: EXCLUDED_TABLES,
    tables,
  };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(data, null, 2) + "\n", "utf8");

  console.log(`Exported to ${output}`);
  console.log(`Schema migration: ${migration}`);
  for (const [name, table] of Object.entries(tables)) console.log(`  ${name.padEnd(32)} ${table.rows.length}`);
  console.log(`Skipped: ${EXCLUDED_TABLES.join(", ")}`);
} finally {
  await connection.end();
}
