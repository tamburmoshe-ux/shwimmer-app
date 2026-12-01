// Static check of the SQL review file. Reads it as text only. Executes NO SQL and connects to nothing.
// Run: node sql-static.test.mjs [path-to-sql]
import fs from 'node:fs'; import assert from 'node:assert/strict';
const file = process.argv[2] || '/tmp/sql/v2.sql';
const raw = fs.readFileSync(file, 'utf8');
const sql = raw.split('\n').map(l => l.replace(/--.*$/, '')).join('\n').toLowerCase(); // comments removed
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('never drops the driver-share <= price constraint', () => assert.doesNotMatch(sql, /drop\s+constraint[^;]*driver_share_not_above_price/));
t('no DROP CONSTRAINT of any kind', () => assert.doesNotMatch(sql, /drop\s+constraint/));
t('enforces driver_share <= price (re-adds it only if missing)', () => {
  assert.match(sql, /add\s+constraint\s+driver_share_not_above_price\s+check\s*\(\s*driver_share\s*<=\s*price\s*\)/);
  assert.match(sql, /if\s+not\s+exists[\s\S]{0,200}driver_share_not_above_price/);
});
t('no DROP TABLE / DROP COLUMN / DELETE / TRUNCATE', () => assert.doesNotMatch(sql, /\bdrop\s+(table|column)\b|\bdelete\s+from\b|\btruncate\b/));
t('driver finish adds client outlay to driver pay (driver_expenses from p_paid)', () => assert.match(sql, /driver_expenses\s*=\s*case\s+when\s+p_paid\s*>\s*0[\s\S]{0,120}greatest\(coalesce\(driver_expenses,\s*0\),\s*round\(p_paid,\s*2\)\)/));
t('link closes only on Finish: token cleared there, no time-based expiry', () => {
  assert.match(sql, /driver_finish_log[\s\S]*driver_token\s*=\s*null[\s\S]*driver_finished_at\s+is\s+null/);
  assert.doesNotMatch(sql, /interval\s*'|expires_at|now\(\)\s*[<>-]/);
});
t('header says it is for review and not run', () => assert.match(raw, /FOR REVIEW ONLY|for review/i));
console.log(`\n${n} static SQL checks passed (no SQL executed)`);
