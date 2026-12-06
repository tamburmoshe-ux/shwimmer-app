// The version inside index.html must match version.json, or phones would keep offering the same update.
// Run: node version.test.mjs
import fs from 'fs';
const dir = new URL('..', import.meta.url).pathname;
const html = fs.readFileSync(dir + 'index.html', 'utf8'), v = JSON.parse(fs.readFileSync(dir + 'version.json', 'utf8'));
const m = html.match(/const APP_VERSION = '([\d.]+)'/);
const ok = m && m[1] === v.version && Array.isArray(v.notes);
console.log(ok ? 'ok  ' : 'FAIL', 'APP_VERSION', m && m[1], '= version.json', v.version);
process.exit(ok ? 0 : 1);
