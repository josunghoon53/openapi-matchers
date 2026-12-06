/**
 * Public OpenAPI documents that `npm run test:specs` downloads and checks. Each one is pinned to a
 * commit and a SHA-256, so the suite always sees the same bytes. Licenses were checked on 2026-12-06;
 * all of them allow copying the files for testing. The files are not committed (about 43 MB in all).
 */
export interface RealSpec {
  /** Directory name in the cache. */
  id: string;
  title: string;
  version: '3.0' | '3.1';
  /** What this document exercises. */
  covers: string;
  repository: string;
  license: string;
  commit: string;
  /** Single files, downloaded from raw.githubusercontent.com at the commit. */
  files?: Array<{ path: string; sha256: string }>;
  /** A directory taken from the GitHub tarball of the commit. sha256 is the treeHash() of that directory. */
  archive?: { dir: string; sha256: string };
  /** The spec file, relative to the spec's cache directory. */
  entry: string;
  /** A JSON file of `{ resources: { [schemaName]: value } }` checked with validateSchema (Stripe's fixtures). */
  fixtures?: string;
}

export const REAL_SPECS: RealSpec[] = [
  {
    id: 'github-3.0',
    title: 'GitHub REST API (api.github.com), OpenAPI 3.0',
    version: '3.0',
    covers: 'very large (14.5 MB, 845 paths), nullable + allOf, many examples',
    repository: 'https://github.com/github/rest-api-description',
    license: 'MIT',
    commit: 'b92256ce46b5b43d8b43e016c9a8158167a23b0a',
    files: [
      {
        path: 'descriptions/api.github.com/api.github.com.json',
        sha256: 'b3bed8edc0032a53f48c0ee90aa4f99a5895bf1b2123193f17e7554aadf0d6ec',
      },
    ],
    entry: 'descriptions/api.github.com/api.github.com.json',
  },
  {
    id: 'github-3.1',
    title: 'GitHub REST API (api.github.com), OpenAPI 3.1',
    version: '3.1',
    covers: 'very large 3.1 document (14.7 MB), type arrays instead of nullable',
    repository: 'https://github.com/github/rest-api-description',
    license: 'MIT',
    commit: 'b92256ce46b5b43d8b43e016c9a8158167a23b0a',
    files: [
      {
        path: 'descriptions-next/api.github.com/api.github.com.json',
        sha256: 'e24ac25f422c16067d8d02c46513a062328df52c961da6badfe6235765cddaa7',
      },
    ],
    entry: 'descriptions-next/api.github.com/api.github.com.json',
  },
  {
    id: 'stripe',
    title: 'Stripe API, OpenAPI 3.0',
    version: '3.0',
    covers: 'large (8.3 MB), about 2,100 anyOf, expandable fields; no examples, so Stripe\'s fixtures are checked instead',
    repository: 'https://github.com/stripe/openapi',
    license: 'MIT',
    commit: 'a247654c030daab5b5971d3a8d6deba1f44e6ff2',
    files: [
      { path: 'openapi/spec3.json', sha256: '7cff4cc46d0654101a36a3302f7544640f5f73e4f3cad6f264f0e23c19fa1776' },
      { path: 'openapi/fixtures3.json', sha256: '8ec7366183fbd40637665b64070bc16782e82d8afb89c32faa22df8797c7482c' },
    ],
    entry: 'openapi/spec3.json',
    fixtures: 'openapi/fixtures3.json',
  },
  {
    id: 'openai',
    title: 'OpenAI API, OpenAPI 3.1',
    version: '3.1',
    covers: 'YAML (4.5 MB), 240 discriminators, about 460 oneOf and 1,370 anyOf',
    repository: 'https://github.com/openai/openai-openapi',
    license: 'MIT',
    commit: 'd7c0e715ec6c6a06f9eb8d20cc3d5a0949a7096a',
    files: [{ path: 'openapi.yaml', sha256: '0f3a0cd326f91e77857675fb3092aa1ad30d41c58f8375dd7d392c314087c909' }],
    entry: 'openapi.yaml',
  },
  {
    id: 'digitalocean',
    title: 'DigitalOcean public API v2, OpenAPI 3.0',
    version: '3.0',
    covers: 'multi-file: 3,877 YAML files joined by relative $refs, examples in other files',
    repository: 'https://github.com/digitalocean/openapi',
    license: 'Apache-2.0',
    commit: 'c51fd947ea3bb0857607da2088d98cb4c7375b47',
    archive: { dir: 'specification', sha256: '5abef026fc7d4b0c2d42a9cd1b29dcc5154d94c2fa9b1d2862698e3fcd4341bb' },
    entry: 'specification/DigitalOcean-public.v2.yaml',
  },
];
