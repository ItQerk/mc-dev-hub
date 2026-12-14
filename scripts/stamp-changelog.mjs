// Runs from the npm "preversion" (--check) and "version" scripts.
// Moves the entries under "## [Unreleased]" into a new "## [x.y.z] - date" section.
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'CHANGELOG.md';
const check = process.argv.includes('--check');
const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const start = text.indexOf('## [Unreleased]');
if (start < 0) { console.error(`${file} has no "## [Unreleased]" section.`); process.exit(1); }
const bodyStart = text.indexOf('\n', start) + 1;
const next = text.indexOf('\n## [', bodyStart);
const bodyEnd = next < 0 ? text.length : next + 1;
const body = text.slice(bodyStart, bodyEnd).trim();

if (!/^[-*]\s+\S/m.test(body)) {
  console.error(`Nothing to release: add entries under "## [Unreleased]" in ${file} first.`);
  process.exit(1);
}
if (check) process.exit(0);

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
if (text.includes(`## [${version}]`)) { console.log(`${file} already has ${version}`); process.exit(0); }
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; // local date, not UTC
const out = text.slice(0, start) + `## [Unreleased]\n\n## [${version}] - ${date}\n\n${body}\n\n` + text.slice(bodyEnd);
writeFileSync(file, out.replace(/\n{3,}/g, '\n\n'));
console.log(`${file}: stamped ${version} (${date})`);
