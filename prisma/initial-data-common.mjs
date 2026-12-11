import mariadb from "mariadb";

/** Shared by export-initial-data.mjs and import-initial-data.mjs. */
export const FORMAT = "e-smart-qa-initial-data";
export const FORMAT_VERSION = 1;

/** Not carried over: the audit trail starts fresh on the new server, and Prisma owns its own table. */
export const EXCLUDED_TABLES = ["audit_logs", "_prisma_migrations"];

export function connectionOptions(databaseUrl) {
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");
  const url = new URL(databaseUrl);
  return {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    allowPublicKeyRetrieval: true,
    // Dates stay text, so nothing is shifted by the Node.js or server time zone.
    dateStrings: true,
    // BIGINT ids arrive as strings, so JSON keeps every digit.
    bigIntAsNumber: false,
    supportBigNumbers: true,
    bigNumberStrings: true,
  };
}

/** Connects with a UTC session, so TIMESTAMP text is the same instant on both servers. */
export async function connect(databaseUrl) {
  const connection = await mariadb.createConnection(connectionOptions(databaseUrl));
  await connection.query("SET time_zone = '+00:00'");
  return connection;
}

export async function listTables(connection) {
  const rows = await connection.query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  return rows.map(row => row.name).filter(name => !EXCLUDED_TABLES.includes(name));
}

/** Writable columns in table order, skipping generated ones. */
export async function listColumns(connection, table) {
  const rows = await connection.query(
    `SELECT column_name AS name, data_type AS type FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = ? AND extra NOT LIKE '%VIRTUAL GENERATED%' AND extra NOT LIKE '%STORED GENERATED%'
     ORDER BY ordinal_position`,
    [table],
  );
  return rows.map(row => ({ name: row.name, type: String(row.type).toLowerCase() }));
}

export async function latestMigration(connection) {
  const rows = await connection.query(
    "SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1",
  );
  return rows[0]?.name ?? null;
}

export function quoteIdentifier(name) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Unexpected identifier: ${name}`);
  return `\`${name}\``;
}

/** A database value made safe for JSON: bigint as text, everything else as the driver gave it. */
export function toJsonValue(value) {
  if (typeof value === "bigint") return value.toString();
  if (Buffer.isBuffer(value)) throw new Error("Binary columns are not supported by this export");
  return value;
}

/** A JSON value made ready for INSERT; JSON columns are sent back as JSON text. */
export function toSqlValue(value, column) {
  if (value === null || value === undefined) return null;
  if (column.type === "json") return typeof value === "string" ? value : JSON.stringify(value);
  return value;
}
