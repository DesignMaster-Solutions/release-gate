import api, { route } from '@forge/api';
import ResolverModule from '@forge/resolver';

// @forge/resolver is CommonJS with exports.default: an ESM default import gets the whole module object.
const Resolver = ResolverModule.default ?? ResolverModule;
import { releaseFacts, releasesOverview } from './facts.js';

const FIELDS = ['summary', 'status', 'priority', 'issuetype', 'assignee', 'resolution'];

async function jira(path, init) {
  const res = await api.asUser().requestJira(path, init);
  if (!res.ok) throw new Error(`Jira ${res.status}: ${await res.text()}`);
  return res.json();
}

// The asking user's calendar day decides "overdue"; without a readable zone the facts say UTC.
async function userTimeZone() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`);
    const tz = res.ok ? (await res.json())?.timeZone : null;
    return typeof tz === 'string' && tz ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

async function findVersion(projectKey, versionName) {
  const versions = await jira(route`/rest/api/3/project/${projectKey}/versions`);
  if (versionName) {
    const v = versions.find((x) => x.name.toLowerCase() === versionName.toLowerCase());
    if (!v) throw new Error(`Version "${versionName}" not found in ${projectKey}. Known: ${versions.map((x) => x.name).join(', ')}`);
    return v;
  }
  // No name given: the next unreleased version by release date.
  const next = versions.filter((x) => !x.released && !x.archived)
    .sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'))[0];
  if (!next) throw new Error(`${projectKey} has no unreleased version.`);
  return next;
}

async function versionIssues(versionId) {
  const issues = [];
  let nextPageToken;
  do {
    const page = await jira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql: `fixVersion = ${versionId}`, fields: FIELDS, maxResults: 100, nextPageToken }),
    });
    issues.push(...page.issues);
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < 1000); // shortcut: caps at 1000 issues, page further if a real release is bigger
  if (nextPageToken) {
    throw new Error(`Release check incomplete: only ${issues.length} issues were read for version ID ${versionId}; more issues remain. No verdict or totals are available. Review the full version in Jira before deciding whether to release.`);
  }
  return issues;
}

export async function checkRelease(payload) {
  const projectKey = (payload.projectKey ?? payload.context?.jira?.projectKey ?? '').toUpperCase();
  if (!projectKey) return { error: 'Ask the user for the Jira project key.' };
  try {
    const version = await findVersion(projectKey, payload.versionName);
    const facts = releaseFacts(version, await versionIssues(version.id), new Date(Date.now()), await userTimeZone());
    return { project: projectKey, ...facts };
  } catch (e) {
    return { error: e.message };
  }
}

// shortcut: first 10 unreleased versions by date; a project with more gets the nearest 10
export async function checkAllReleases(payload) {
  const projectKey = (payload.projectKey ?? payload.context?.jira?.projectKey ?? '').toUpperCase();
  if (!projectKey) return { error: 'Ask the user for the Jira project key.' };
  try {
    const versions = (await jira(route`/rest/api/3/project/${projectKey}/versions`))
      .filter((v) => !v.released && !v.archived)
      .sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'))
      .slice(0, 10);
    if (versions.length === 0) return { error: `${projectKey} has no unreleased version.` };
    const entries = [];
    for (const version of versions) entries.push({ version, issues: await versionIssues(version.id) });
    return { project: projectKey, ...releasesOverview(entries, new Date(Date.now()), await userTimeZone()) };
  } catch (e) {
    return { error: e.message };
  }
}

// Project page (UI Kit): the same overview, for the project the page is opened in.
const resolver = new Resolver();
resolver.define('overview', ({ context }) => checkAllReleases({ projectKey: context.extension?.project?.key }));
export const handler = resolver.getDefinitions();
