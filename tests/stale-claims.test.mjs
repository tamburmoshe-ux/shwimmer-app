// Static text check: no SQL or report file may claim a driver share above the ride price is allowed
// (PDF section 7 keeps the rule driver_share <= price). Reads files as text only; executes no SQL.
// Run: node stale-claims.test.mjs <file> [file...]
import fs from 'node:fs'; import assert from 'node:assert/strict';
const files = process.argv.slice(2);
assert.ok(files.length, 'give the SQL and report files to check');
const stale = [
  /allow(s|ed|ing)?\b[^.\n]{0,40}\bshare\b[^.\n]{0,30}\b(larger|greater|bigger|above|more)\s+than\b/i,  // "Allows a driver share larger than the price"
  /\bshare\b[^.\n]{0,40}\b((larger|greater|bigger|more)\s+than|above)\b[^.\n]{0,25}\bprice\b[^.,;\n]{0,25}\b(is\s+)?(allowed|permitted|ok)\b/i, // "share above price is allowed"
  /\bshare\b[^.\n]{0,30}\babove\b[^.\n]{0,20}\bprice\b[^.\n]{0,30}\bshows\s+a\s+loss\b/i, // "share above the price ... shows a loss"
  /removes\s+the\s+old\s+rule/i,
  /\bdrop\s+constraint\b[^;\n]*driver_share_not_above_price/i,
];
let n = 0;
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  lines.forEach((l, i) => stale.forEach(re => assert.doesNotMatch(l, re, `${f}:${i + 1} still claims share above price: ${l.trim()}`)));
  n++; console.log('ok', n, f);
}
// self-check: the patterns really catch the old wording, and don't flag the correct wording
assert.match('--  2. Allows a driver share larger than the price (removes the old rule).', stale[0]);
assert.match('A driver share above the price is allowed and shows a loss.', stale[1]);
for (const good of ["Driver share can't be more than the ride price", 'the share-limit test, which showed share above price rejected, equal allowed', 'a driver share can never be more than the ride price']) stale.forEach(re => assert.doesNotMatch(good, re, good));
console.log(`\n${n} files clean of stale "share above price" claims (patterns self-checked; no SQL executed)`);
