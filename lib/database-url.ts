const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * MySQL 8+ accounts use caching_sha2_password. Until the server has cached a password (it does after
 * the first TLS or key-exchange login), a client without TLS must fetch the server's RSA key to log in;
 * the mariadb driver refuses unless allowPublicKeyRetrieval is set, and every pooled connection fails
 * ("pool failed to retrieve a connection", active=0 idle=0). A brand-new production account hits this
 * at once, while a development account that already logged in elsewhere does not.
 *
 * Enabled by default only when MySQL runs on the same machine: there the password never crosses the
 * network, so a forged key cannot capture it. Remote hosts should use TLS, or opt in explicitly.
 * An explicit allowPublicKeyRetrieval in the URL always wins.
 */
export function databaseUrl(raw: string | undefined): string {
  if (!raw) throw new Error("DATABASE_URL is not set");
  let url: URL;
  try { url = new URL(raw); } catch { return raw; }
  if (LOOPBACK.has(url.hostname) && !url.searchParams.has("allowPublicKeyRetrieval")) {
    url.searchParams.set("allowPublicKeyRetrieval", "true");
  }
  return url.toString();
}
