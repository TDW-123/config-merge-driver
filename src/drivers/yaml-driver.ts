import { mergeObjects } from './types.js';
import type { MergeDriver } from './types.js';

// Preserve scalar spelling (including quotes) and treat each sequence as
// one value. A positional merge could combine unrelated items after a reorder.
type Mapping = { [key: string]: string | Block };
type Block = Mapping | string[];

function parseSimpleYaml(text: string): Block {
  const lines = text.split(/\r?\n/).map((raw) => {
    const value = raw.trim();
    const prefix = raw.slice(0, raw.length - raw.trimStart().length);
    if (/(?:^|:\s+|-\s+)[|>][+\d-]*(?:\s+#.*)?$/.test(value)) throw new Error('Unsupported block scalar');
    if (prefix.includes('\t')) throw new Error('Unsupported YAML indentation');
    return { indent: prefix.length, value, item: /^-(?:\s|$)/.test(value) };
  }).filter(({ value }) => value && !value.startsWith('#'));

  if (lines[0]?.value === '---') lines.shift();
  if (lines.length === 1 && lines[0]?.value === '{}') return {};

  let i = 0;
  function block(indent: number): Block {
    if (lines[i]?.item) {
      const items: string[] = [];
      while (i < lines.length) {
        const line = lines[i]!;
        if (line.indent < indent || (line.indent === indent && !line.item)) break;
        items.push(' '.repeat(line.indent - indent) + line.value);
        i++;
      }
      return items;
    }

    const out: Mapping = Object.create(null);
    while (lines[i]?.indent === indent) {
      const line = lines[i++]!;
      const colon = line.value.search(/:(?:\s|$)/);
      if (line.item || colon <= 0) throw new Error('Expected YAML key');
      const key = line.value.slice(0, colon).trimEnd();
      if (key === '__proto__' || Object.hasOwn(out, key)) throw new Error('Unsupported YAML key');
      const value = line.value.slice(colon + 1).trimStart();
      const next = lines[i];
      if ((!value || value.startsWith('#')) && next &&
          (next.indent > indent || (next.indent === indent && next.item))) {
        out[key] = block(next.indent);
      } else {
        out[key] = value;
      }
    }
    return out;
  }

  const root = block(lines[0]?.indent ?? 0);
  if (i !== lines.length) throw new Error('Unexpected YAML indentation');
  return root;
}

function render(value: Block, indent = ''): string[] {
  if (Array.isArray(value)) return value.map((line) => indent + line);
  const lines: string[] = [];
  for (const [key, child] of Object.entries(value)) {
    if (child === undefined) continue;
    const prefix = indent + key + ':';
    if (typeof child === 'string') {
      lines.push(child ? prefix + ' ' + child : prefix);
    } else {
      const nested = render(child, indent + '  ');
      if (nested.length) lines.push(prefix, ...nested);
      else lines.push(prefix + ' {}');
    }
  }
  return lines;
}

export const yamlDriver: MergeDriver = {
  name: 'yaml',
  description: '3-way structural YAML mapping and list merge driver.',
  match: (filename) => /\.ya?ml$/i.test(filename),
  merge(base, ours, theirs) {
    const conflicts: string[] = [];
    let inputs: [Block, Block, Block];
    try {
      inputs = [parseSimpleYaml(base), parseSimpleYaml(ours), parseSimpleYaml(theirs)];
    } catch {
      return { content: ours, conflicts: ['(root)'], resolved: false };
    }
    const merged = mergeObjects(...inputs, '', conflicts) as Block;
    const content = (render(merged).join('\n') || '{}') + '\n';
    return { content, conflicts, resolved: conflicts.length === 0 };
  },
};
