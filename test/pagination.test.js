import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Stub the network only: execute the real action and deterministic rules.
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

function serve(total, { failPage = -1, pageSizes = [] } = {}) {
  let calls = 0;
  let read = 0;
  const tokens = [];
  globalThis.releaseGateJira = async (path, init) => {
    if (path.endsWith('/versions')) return { ok: true, json: async () => [
      { id: '123', name: 'Large release', releaseDate: '2099-01-01' },
    ] };
    const request = JSON.parse(init.body);
    assert.equal(request.nextPageToken, calls === 0 ? undefined : `page-${calls}`);
    tokens.push(request.nextPageToken);
    const offset = read;
    calls++;
    if (calls === failPage) return { ok: false, status: 503, text: async () => 'Unavailable' };
    assert.equal(request.maxResults, 100);
    assert.equal(request.jql, 'fixVersion = 123');
    const issues = Array.from({ length: Math.min(pageSizes[calls - 1] ?? 100, total - offset) }, (_, i) => ({
      key: `TEST-${offset + i + 1}`,
      fields: { status: { statusCategory: { key: 'done' } }, resolution: { name: 'Fixed' } },
    }));
    read += issues.length;
    // Deliberately injected hidden blocker, not a claim about Apache's current data.
    if (total > 1000 && offset + issues.length === total) {
      issues.at(-1).fields = { status: { statusCategory: { key: 'new' } }, priority: { name: 'Critical' } };
    }
    const nextPageToken = offset + issues.length < total ? `page-${calls}` : undefined;
    return { ok: true, json: async () => ({ issues, nextPageToken }) };
  };
  return () => ({ calls, tokens });
}

for (const count of [999, 1000]) {
  test(`all ${count} issues fit: a complete release still gets GO`, async () => {
    const stats = serve(count);
    const result = await checkRelease({ projectKey: 'TEST', versionName: 'Large release' });
    assert.equal(result.verdict, 'GO');
    assert.equal(result.total, count);
    assert.equal(result.error, undefined);
    assert.equal(stats().calls, 10);
    assert.deepEqual(stats().tokens, [undefined, ...Array.from({ length: 9 }, (_, i) => `page-${i + 1}`)]);
  });
}

for (const action of [checkRelease, checkAllReleases]) {
  test(`${action.name}: unread blocker after issue 1000 cannot yield a verdict`, async () => {
    const stats = serve(1001);
    const result = await action({ projectKey: 'TEST', versionName: 'Large release' });
    console.log(JSON.stringify({ action: action.name, result }));
    assert.match(result.error ?? '', /incomplete.*1000.*123/i);
    for (const key of ['verdict', 'total', 'releases', 'summary']) assert.equal(result[key], undefined);
    assert.equal(stats().calls, 10);
  });
}

test('a second-page HTTP failure does not produce a partial verdict', async () => {
  serve(150, { failPage: 2 });
  const result = await checkRelease({ projectKey: 'TEST', versionName: 'Large release' });
  assert.match(result.error, /503/);
  assert.equal(result.verdict, undefined);
});

test('short pages cannot bypass the cap when the count crosses 1000', async () => {
  const stats = serve(1200, { pageSizes: Array(11).fill(90) });
  const result = await checkRelease({ projectKey: 'TEST', versionName: 'Large release' });
  assert.match(result.error ?? '', /incomplete.*1090.*123/i);
  assert.equal(result.verdict, undefined);
  assert.equal(stats().calls, 12);
});
