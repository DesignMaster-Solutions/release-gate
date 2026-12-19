import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const forgeStub = `
  export const route = (strings, ...values) => strings.reduce((s, p, i) => s + (values[i - 1] ?? '') + p);
  export default { asUser: () => ({ requestJira: (...args) => globalThis.releaseGateJira(...args) }) };
`;
registerHooks({ resolve(specifier, context, next) {
  return specifier === '@forge/api'
    ? { url: 'data:text/javascript,' + encodeURIComponent(forgeStub), shortCircuit: true }
    : next(specifier, context);
} });
const { checkRelease, checkAllReleases } = await import('../src/index.js');

const DONE = { key: 'T-1', fields: { status: { statusCategory: { key: 'done' } }, resolution: { name: 'Fixed' } } };
function serve(versionCount, issues) {
  globalThis.releaseGateJira = async (path) => {
    if (path.endsWith('/myself')) return { ok: true, json: async () => ({ timeZone: 'America/Sao_Paulo' }) };
    if (path.endsWith('/versions')) return { ok: true, json: async () => Array.from({ length: versionCount }, (_, i) => (
      { id: `${i}`, name: `R${i}`, releaseDate: `2099-01-${String(i + 1).padStart(2, '0')}` })) };
    return { ok: true, json: async () => ({ issues }) };
  };
}

test('a version with no issues has nothing to verify: never a green GO', async () => {
  serve(1, []);
  const r = await checkRelease({ projectKey: 'T' });
  assert.equal(r.verdict, 'GO WITH RISKS');
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.id), ['has_issues']);
});

test('11 unreleased versions: the one left out is announced', async () => {
  serve(11, [DONE]);
  const r = await checkAllReleases({ projectKey: 'T' });
  assert.equal(r.releases.length, 10);
  assert.match(r.note ?? '', /Only 10 of 11 unreleased versions/);
});

test('10 unreleased versions fit: no note', async () => {
  serve(10, [DONE]);
  assert.equal((await checkAllReleases({ projectKey: 'T' })).note, undefined);
});
