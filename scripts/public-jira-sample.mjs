// Runs the deployed releaseFacts rules on real, public Jira data (Apache Software Foundation Jira).
// Usage: node scripts/public-jira-sample.mjs [PROJECT ...] > docs/public-sample.json
import { releaseFacts } from '../src/facts.js';

const BASE = 'https://issues.apache.org/jira/rest/api/2';
const FIELDS = 'status,priority,issuetype,assignee,resolution';
const projects = process.argv.slice(2).length ? process.argv.slice(2) : ['KAFKA', 'SPARK', 'FLINK', 'HIVE', 'HBASE', 'CASSANDRA', 'SOLR', 'LUCENE', 'CAMEL', 'ARROW', 'IGNITE', 'NIFI', 'ZOOKEEPER', 'HADOOP'];

async function get(path) {
  const r = await fetch(BASE + path, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}

async function issues(versionId) {
  const out = [];
  for (let at = 0; ; at += 100) {
    const page = await get(`/search?jql=${encodeURIComponent(`fixVersion=${versionId}`)}&fields=${FIELDS}&maxResults=100&startAt=${at}`);
    out.push(...page.issues);
    if (at + 100 >= page.total) return out;
  }
}

const now = new Date();
const rows = [];
for (const p of projects) {
  let versions;
  try { versions = await get(`/project/${p}/versions`); } catch (e) { console.error(p, e.message); continue; }
  // The next three unreleased versions in the project order; ASF projects rarely set release dates.
  for (const v of versions.filter((x) => !x.released && !x.archived).slice(0, 3)) {
    const f = releaseFacts(v, await issues(v.id), now);
    rows.push({ project: p, version: v.name, release_date: f.release_date, days_left: f.days_left, total: f.total, open: f.open, verdict: f.verdict, failed: f.checks.filter((c) => !c.ok).map((c) => c.id) });
  }
}
console.log(JSON.stringify({ source: BASE, run_at: now.toISOString(), rows }, null, 1));
