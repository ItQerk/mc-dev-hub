// Prints the CHANGELOG.md section of one version (used for the GitHub release description).
import { readFileSync } from 'node:fs';

const version = process.argv[2];
if (!version) { console.error('Usage: node scripts/release-notes.mjs <version>'); process.exit(1); }
const text = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n');
const start = text.indexOf(`## [${version}]`);
if (start < 0) { console.error(`No entry for ${version} in CHANGELOG.md`); process.exit(1); }
const bodyStart = text.indexOf('\n', start) + 1;
const next = text.indexOf('\n## [', bodyStart);
process.stdout.write(text.slice(bodyStart, next < 0 ? text.length : next).trim() + '\n');
