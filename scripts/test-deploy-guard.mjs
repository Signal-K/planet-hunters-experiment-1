// Evaluates the actual checked-in job conditions against synthetic event/ref
// fixtures. No GitHub runner, deployment, customer record, or secret is used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const conditions = [...workflow.matchAll(/^\s{4}if: (.+)$/gm)].map(m => m[1]);
assert.equal(conditions.length, 2, 'guard must cover both deployment jobs');
const sha = '1'.repeat(40), zero = '0'.repeat(40);
const main = 'refs/heads/main', stage = 'refs/heads/cycle/12', old = 'refs/heads/cycle/8', future = 'refs/heads/cycle/13', review = 'refs/heads/review/example';
const evaluate = (github, vars = {}) => conditions.map(expr => Boolean(runInNewContext(expr, {
  github, vars, startsWith: (str, prefix) => String(str).toLowerCase().startsWith(prefix.toLowerCase()),
  format: (str, arg) => str.replace('{0}', arg),
}, { timeout: 100 })));
const push = (ref, event = {}) => ({ event_name: 'push', ref, sha, event: { ref, after: sha, deleted: false, ...event } });
const cases = [
  ['production main push', push(main), {}, [true, false]],
  ['current staging owner push', push(stage), {}, [false, true]],
  ['old cycle push', push(old), {}, [false, false]],
  ['unapproved next cycle', push(future), {}, [false, false]],
  ['explicit rotation', push(future), { LANDNAM_STAGING_BRANCH: 'cycle/13' }, [false, true]],
  ['previous staging after rotation', push(stage), { LANDNAM_STAGING_BRANCH: 'cycle/13' }, [false, false]],
  ['review branch push', push(review), {}, [false, false]],
  ['tag push', push('refs/tags/v1'), {}, [false, false]],
  ['deletion event fallback to main', push(main, { ref: old, deleted: true, after: zero }), {}, [false, false]],
  ['deletion event fallback to staging', push(stage, { ref: old, deleted: true, after: zero }), {}, [false, false]],
  ['deleted main', push(main, { deleted: true, after: zero }), {}, [false, false]],
  ['deleted staging', push(stage, { deleted: true, after: zero }), {}, [false, false]],
  ['mismatched event ref', push(main, { ref: old }), {}, [false, false]],
  ['mismatched SHA', push(main, { after: '2'.repeat(40) }), {}, [false, false]],
  ['zero SHA', { ...push(main, { after: zero }), sha: zero }, {}, [false, false]],
  ['missing push payload', { event_name: 'push', ref: main, sha, event: {} }, {}, [false, false]],
  ['manual from main', { event_name: 'workflow_dispatch', ref: main, sha, event: {} }, {}, [true, false]],
  ['manual from review', { event_name: 'workflow_dispatch', ref: review, sha, event: {} }, {}, [false, false]],
  ['manual from staging', { event_name: 'workflow_dispatch', ref: stage, sha, event: {} }, {}, [false, false]],
  ['pull request', { ...push(main), event_name: 'pull_request' }, {}, [false, false]],
  ['delete event', { ...push(main), event_name: 'delete' }, {}, [false, false]],
  ['review cannot be configured as staging', push(review), { LANDNAM_STAGING_BRANCH: 'review/example' }, [false, false]],
  ['main cannot be configured as staging', push(main), { LANDNAM_STAGING_BRANCH: 'main' }, [true, false]],
];
for (const [name, github, vars, expected] of cases) {
  // Spread cross-context arrays into the current realm before comparing.
  assert.deepEqual([...evaluate(github, vars)], expected, name);
  console.log('PASS', name);
}
console.log(`PASS ${cases.length} deploy-routing cases; no deploy performed`);
