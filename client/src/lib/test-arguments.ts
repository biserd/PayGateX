function exampleValue(raw: unknown, depth: number): unknown {
  if (depth > 5 || !raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const schema = raw as Record<string, unknown>;
  if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0];
  if ("example" in schema) return schema.example;
  if ("default" in schema) return schema.default;
  if ("const" in schema) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  if (["$ref", "anyOf", "allOf", "oneOf", "pattern", "format", "not", "if"].some(key => key in schema)) return undefined;
  switch (schema.type) {
    case "object": {
      const properties = schema.properties as Record<string, unknown> | undefined;
      const required = Array.isArray(schema.required) ? schema.required : [];
      return Object.fromEntries(required.flatMap(name => {
        if (typeof name !== "string" || !properties || !Object.hasOwn(properties, name)) return [];
        const value = exampleValue(properties[name], depth + 1);
        return value === undefined ? [] : [[name, value]];
      }));
    }
    case "array": {
      const count = typeof schema.minItems === "number" ? schema.minItems : 0;
      if (!Number.isInteger(count) || count < 0 || count > 5 || (count > 1 && schema.uniqueItems)) return undefined;
      if (!count) return [];
      const item = exampleValue(schema.items, depth + 1);
      return item === undefined ? undefined : Array.from({ length: count }, () => item);
    }
    case "string": {
      const min = typeof schema.minLength === "number" ? schema.minLength : 0;
      const max = typeof schema.maxLength === "number" ? schema.maxLength : 7;
      if (min > 80 || min > max && "maxLength" in schema || max < 0) return undefined;
      return "example".padEnd(min, "x").slice(0, Math.max(min, Math.min(max, 80)));
    }
    case "integer":
    case "number": {
      if ("exclusiveMinimum" in schema || "exclusiveMaximum" in schema || "multipleOf" in schema) return undefined;
      const min = typeof schema.minimum === "number" ? schema.minimum : -Infinity;
      const max = typeof schema.maximum === "number" ? schema.maximum : Infinity;
      let value = Math.max(min, Math.min(max, 1));
      if (schema.type === "integer") value = Math.min(Math.floor(max), Math.ceil(value));
      return Number.isFinite(value) && value >= min && value <= max ? value : undefined;
    }
    case "boolean": return false;
    case "null": return null;
    default: return undefined;
  }
}

export function sandboxArguments(schema: unknown) {
  const requiredValues = exampleValue(schema, 0);
  return requiredValues && typeof requiredValues === "object" && !Array.isArray(requiredValues)
    ? requiredValues : {};
}
