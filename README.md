# config-merge-driver

[![CI](https://github.com/TDW-123/config-merge-driver/actions/workflows/ci.yml/badge.svg)](https://github.com/TDW-123/config-merge-driver/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**Deterministic zero-dependency structural Git 3-way merge driver for JSON, YAML, i18n translation files, and lockfile sections.**

## Why This Exists

Two developers adding separate keys to `locales/en.json` or `package-lock.json` trigger pointless Git line conflicts. `config-merge-driver` merges structurally and only reports true key-level value collisions.

## Benchmark

Measured on Node.js (`npm run bench`):

| Workload | Total Time | Throughput |
| --- | ---: | --- |
| 50-key i18n 3-way merge × 2,000 runs | 78.45 ms | **25,495 merges/sec** |

## Quick Start

```bash
git config merge.config-struct.driver "npx config-merge-driver %O %A %B %P"
echo "locales/*.json merge=config-struct" >> .gitattributes
```

```ts
import { mergeConfig } from 'config-merge-driver';

const result = mergeConfig('locales/en.json', base, ours, theirs);
```

## YAML scope

The YAML driver merges keys in nested block mappings. It treats each block
list as a single value: an edit to a list can merge with an edit to a sibling
key, but different edits to the same list conflict at its path. Items are not
matched by position.

Use simple keys and single-line values. Output uses two-space indentation;
blank lines and full-line comments are not retained. This is not a full YAML
parser. For example, block scalars and inconsistent mapping indentation leave
the current side unchanged and report a root conflict.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a merge driver in `src/drivers/`.

## 15 Good First Issues

1. Add `toml-driver` for `Cargo.toml` and `pyproject.toml`
2. Add `dotenv-driver` for `.env.example` structural merges
3. Add `ini-driver` for `.editorconfig` and `.ini` files
4. Add `jsonc-driver` preserving comments in `tsconfig.json`
5. Add nested YAML indentation support in `yaml-driver` (implemented)
6. Add `pnpm-lock.yaml` driver
7. Add `yarn.lock` driver
8. Add `csv-driver` for tabular translation sheets
9. Add `xml-driver` for Android `strings.xml`
10. Add `array-set-merge` strategy option for deduplicated string arrays
11. Add `--strategy ours|theirs` fallback CLI option
12. Add Git conflict marker output for unresolved keys
13. Add `install-git-driver` setup subcommand
14. Add JSON key-order preservation mode
15. Add `--dry-run` diff preview flag

## License

[MIT](LICENSE) © TDW-123
