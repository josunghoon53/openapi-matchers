import { fileURLToPath } from 'node:url';

/** Absolute path of a file in test/fixtures. */
export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
