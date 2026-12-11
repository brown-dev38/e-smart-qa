import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

/**
 * Lets the node test runner import the app's TypeScript modules directly: resolves
 * extensionless relative imports and the "@/..." alias to the matching .ts file.
 * Returns the hook; call .deregister() in an after() hook.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// With resolve hooks installed, Node cannot see the named exports that @prisma/client re-exports
// from CommonJS. Loading it once before any hook is registered caches the working module.
await import("@prisma/client");

export function registerTsResolve() {
  return registerHooks({
    resolve(specifier, context, next) {
      let target = null;
      if (specifier.startsWith("@/")) target = pathToFileURL(path.join(root, specifier.slice(2)));
      else if (specifier.startsWith(".") && context.parentURL) target = new URL(specifier, context.parentURL);
      if (target && !target.pathname.split("/").pop().includes(".")) {
        for (const extension of [".ts", ".tsx"]) {
          if (existsSync(fileURLToPath(target) + extension)) return next(target.href + extension, context);
        }
      }
      // Anything else (packages, node_modules internals, explicit extensions) resolves as usual.
      return next(specifier.startsWith("@/") ? target.href : specifier, context);
    },
  });
}

export const projectRoot = root;
