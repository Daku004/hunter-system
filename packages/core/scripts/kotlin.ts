/** Genera clases Kotlin a partir de los esquemas zod: un solo modelo de datos para todas las plataformas. */
import * as S from '../src/domain/schemas'

interface Def { type: string; shape?: Record<string, Schema>; element?: Schema; innerType?: Schema; keyType?: Schema; valueType?: Schema; entries?: Record<string, string>; values?: unknown[]; options?: Schema[] }
interface Schema { _zod: { def: Def }; isInt?: boolean; format?: string }
const def = (s: Schema) => s._zod.def
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const KEYWORDS = new Set(['when', 'in', 'is', 'as', 'val', 'var', 'object', 'class', 'fun', 'typealias', 'interface'])

export function kotlin(pkg: string): string {
  const named = new Map<Schema, string>(), enums = new Map<string, string>(), out: string[] = [], done = new Set<string>()
  for (const [k, v] of Object.entries(S)) {
    if (k.endsWith('Schema')) named.set(v as unknown as Schema, cap(k.slice(0, -6)))
    else if (Array.isArray(v) && /^[A-Z_]+$/.test(k)) enums.set(JSON.stringify(v), k.toLowerCase().split('_').map(cap).join('').replace(/ies$/, 'y').replace(/(Status)$|s$/, '$1'))
  }
  enums.set(JSON.stringify(['kg', 'lb']), 'WeightUnit')
  const enumOf = (values: string[], hint: string) => {
    const key = JSON.stringify(values), name = enums.get(key) ?? hint
    enums.set(key, name)
    if (!done.has(name)) {
      done.add(name)
      out.push(`@Serializable\nenum class ${name} {\n${values.map((v) => `    @SerialName("${v}") ${v.normalize('NFD').replace(/[^\w-]/g, '').toUpperCase().replace(/-/g, '_')},`).join('\n')}\n}`)
    }
    return name
  }
  const type = (s: Schema, owner: string, field: string): string => {
    const d = def(s)
    if (named.has(s) && d.type === 'object') { emit(s, named.get(s)!); return named.get(s)! }
    switch (d.type) {
      case 'string': return 'String'
      case 'boolean': return 'Boolean'
      case 'number': return s.isInt ? (/(^at|At)$/.test(field) ? 'Long' : 'Int') : 'Double'
      case 'enum': return enumOf(Object.values(d.entries!), owner + cap(field))
      case 'literal': return typeof d.values![0] === 'number' ? 'Int' : 'String'
      case 'union': return 'Int' // solo hay uniones de números enteros
      case 'array': return `List<${type(d.element!, owner, field)}>`
      case 'record': return `Map<${type(d.keyType!, owner, field)}, ${type(d.valueType!, owner, field)}>`
      case 'nullable': return `${type(d.innerType!, owner, field)}?`
      // Kotlin no distingue «vacío» de «ausente»: esos objetos pasan como JSON para no perder nada.
      case 'object': if (Object.values(d.shape!).some((f) => def(f).type === 'optional' && def(def(f).innerType!).type === 'nullable')) return 'JsonObject'
      { const name = owner + cap(field); emit(s, name); return name }
      default: throw new Error(`Tipo sin traducir: ${d.type} en ${owner}.${field}`)
    }
  }
  const emit = (s: Schema, name: string) => {
    if (done.has(name)) return
    done.add(name)
    const lines = Object.entries(def(s).shape!).map(([k, v]) => {
      const opt = def(v).type === 'optional', t = type(opt ? def(v).innerType! : v, name, k).replace(/\?$/, opt ? '' : '?')
      const id = KEYWORDS.has(k) ? `\`${k}\`` : k
      // Un campo opcional vacío no se escribe; uno que admite null sí.
      return opt ? `    @EncodeDefault(EncodeDefault.Mode.NEVER) val ${id}: ${t}? = null,` : `    val ${id}: ${t},`
    })
    out.push(`@Serializable\ndata class ${name}(\n${lines.join('\n')}\n)`)
  }
  for (const [s, name] of named) if (def(s).type === 'object') emit(s, name)
  return `// Generado desde packages/core/src/domain/schemas.ts. No editar.\n@file:OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)\n\npackage ${pkg}\n\nimport kotlinx.serialization.EncodeDefault\nimport kotlinx.serialization.SerialName\nimport kotlinx.serialization.Serializable\nimport kotlinx.serialization.json.JsonObject\n\n${out.join('\n\n')}\n`
}
