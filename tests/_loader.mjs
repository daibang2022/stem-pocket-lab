// Test-only module hooks so Node 22 can import the app's TypeScript sources directly
// (type stripping is on by default) without a build step or any extra package.
//
// 1. resolve: a relative specifier with no extension (`./mathUtils`) resolves to `<spec>.ts`.
// 2. load:    `src/core/paths.ts` reads `import.meta.env.BASE_URL`, which Vite replaces at
//             build time and Node does not define — the hook appends a shim.
// 3. mocks:   a test can register a test double for a specifier before importing the module
//             that uses it (see tests/ortSession.test.mjs).
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** specifier as written in `src` → absolute file URL of a test double. */
export const mocks = new Map();

const HAS_EXT = /\.[a-z]+$/i;

registerHooks({
  resolve(specifier, context, next) {
    if (mocks.has(specifier)) return { url: mocks.get(specifier), shortCircuit: true };
    if (context.parentURL && (specifier.startsWith('./') || specifier.startsWith('../')) && !HAS_EXT.test(specifier)) {
      const url = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const result = next(url, context);
    if (url.endsWith('/src/core/paths.ts')) {
      const source = typeof result.source === 'string' ? result.source : Buffer.from(result.source).toString('utf8');
      const shim = "\nimport.meta.env = { get BASE_URL() { return globalThis.__SPL_BASE_URL__ ?? '/'; } };\n";
      return { ...result, source: source + shim };
    }
    return result;
  },
});
