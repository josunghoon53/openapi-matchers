import type { ValidateFunction } from 'ajv/dist/2020.js';

// A parsed JSON/YAML value. OpenAPI documents are loose, so code narrows it where needed.
export type JsonObject = Record<string, any>;

export interface OpenApiDocument extends JsonObject {
  openapi: string;
  servers?: Array<{ url: string; variables?: Record<string, { default?: string; enum?: string[] }> }>;
  paths?: Record<string, JsonObject>;
  components?: JsonObject;
}

// "3.1" covers every version whose schemas are JSON Schema 2020-12 (3.1 and 3.2).
export type OpenApiVersion = '3.0' | '3.1';

export interface Spec {
  readonly version: OpenApiVersion;
  /** The spec file's path relative to the working directory, as error messages show it, or "spec" for an object. */
  readonly name: string;
  /** Ajv key of the root document. Every `$ref` in the spec is absolute and starts with a key like this. */
  readonly rootKey: string;
  readonly document: OpenApiDocument;
  /** Returns the value an absolute `$ref` points to, or undefined. */
  resolveRef(ref: string): unknown;
  /**
   * Compiles a schema object from the spec, or any schema built from them. Use this instead of
   * `ajv.compile`: a schema with its own `$id` is already registered and cannot be compiled again.
   */
  compile(schema: object): ValidateFunction;
  /** Where a schema object of the spec is, as "openapi.yaml#/components/schemas/Pet", or undefined. */
  locate(schema: unknown): string | undefined;
}

export interface NormalizedResponse {
  /** Upper case, for example "GET". */
  method: string;
  /** Path and query, or a full URL. */
  url: string;
  status: number;
  /** Header names in lower case. */
  headers: Record<string, string>;
  /** Parsed JSON, text, a Buffer for binary bodies, or undefined when there is no body. */
  body: unknown;
}

export type ValidationErrorKind = 'path' | 'method' | 'status' | 'content-type' | 'header' | 'body';

export interface ValidationError {
  kind: ValidationErrorKind;
  /** Where in the body the problem is, for example "$.owner.name". "$" is the whole body. "" for a header error. */
  instancePath: string;
  /** For a header error, the header's name as the spec writes it, for example "X-Rate-Limit". */
  header?: string;
  message: string;
  /** Where in the spec the response is documented, for example "openapi.yaml#/paths/~1pets/get/responses/200". */
  specPointer: string;
  /**
   * For a body error, the schema that rejected the value, when it is one the spec reaches through a
   * `$ref`: for example "openapi.yaml#/components/schemas/Pet/properties/id". For a header error, the
   * schema that rejected the value, or the header's definition when the header is missing.
   */
  schemaPointer?: string;
}

export interface OperationMatch {
  pathTemplate: string;
  method: string;
  /** The responses key that was used, such as "200", "4XX" or "default". */
  statusKey?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationError[];
  /** Set once the request matched an operation. The coverage report uses it. */
  match?: OperationMatch;
}

export interface ValidateOptions {
  /** Treat response properties that the schema does not document as errors. */
  strict?: boolean;
  /** Check the response headers the spec documents. Default true. Not used by validateSchema. */
  checkHeaders?: boolean;
}
