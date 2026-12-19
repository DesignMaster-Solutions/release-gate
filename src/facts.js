// Deterministic release-readiness facts. The Rovo model explains these; it never invents them.

const DAY = 86_400_000;

// Today as a UTC-midnight timestamp of the user's calendar day; an unknown zone falls back to UTC (reported in time_zone).
function localDay(now, timeZone) {
  let zone = 'UTC';
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    zone = timeZone;
  } catch {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  }
  const [y, m, d] = fmt.format(now).split('-').map(Number);
  return { zone, currentDay: Date.UTC(y, m - 1, d) };
}

function category(issue) {
  return issue.fields?.status?.statusCategory?.key ?? 'undefined'; // new | indeterminate | done
}

function key(issue) {
  return issue.key;
}

/**
 * @param {{name: string, releaseDate?: string, released?: boolean}} version
 * @param {Array<object>} issues Jira issues with fields: status, priority, issuetype, assignee, resolution, labels
 * @param {Date} now
 * @param {string} timeZone IANA zone of the user asking; "today" is their calendar day
 */
export function releaseFacts(version, issues, now = new Date(), timeZone = 'UTC') {
  const open = issues.filter((i) => category(i) !== 'done');
  const isBug = (i) => (i.fields?.issuetype?.name ?? '').toLowerCase() === 'bug';
  const isBlocker = (i) => ['highest', 'blocker', 'critical'].includes((i.fields?.priority?.name ?? '').toLowerCase());
  // Calendar days between two dates; ceil() against 23:59 called a release due yesterday "due today".
  const releaseDate = version.releaseDate ? new Date(`${version.releaseDate}T00:00:00Z`) : null;
  const { zone, currentDay: today } = localDay(now, timeZone);

  const daysLeft = releaseDate ? Math.round((releaseDate - today) / DAY) : null;

  const checks = [
    {
      id: 'no_open_blockers',
      ok: !open.some(isBlocker),
      evidence: open.filter(isBlocker).map(key),
      rule: 'No unfinished issue with priority Highest/Blocker/Critical.',
    },
    {
      id: 'no_open_bugs',
      ok: !open.some(isBug),
      evidence: open.filter(isBug).map(key),
      rule: 'No unfinished Bug in the release.',
    },
    {
      id: 'open_work_has_owner',
      ok: open.every((i) => i.fields?.assignee),
      evidence: open.filter((i) => !i.fields?.assignee).map(key),
      rule: 'Every unfinished issue has an assignee.',
    },
    {
      id: 'done_has_resolution',
      ok: issues.filter((i) => category(i) === 'done').every((i) => i.fields?.resolution),
      evidence: issues.filter((i) => category(i) === 'done' && !i.fields?.resolution).map(key),
      rule: 'Issues in a Done status carry a resolution (otherwise reports count them as open).',
    },
    {
      id: 'has_issues',
      ok: issues.length > 0,
      evidence: [],
      rule: 'The version has issues (an empty version has nothing to verify, so it cannot be a green GO).',
    },
    {
      id: 'has_release_date',
      ok: Boolean(releaseDate),
      evidence: [],
      rule: 'The version has a release date.',
    },
    {
      id: 'not_overdue',
      ok: daysLeft === null || daysLeft >= 0 || open.length === 0,
      evidence: daysLeft !== null && daysLeft < 0 ? open.map(key) : [],
      rule: 'The release date has not passed while work is still open.',
    },
  ];

  const failed = checks.filter((c) => !c.ok);
  const hardFail = failed.some((c) => ['no_open_blockers', 'not_overdue'].includes(c.id));
  return {
    version: version.name,
    released: Boolean(version.released),
    release_date: version.releaseDate ?? null,
    days_left: daysLeft,
    time_zone: zone,
    total: issues.length,
    open: open.length,
    done: issues.length - open.length,
    verdict: failed.length === 0 ? 'GO' : hardFail ? 'NO-GO' : 'GO WITH RISKS',
    checks,
  };
}

/** Every unreleased version at once: nearest release date first, undated last, with verdict totals. */
export function releasesOverview(entries, now = new Date(), timeZone = 'UTC') {
  const releases = entries
    .map(({ version, issues }) => releaseFacts(version, issues, now, timeZone))
    .sort((a, b) => (a.release_date ?? '9999').localeCompare(b.release_date ?? '9999'));
  const count = (v) => releases.filter((r) => r.verdict === v).length;
  return { releases, summary: { go: count('GO'), go_with_risks: count('GO WITH RISKS'), no_go: count('NO-GO') } };
}
