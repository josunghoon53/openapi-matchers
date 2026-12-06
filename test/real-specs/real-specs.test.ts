import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { afterAll, describe, expect, it } from 'vitest';

import { deref } from '../../src/spec/deref.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import type { JsonObject, Spec } from '../../src/types.js';
import { validateResponse } from '../../src/validate/validate-response.js';
import { validateSchema } from '../../src/validate/validate-schema.js';
import { CACHE_DIR, specDir } from './fetch-specs.js';
import { KNOWN_ISSUES } from './known-issues.js';
import { REAL_SPECS } from './manifest.js';
import { examplesOf, listResponses, resolveOperationRefs, responseFor, responseKey, type DocumentedResponse } from './walk.js';

// Generous limits that only catch a pathological slowdown; measured times are in the summary.
const LOAD_AND_COMPILE_BUDGET_MS = 60_000;

const heapUsed = () => {
  globalThis.gc?.();
  return process.memoryUsage().heapUsed;
};
const mb = (bytes: number) => Math.round(bytes / 1e5) / 10;

interface Summary {
  spec: string;
  version: string;
  responses: number;
  schemas: number;
  loadMs: number;
  compileResponsesMs: number;
  compileComponentsMs: number;
  heapAfterLoadMb: number;
  heapAfterCompileMb: number;
  examples: number;
  examplesPassed: number;
  examplesKnownBad: number;
  strictFlagged: number;
  wrongBodies: number;
}
const summaries: Summary[] = [];

afterAll(() => {
  writeFileSync(join(CACHE_DIR, 'summary.json'), `${JSON.stringify(summaries, null, 2)}\n`);
});

const sorted = (values: Iterable<string>) => [...values].sort();
const isObject = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);

for (const manifest of REAL_SPECS) {
  describe(manifest.title, () => {
    const known = KNOWN_ISSUES[manifest.id] ?? {};
    const summary = { spec: manifest.id, version: manifest.version } as Summary;
    let spec: Spec;
    let responses: DocumentedResponse[];
    /** Responses with an example that passed, for the wrong-body checks. */
    const passing: Array<{ response: DocumentedResponse; value: unknown }> = [];

    it('loads', () => {
      const before = heapUsed();
      const start = performance.now();
      spec = loadSpec(join(specDir(manifest), manifest.entry));
      summary.loadMs = Math.round(performance.now() - start);
      summary.heapAfterLoadMb = mb(heapUsed() - before);

      expect(spec.version).toBe(manifest.version);
      if (known.operationRefs) expect(resolveOperationRefs(spec)).toBe(known.operationRefs.count);

      responses = listResponses(spec);
      summary.responses = responses.length;
      expect(responses.length).toBeGreaterThan(0);
      summaries.push(summary);
    });

    it('compiles every response schema and every component schema', () => {
      const before = heapUsed();
      const failures: string[] = [];
      const compileAll = (schemas: Array<{ where: string; schema: unknown }>) => {
        const start = performance.now();
        for (const { where, schema } of schemas) {
          try {
            spec.compile(schema as object);
          } catch (error) {
            failures.push(`${where}: ${(error as Error).message}`);
          }
        }
        return Math.round(performance.now() - start);
      };

      const responseSchemas = responses.filter((r) => r.media.schema !== undefined).map((r) => ({ where: responseKey(r), schema: r.media.schema }));
      const componentSchemas = Object.entries(spec.document.components?.schemas ?? {}).map(([name, schema]) => ({ where: `components.schemas.${name}`, schema }));
      summary.compileResponsesMs = compileAll(responseSchemas);
      summary.compileComponentsMs = compileAll(componentSchemas);
      summary.schemas = responseSchemas.length + componentSchemas.length;
      summary.heapAfterCompileMb = Math.round((mb(heapUsed() - before) + summary.heapAfterLoadMb) * 10) / 10;
      expect(failures).toEqual([]);
      expect(summary.loadMs + summary.compileResponsesMs + summary.compileComponentsMs).toBeLessThan(LOAD_AND_COMPILE_BUDGET_MS);
    });

    it('accepts the documented examples, except the known spec bugs', () => {
      const failed = new Map<string, string[]>();
      const misrouted = new Map<string, string>();
      let count = 0;
      let strictFlagged = 0;

      for (const response of responses) {
        for (const { label, value } of examplesOf(spec, response.media)) {
          count++;
          const key = `${responseKey(response)} ${label}`;
          const result = validateResponse(spec, responseFor(spec, response, value));

          if (result.match?.pathTemplate !== response.pathTemplate || result.match.statusKey !== response.statusKey) {
            misrouted.set(key, `${result.match?.pathTemplate} ${result.match?.statusKey} ${result.errors[0]?.message ?? ''}`);
          } else if (!result.ok) {
            failed.set(key, result.errors.map((e) => `${e.instancePath} ${e.message}`));
          } else {
            passing.push({ response, value });
            // Strict mode is only counted: real examples often carry fields their schema omits.
            if (!validateResponse(spec, responseFor(spec, response, value), { strict: true }).ok) strictFlagged++;
          }
        }
      }

      summary.examples = count;
      summary.examplesPassed = passing.length;
      summary.examplesKnownBad = failed.size + misrouted.size;
      summary.strictFlagged = strictFlagged;

      const knownFailures = new Set((known.examples ?? []).flatMap((group) => group.keys));
      const knownMisrouted = new Set((known.routing ?? []).flatMap((group) => group.keys));

      // A new failure is a library bug or an unlisted spec bug; a listed one that passes must be removed from the list.
      expect(Object.fromEntries([...failed].filter(([key]) => !knownFailures.has(key)))).toEqual({});
      expect(sorted(knownFailures)).toEqual(sorted(failed.keys()));
      expect(Object.fromEntries([...misrouted].filter(([key]) => !knownMisrouted.has(key)))).toEqual({});
      expect(sorted(knownMisrouted)).toEqual(sorted(misrouted.keys()));
    });

    it('rejects wrong bodies', () => {
      let checked = 0;

      // Drop a required property from examples that passed.
      const withRequired = passing.filter(({ response, value }) => {
        const schema = deref(response.media.schema, spec.resolveRef);
        return isObject(value) && isObject(schema) && Array.isArray(schema.required) && schema.required.some((name) => name in value);
      });
      for (const { response, value } of sample(withRequired, 20)) {
        const schema = deref(response.media.schema, spec.resolveRef) as JsonObject;
        const name = (schema.required as string[]).find((n) => n in (value as JsonObject))!;
        const { [name]: _dropped, ...body } = value as JsonObject;
        const result = validateResponse(spec, responseFor(spec, response, body));

        expect(result.ok, `${responseKey(response)} without ${name}`).toBe(false);
        expect(result.errors.every((e) => e.kind === 'body')).toBe(true);
        checked++;
      }

      // Send a value of the wrong type where the schema has a single type and nothing that could allow another.
      const typed = responses.filter((r) => {
        const schema = deref(r.media.schema, spec.resolveRef);
        return isObject(schema) && (schema.type === 'object' || schema.type === 'array') && !schema.anyOf && !schema.oneOf && !schema.allOf;
      });
      for (const response of sample(typed, 20)) {
        const schema = deref(response.media.schema, spec.resolveRef) as JsonObject;
        const result = validateResponse(spec, responseFor(spec, response, schema.type === 'object' ? ['not', 'an', 'object'] : { not: 'an array' }));

        expect(result.ok, `${responseKey(response)} with a wrong type`).toBe(false);
        expect(result.errors[0]?.kind).toBe('body');
        checked++;
      }

      // An undocumented status code and an undocumented path.
      const first = responses[0]!;
      const status = validateResponse(spec, { ...responseFor(spec, first, {}), status: 299 });
      if (!first.statusKeys.some((key) => key === '299' || /^2XX$/i.test(key) || key === 'default')) {
        expect(status.errors.map((e) => e.kind)).toEqual(['status']);
        checked++;
      }
      const path = validateResponse(spec, { method: 'GET', url: '/openapi-matchers/not/a/path', status: 200, headers: {}, body: undefined });
      expect(path.errors.map((e) => e.kind)).toEqual(['path']);
      checked++;

      summary.wrongBodies = checked;
    });

    it('rejects bodies whose discriminator names no mapped schema', () => {
      const schemas = Object.entries(spec.document.components?.schemas ?? {}).filter(
        ([, schema]) => isObject(schema) && isObject(schema.discriminator) && (schema.oneOf || schema.anyOf),
      );
      for (const [name, schema] of sample(schemas, 20)) {
        const property = (schema as JsonObject).discriminator.propertyName as string;
        const result = validateSchema(spec, { [property]: 'openapi-matchers-unknown' }, name);
        expect(result.ok, name).toBe(false);
      }
    });

    if (manifest.fixtures) {
      it('accepts the fixtures of the schemas they are named after', () => {
        const { resources } = JSON.parse(readFileSync(join(specDir(manifest), manifest.fixtures!), 'utf8')) as { resources: JsonObject };
        const schemas = spec.document.components?.schemas ?? {};
        const failures: Record<string, string[]> = {};
        let count = 0;

        for (const [name, value] of Object.entries(resources)) {
          if (!(name in schemas)) continue;
          count++;
          const result = validateSchema(spec, value, name);
          if (!result.ok) failures[name] = result.errors.map((e) => `${e.instancePath} ${e.message}`);
        }

        expect(count).toBeGreaterThan(100);
        expect(failures).toEqual({});
      });
    }
  });
}

/** Up to n items spread evenly over the list, the same ones every run. */
function sample<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items;
  return Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]!);
}
