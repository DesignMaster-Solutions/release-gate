# A release owner must not get GO from an incomplete read

For a release owner checking whether to ship, an unread Critical issue can change
the decision. Release Gate previously stopped after 1000 issues and still computed
the verdict. The installed Marketplace action appended a warning; the public demo
source did not. A warning did not remove the partial GO or the overview's GO count.

## Before and after (December 11, 2026)

The regression stubs only the Jira transport and executes the actual action and
rules. It supplies ten pages of 100 completed issues with a release date in 2099,
and a continuation token for an eleventh page containing a synthetic Critical issue.
This is a deliberately injected counterexample, not an observation of an Apache release.

| Input | Before | After |
|---|---|---|
| 1000 completed issues, more pages remain | Partial GO; production adds a warning | Error; no verdict or totals |
| Overview containing that version | Partial release table and GO summary | Error; no table or summary |
| Exactly 1000 issues, no next page | GO, total 1000 | GO, total 1000 |
| 999 issues, no next page | GO, total 999 | GO, total 999 |
| HTTP 503 on page two | Error | Error; no partial verdict |
| Eleven pages of 90, then 100, with more remaining | Partial result | Stops at 1090 with an error |

The error names the number actually read and the version ID, and tells the release
owner to review the full version in Jira before deciding. The existing ten-version
overview limit and its disclosure remain unchanged. This change does not increase
request count or issue cap.

## Why this boundary matters beyond the fixture

On December 11, the public Apache Jira search for Spark 4.4.0 (version `12357380`)
reported **1301 issues**, above the app's cap. The read-only source is
[the Jira search](https://issues.apache.org/jira/rest/api/2/search?jql=fixVersion%3D12357380&maxResults=1&fields=status).
The same day's open-issue query returned only SPARK-58794 (Major). This differs from
the December 10 snapshot's 1275 issues and Critical SPARK-62332. Historical counts
are dated observations; this report does not claim the old Critical issue remains open.

Apache uses Jira's REST v2 search, while the installed app reads Cloud's enhanced
v3 search. The real sample establishes scale only. Pagination and the hidden blocker
are tested with stubbed Cloud responses, not by installing Release Gate on Apache's Jira.

## Reproduce

```sh
npm ci
node --test test/pagination.test.js
npm test
```

The same six boundary cases are present in the deployable Marketplace source and
this public demo. The production suite passes 34 tests and
the public suite passes 16. The new tests first failed in both action paths before
the guard was added. A complete page of 1000 must continue to pass: a simple
`issues.length >= 1000` refusal would be incorrect.

### Mutation check

Mewt 4.0.0 generated 130 candidates for the production action. I selected 11 at the
pagination loop and error guard. Initially the tests detected eight; two survived
and one timed out. Adding the uneven-page case and verifying continuation tokens
made all **11 selected mutations fail assertions**, with no survivor or timeout.
Negating the guard and changing the budget to 1001 were also tested separately and
detected. This is not a result for the other 119 generated candidates.
[Per-mutant outcomes and production-source hash](pagination-mutations.json).

## Scope and limits

- This prevents an action from declaring a partially read version ready; it does
  not fetch the next page after the 1000-issue budget is reached. A short page can
  make the last batch cross that budget; the error reports the actual count read.
- Error responses intentionally contain no verdict, totals, release table or summary.
- The Rovo prompt says to repeat the error without inventing a verdict or counts.
  A fresh 1001-issue conversation with the hosted model was not run.
- The Marketplace app and the public demo have different app IDs. Only each app's
  own manifest is used to deploy it. Their complete sources are not byte-identical.
- No customer, mentor, production incident or money saved is claimed by this test.

This supports the Codegeist requirement that the submitted app function consistently
as described, and its implementation-quality criterion. Submission:
[Release Gate](https://devpost.com/software/release-gate-t5g02n).
[Official 2026 rules](https://codegeist2026.devpost.com/rules).
