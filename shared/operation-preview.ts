import { parseDocument } from "yaml";
import { method, operationInput, type OperationInput } from "./paygate";

export class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function parseSpec(source: string) {
  if (source.length > 120000) throw new Problem(400, "Use a document under 120 KB");
  const doc = parseDocument(source, { schema: "core", strict: true });
  if (doc.errors.length || doc.warnings.length) throw new Problem(400, "Check the JSON or YAML syntax and remove custom tags");
  try { return doc.toJS({ maxAliasCount: 0 }) as unknown; }
  catch { throw new Problem(400, "YAML aliases are unsupported"); }
}

export function expandLocal(spec: unknown) {
  let budget = 6000;
  let bytes = 0;
  function visit(value: unknown, depth: number): unknown {
    if (--budget < 0 || depth > 28 || (bytes += typeof value === "string" ? value.length : 0) > 180000) {
      throw new Problem(400, "Document exceeds the expansion limit or has circular references");
    }
    if (Array.isArray(value)) return value.map(item => visit(item, depth + 1));
    if (!object(value)) return value;
    if (Object.hasOwn(value, "$ref")) {
      if (typeof value.$ref !== "string" || !value.$ref.startsWith("#/components/") || Object.keys(value).length !== 1) {
        throw new Problem(400, "Use standalone local component references only");
      }
      let target = spec;
      for (const segment of value.$ref.slice(2).split("/")) {
        const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
        if (!object(target) || !Object.hasOwn(target, key)) throw new Problem(400, "Unresolved component reference");
        target = target[key];
      }
      return visit(target, depth + 1);
    }
    const result: Record<string, unknown> = Object.create(null);
    for (const [key, item] of Object.entries(value)) {
      bytes += key.length;
      if (["constructor","prototype","__proto__"].includes(key)) throw new Problem(400, "Unsafe field name");
      result[key] = visit(item, depth + 1);
    }
    return result;
  }
  return visit(spec, 0);
}

function inputField(value: unknown): unknown {
  if (!object(value) || !["string","integer","number","boolean","array","object"].includes(String(value.type))) {
    throw new Problem(400, "Use a concrete type for each input");
  }
  const schema = { ...value };
  for (const key of ["example","examples","default","title"]) delete schema[key];
  const supported = ["type","description","enum","minimum","maximum","minLength","maxLength","minItems","maxItems","items","properties","required","additionalProperties"];
  const unsupported = Object.keys(schema).find(key => !supported.includes(key));
  if (unsupported) throw new Problem(400, "Unsupported input keyword " + unsupported);
  if (schema.items) schema.items = inputField(schema.items);
  if (object(schema.properties)) schema.properties = Object.fromEntries(Object.entries(schema.properties).map(([k,v]) => [k,inputField(v)]));
  return schema;
}

const node = (v: unknown) => object(v) ? v : {};
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];

function convert(document: unknown, path: string, verb: string) {
  const spec = node(document);
  const route = node(node(spec.paths)[path]);
  const op = node(route[verb.toLowerCase()]);
  const checkedMethod = method.safeParse(verb.toUpperCase());
  if (!/^3\.(0|1)\./.test(String(spec.openapi)) || !path.startsWith("/") || !checkedMethod.success || !Object.keys(op).length) {
    throw new Problem(400, "Choose an operation in an OpenAPI 3.0 or 3.1 document");
  }
  const server = node(list(op.servers ?? route.servers ?? spec.servers)[0]).url;
  if (typeof server !== "string" || !/^https?:\/\//.test(server) || /[{}?#]/.test(server)) {
    throw new Problem(400, "The operation needs a concrete absolute servers URL");
  }
  const props: Record<string, unknown> = Object.create(null);
  const required: string[] = [];
  const mappings: OperationInput["mappings"] = [];
  const scalar = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;
  function add(location: "path" | "query" | "body", name: string, schema: unknown, isRequired: boolean) {
    if (!scalar.test(name) || ["__proto__", "constructor", "prototype"].includes(name) || !object(schema) || "$ref" in schema) {
      throw new Problem(400, "Use named inline parameter and body schemas");
    }
    let input = name;
    if (Object.hasOwn(props, input)) input = location + "_" + name;
    if (Object.hasOwn(props, input) || !scalar.test(input)) throw new Problem(400, "Input names collide; configure the operation manually");
    if (location !== "body" && !["string","integer","number","boolean"].includes(String(schema.type))) {
      throw new Problem(400, "Path and query inputs must be scalar");
    }
    props[input] = inputField(schema);
    if (isRequired) required.push(input);
    mappings.push({ input, in: location, name });
  }
  const parameters = new Map<string, Record<string, unknown>>();
  for (const raw of [...list(route.parameters), ...list(op.parameters)]) {
    const p = node(raw);
    if ((p.in !== "query" && p.in !== "path") || typeof p.name !== "string" || p.style !== undefined) {
      throw new Problem(400, "Import supports default path and query parameters; configure headers as upstream auth");
    }
    parameters.set(p.in + ":" + p.name, p);
  }
  for (const p of parameters.values()) add(p.in as "path" | "query", p.name as string, p.schema, p.in === "path" || p.required === true);
  if (op.requestBody !== undefined) {
    const body = node(op.requestBody);
    const schema = node(node(node(body.content)["application/json"]).schema);
    if (schema.type !== "object" || "$ref" in schema || !object(schema.properties)) throw new Problem(400, "Use an inline JSON object request body");
    if (checkedMethod.data === "GET" || Object.keys(schema).some(k => !["properties","type","required","description","title","additionalProperties"].includes(k))) {
      throw new Problem(400, "Unsupported request body constraints");
    }
    if (body.required === false && list(schema.required).length) {
      throw new Problem(400, "Map optional request bodies with required fields manually");
    }
    for (const [k, v] of Object.entries(schema.properties)) add("body", k, v, list(schema.required).includes(k));
  }
  const rawName = String(op.operationId ?? checkedMethod.data.toLowerCase() + "_" + path).replace(/[^a-zA-Z0-9_-]/g, "_");
  return {
    name: (/^[a-zA-Z_]/.test(rawName) ? rawName : "_" + rawName).slice(0, 64),
    description: String(op.summary || op.description || checkedMethod.data + " " + path).slice(0, 1500),
    method: checkedMethod.data,
    url: server.replace(/\/+$/, "") + path,
    inputSchema: { type: "object" as const, properties: props, required, additionalProperties: false as const },
    mappings,
  };
}


export function importOperation(document: unknown, path: string, verb: string) {
  return convert(expandLocal(document), path, verb);
}

export function report(document: unknown) {
  const spec = node(expandLocal(document));
  const operations = [];
  for (const [path, route] of Object.entries(node(spec.paths))) {
    for (const [verb, raw] of Object.entries(node(route))) {
      if (!["get","post","put","patch","delete","head","options","trace"].includes(verb)) continue;
      if (operations.length >= 40) throw new Problem(400, "Preview up to 40 operations at once");
      const name = verb.toUpperCase() + " " + path;
      try {
        const config = convert(spec, path, verb);
        const url = new URL(config.url);
        if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) {
          throw new Problem(400, "Use a public HTTPS URL without credentials, port, query or fragment");
        }
        operationInput.parse({ ...config, price: "0.01", payTo: "0x" + "1".repeat(40) });
        const security = list(node(raw).security ?? spec.security).length > 0;
        operations.push({ name, config, security, reason: "" });
      } catch (error) {
        operations.push({ name, reason: error instanceof Problem ? error.message : "Invalid operation configuration" });
      }
    }
  }
  if (!operations.length) throw new Problem(400, "No operations found under paths");
  return operations;
}
