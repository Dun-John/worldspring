// A shader's const tables (`const vec3 NAME[n] = vec3[n](...);`, int and float ones too) as uniforms of the same
// name and values. Direct3D reads a const array at a changing index through a register file of its own, run by every
// pixel whether a branch needs it or not: on the reference laptop the crops' six colours alone cost 2 ms a frame.
import { UniformGroup } from 'pixi.js';

const WIDTH = { vec3: 3, float: 1, int: 1 } as const;
const TYPE = { vec3: 'vec3<f32>', float: 'f32', int: 'i32' } as const;

/** `src` with its tables declared as uniforms, and the group that holds them (a resource of each shader made of it). */
export function liftTables(src: string): { src: string; tables: UniformGroup } {
  const uniforms: Record<string, { value: Float32Array | Int32Array; type: (typeof TYPE)[keyof typeof TYPE]; size: number }> = {};
  const out = src.replace(/^const (vec3|float|int) (\w+)\[(\d+)\] = \1\[\3\]\(([\s\S]*?)\);/gm, (_, kind: keyof typeof WIDTH, name: string, n: string, body: string) => {
    const values = (body.replace(/\/\/[^\n]*/g, '').replace(/vec3/g, '').match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (values.length !== Number(n) * WIDTH[kind]) throw new Error(`shader table ${name}: ${values.length} values for ${n}`);
    uniforms[name] = { value: kind === 'int' ? new Int32Array(values) : new Float32Array(values), type: TYPE[kind], size: Number(n) };
    // (As many lines as before, so a compile error's line is the file's.)
    return `uniform ${kind} ${name}[${n}];${'\n'.repeat(_.split('\n').length - 1)}`;
  });
  return { src: out, tables: new UniformGroup(uniforms, { isStatic: true }) };
}
