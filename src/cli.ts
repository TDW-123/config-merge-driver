import { readFileSync, writeFileSync } from 'node:fs';
import { mergeConfig } from './index.js';

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('config-merge-driver v1.0.0\nUsage: config-merge-driver <base> <ours> <theirs> [filename] [--strategy ours|theirs]');
  process.exit(0);
}
if (argv.includes('--version') || argv.includes('-v')) { console.log('1.0.0'); process.exit(0); }
const strategyIndex = argv.indexOf('--strategy');
const strategy = strategyIndex < 0 ? undefined : argv[strategyIndex + 1];
if (strategyIndex >= 0 && (strategy !== 'ours' && strategy !== 'theirs' || argv.lastIndexOf('--strategy') !== strategyIndex)) {
  console.error('Expected --strategy ours or --strategy theirs.');
  process.exit(1);
}
const positional = strategyIndex < 0 ? argv : [...argv.slice(0, strategyIndex), ...argv.slice(strategyIndex + 2)];
const [baseFile, oursFile, theirsFile, filename = oursFile ?? 'config.json'] = positional;
if (!baseFile || !oursFile || !theirsFile) {
  console.error('Expected <base> <ours> <theirs> [filename].');
  process.exit(1);
}
const base = readFileSync(baseFile, 'utf8');
const ours = readFileSync(oursFile, 'utf8');
const theirs = readFileSync(theirsFile, 'utf8');
const res = strategy === 'theirs' ? mergeConfig(filename, base, theirs, ours) : mergeConfig(filename, base, ours, theirs);
writeFileSync(oursFile, res.content, 'utf8');
if (!res.resolved && !strategy) {
  console.error(`Unresolved conflicts: ${res.conflicts.join(', ')}`);
  process.exit(1);
}
