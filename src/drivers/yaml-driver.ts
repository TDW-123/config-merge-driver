import { mergeObjects } from './types.js';
import type { MergeDriver } from './types.js';

function parseSimpleYaml(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

export const yamlDriver: MergeDriver = {
  name: 'yaml',
  description: '3-way structural flat YAML key-value merge driver.',
  match: (filename) => /\.ya?ml$/i.test(filename),
  merge(base, ours, theirs) {
    const conflicts: string[] = [];
    const merged = mergeObjects(parseSimpleYaml(base), parseSimpleYaml(ours), parseSimpleYaml(theirs), '', conflicts, false) as Record<string, string>;
    const content = Object.entries(merged).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n';
    return { content, conflicts, resolved: conflicts.length === 0 };
  },
};
