/**
 * Resolves a path inside `public/` against the configured Vite base URL so the
 * same code works on the dev server (`/`) and in any production sub-path.
 */
export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}

/** Absolute URL of a model file given its path relative to `public/models/`. */
export const modelUrl = (file: string): string => assetUrl(`models/${file}`);
