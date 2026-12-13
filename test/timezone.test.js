import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Stub the network only: the real actions decide what to say when the profile zone is unreadable.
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

function serve(myself) {
  globalThis.releaseGateJira = async (path) => {
    if (path.endsWith('/myself')) return myself();
    if (path.endsWith('/versions')) return { ok: true, json: async () => [{ id: '1', name: 'R1', releaseDate: '2099-01-01' }] };
    return { ok: true, json: async () => ({ issues: [] }) };
  };
}

for (const action of [checkRelease, checkAllReleases]) {
  test(`${action.name}: a refused profile read says the zone is a UTC fallback`, async () => {
    serve(() => ({ ok: false, status: 403, text: async () => 'scope read:jira-user not granted' }));
    const result = await action({ projectKey: 'TEST', versionName: 'R1' });
    assert.equal(result.time_zone ?? result.releases?.[0]?.time_zone, 'UTC');
    assert.match(result.time_zone_note, /Jira 403/);
  });

  test(`${action.name}: a readable profile zone carries no fallback note`, async () => {
    serve(() => ({ ok: true, json: async () => ({ timeZone: 'America/Sao_Paulo' }) }));
    const result = await action({ projectKey: 'TEST', versionName: 'R1' });
    assert.equal(result.time_zone_note, undefined);
  });
}
