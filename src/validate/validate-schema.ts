import { SpecError } from '../spec/load-spec.js';
import type { Spec, ValidateOptions, ValidationResult } from '../types.js';
import { checkValue, error } from './validate-response.js';

/** Checks a value against a schema in components.schemas (toSatisfySchemaInApiSpec). */
export function validateSchema(spec: Spec, value: unknown, schemaName: string, options: ValidateOptions = {}): ValidationResult {
  const schemas: Record<string, unknown> = spec.document.components?.schemas ?? {};
  const schema = schemas[schemaName];

  if (schema === undefined) {
    const available = Object.keys(schemas).join(', ') || 'none';
    throw new SpecError(`Schema "${schemaName}" is not in components.schemas of ${spec.name}. Available schemas: ${available}`);
  }

  const errors = checkValue(spec, schema, value, options).map(({ instancePath, message, schemaPointer }) =>
    error(spec, 'body', ['components', 'schemas', schemaName], message, instancePath, schemaPointer),
  );

  return { ok: errors.length === 0, errors };
}
