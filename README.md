# Release Gate for Jira

A Rovo agent that answers one question for a team about to ship: **can this release go live?**

The agent never counts issues itself. The `check-release` action reads the version and its issues
from Jira and runs fixed rules; the model only explains the result and suggests the smallest next step.
Same issue keys in, same verdict out.

**December 11 reliability fix:** a release owner no longer gets a partial GO when
Jira still has unread pages. [Before/after, six regression cases and mutation results](docs/incomplete-release-check.md).

**December 13 date fix:** a release manager in São Paulo checking at 22:00 on release day, or one in
San Francisco at 17:00, was told the release was already overdue (NO-GO), because "today" was the UTC
date. "Today" is now the calendar day of the Jira user who asks (their Jira profile time zone, read with
`read:jira-user`); the result carries `time_zone`, and an unreadable zone falls back to UTC and says so.
Before the fix, the regression test for both cases failed; after, 18/18 tests pass.

**December 19 fix:** a version with no issues came back as a green **GO** in this app; it now fails `has_issues`
and reads **GO WITH RISKS**, the same rule the Marketplace app already had. A project with more than ten unreleased
versions is told how many were checked, in Rovo and on the project page. Both cases are in
`test/empty-and-omitted.test.js` and failed before the fix.

**On the Atlassian Marketplace** (free, approved November 13, 2026):
https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira

## First result in Jira

You need a Jira Cloud site with Rovo available, permission to read the project, and a version
with issues assigned through **Fix versions**. Installation requires an administrator.

1. Open the [Marketplace listing](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira),
   choose **Get it now**, and select your Jira site. If already installed, continue in Jira.
2. Open the project, choose **Ask Rovo**, then open the agent selector next to **Rovo**.
   Search for **Release Gate** and select it. Asking the default Rovo agent is not the same step.
3. Send `Check release readiness for project SHOP, version 1.0. Show the verdict, failed checks and issue keys.`
   Replace `SHOP` and `1.0` with your project key and exact version name.
4. Read the verdict. A failed check that names work lists the issue keys. An empty version
   and a missing release date fail with no keys. A passed date fails only while work is open.
   Open the named issues, address the underlying work in Jira, then ask again. Release Gate
   reads data; it does not change issues, move release dates, or release a version for you.

No terminal, API token, seed script, or Forge registration is needed to use the installed app.
The development instructions further down are for people building the app.

## Run on real public Jira data (December 10, 2026)

Our demo site is ours. To see what the same rules say about work we did not create, we ran
`releaseFacts`, the function the deployed `check-release` action uses, on the public Jira of the
Apache Software Foundation: the next three unreleased versions of 14 projects (Kafka, Spark, Flink,
Hive, HBase, Cassandra, Solr, Lucene, Camel, Arrow, Ignite, NiFi, ZooKeeper, Hadoop).
Command: `node scripts/public-jira-sample.mjs > docs/public-sample.json` (read-only REST, no login).

| Measured on December 10, 2026 | Value |
|---|---|
| Versions / issues read | **42 / 5,001** (648 still open) |
| Verdicts | **4 NO-GO**, 38 GO WITH RISKS, 0 GO |
| Failed checks | open work without owner in 17 versions, open bugs in 12, open Blocker/Critical in 4 |

The clearest catch is **Spark 4.4.0**: 1,275 issues, 1,273 done, and the two still open are
[SPARK-62332](https://issues.apache.org/jira/browse/SPARK-62332), a **Critical bug with no assignee**,
and SPARK-58794, a reopened task. A dashboard showing 99.8% done reads as ready; the gate says
NO-GO and names the one issue to look at.

Limits, stated plainly: ASF projects schedule releases by vote and leave Jira release dates empty,
so the release-date check fails in all 42 versions and no version can reach GO; several of the
"next" versions are old placeholders nobody plans to ship. This shows the rules on real data at
scale. It is not a claim about how the ASF releases software.

## Worked example: why the same demo now says NO-GO

On **November 18, 2026**, we ran the prompt above in our QA Jira site with the installed
Release Gate agent. This is a real QA result, not a customer testimonial or a promise that
your project will return the same verdict.

| Input or result | Observed value |
|---|---|
| Project / version | `SHOP` / `1.0` |
| Verdict | **NO-GO** |
| Open / done | **2 / 2** |
| Release date | **November 12, 2026**, confirmed in Jira |
| No open bugs | Failed: `SHOP-3`, Shipping quote rounds cents wrong for PR |
| Open work has owner | Failed: `SHOP-4`, Write release notes for 1.0 |
| Not overdue | Failed: `SHOP-4`, `SHOP-3` |

The earlier walkthrough video below shows **GO WITH RISKS** for 1.0. The release date has since passed
while those two issues remain open, so the overdue rule now makes it **NO-GO**. A changing
verdict is expected when dates or Jira data change; the video is a dated demonstration.

On November 19, we found why these values differed: the Forge source still rounded the remaining hours to the end of the release date, while the public guide repository had already switched to UTC calendar days. The deployable source now uses UTC date boundaries. For this same QA input, the action returns **-6** on November 18; a release due today is **0**, and becomes overdue on the next UTC date. Focused regression tests cover these boundaries. This corrects the deterministic action result; a post-deploy Rovo interaction remains unverified.

### Same issues on 20 November 2026

The live SHOP 1.0 issues were read again from Jira on 20 November 2026 and passed through `releaseFacts`, the function the deployed `check-release` action uses to decide the verdict. Nothing in the version had changed: release date 12 November 2026, SHOP-1 and SHOP-2 done, SHOP-3 an open bug, SHOP-4 an open task with no assignee.

| Input or result | Observed value |
|---|---|
| Project / version | `SHOP` / `1.0` |
| Verdict | **NO-GO** |
| Days left | **-8** |
| Open / done | **2 / 2** |
| No open bugs | Failed: `SHOP-3`, Shipping quote rounds cents wrong for PR |
| Open work has owner | Failed: `SHOP-4`, Write release notes for 1.0 |
| Not overdue | Failed: `SHOP-4`, `SHOP-3` |

18 November was -6 for this release date. 20 November is -8. The function counts UTC calendar dates, so two later dates are two days further overdue. A release due on the day of the check is still 0. This run called the function with that Jira payload. A new Rovo chat was not opened.

The useful next steps are to resolve the bug and assign the release-notes task. The team
also needs to finish the remaining work or agree on a realistic new release date in Jira.
Assigning the task alone does not clear the bug or the overdue check. Merely moving the
date does not complete the work. Ask again after the actual changes; this example does
not claim those fixes were performed.

### A passed date after the work is finished

The table above is NO-GO because SHOP-3 and SHOP-4 are still open. The date by itself does not keep that verdict. The same release date and the same check time, with all four issues Done and each carrying a resolution, is what `releaseFacts` returns:

| Input or result | Observed value |
|---|---|
| Project / version | `SHOP` / `1.0` |
| Release date | **November 12, 2026** |
| Check time | **20 November 2026, 05:47 UTC** |
| Days left | **-8** |
| Open / done | **0 / 4** |
| Verdict | **GO** |
| Not overdue | Passed. No issue key is listed. |

An empty version with that same date is **GO WITH RISKS**. The empty-version check fails and lists no keys. A missing release date fails the same way. Only the checks that point at work name issue keys. This run called the function. A new Rovo chat was not opened.

### Every upcoming release on 21 November 2026

The public listing highlight "Every upcoming release in one table" shows the SHOP overview measured at 21 November 2026, 05:40 UTC. Nearest release date first. Only the checks that failed are on the table.

![SHOP overview on 21 November 2026. Version 1.1 lists no_open_blockers because SHOP-5 is Highest. Version 1.0 omits that check because SHOP-3 is Medium.](docs/highlight-2-overview.jpg)

| Version | Release date | Days left | Verdict | Failed checks |
|---|---|---|---|---|
| 1.1 | 26 October 2026 | -26 | NO-GO | `no_open_blockers` SHOP-5; `no_open_bugs` SHOP-5; `open_work_has_owner` SHOP-5; `not_overdue` SHOP-6, SHOP-5 |
| 1.0 | 12 November 2026 | -9 | NO-GO | `no_open_bugs` SHOP-3; `open_work_has_owner` SHOP-4; `not_overdue` SHOP-4, SHOP-3 |

Version 1.0 omits `no_open_blockers` because SHOP-3 is Medium. Version 1.1 lists it because SHOP-5 is Highest and still open. Passed checks stay off the table. Days left were UTC calendar days in these runs; since December 13 they use the time zone of the user asking.

This called `releasesOverview` with the live Jira payload, in source commit `9134e0d`. A new Rovo chat was not opened. Production received that build on 21 November 2026 at 01:48 (Forge job `64cfed92056f`). The public listing version is still 2.0.0.

[Install Release Gate free and check your own version](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).

### Highlights 1 and 3 on 21 November 2026

The public highlights "Checks that name work list the keys" and "Read-only and Runs on Atlassian" show this same SHOP run. The pictures are the function output at 21 November 2026, 05:40 UTC. A new Rovo chat was not opened.

Next unreleased version is 1.1. Release date 26 October 2026, 26 days past, verdict NO-GO. Failed checks: `no_open_blockers` SHOP-5; `no_open_bugs` SHOP-5; `open_work_has_owner` SHOP-5; `not_overdue` SHOP-6, SHOP-5.

Version 1.0, release date 12 November 2026, 9 days past, verdict NO-GO. Failed checks: `no_open_bugs` SHOP-3; `open_work_has_owner` SHOP-4; `not_overdue` SHOP-4, SHOP-3. SHOP-3 is Medium, so `no_open_blockers` stays off that list.

The third highlight places the manifest scope `read:jira-work` beside the 1.0 card. The same issues produce the same verdict.

![SHOP on 21 November 2026, 05:40 UTC. Version 1.1 and version 1.0 are both NO-GO. SHOP-3 is Medium, so no_open_blockers stays off the 1.0 card.](docs/highlight-1-shop-21nov.jpg)

![The manifest asks only for read:jira-work. Version 1.0 on 21 November 2026 is NO-GO, nine days past, while SHOP-3 and SHOP-4 are still open.](docs/highlight-3-shop-21nov.jpg)

The listing files are `ff9d007a-0916-4fbf-9877-18763899222d` and `cba52d37-7766-4f7a-8384-e17dbcdb6718`. Highlight 2 stays `e4b93ec8-84bc-4e84-b5f5-4b91a899a5ea`. The older video further down still shows GO WITH RISKS for 1.0. Those frames are from before the release date passed.

[Install Release Gate free and check your own version](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).

### A High bug is not listed as a blocker

High is not Highest, Blocker or Critical, so `no_open_blockers` stays off `failed` for a High bug. The 1.1 row above is the live case: SHOP-5 is Highest. The input below is a separate function example.

`releaseFacts` returns `failed` with only the checks that are not ok. The Rovo prompt copies that list. When `issues` is empty, it says no issue key and does not invent one.

Input passed to the function: version `1.0`, release date 12 November 2026, check time 20 November 2026 05:47 UTC, one unfinished Bug `SHOP-3` at priority High, with an assignee.

| Field | Value |
|---|---|
| Verdict | **NO-GO** |
| Days left | **-8** |
| `failed` | `no_open_bugs`, issues `SHOP-3`. `not_overdue`, issues `SHOP-3`. |
| `no_open_blockers` | Not in `failed`. |

An empty version `9.0` with release date 1 December 2026, checked 10 November 2026 12:00 UTC, is **GO WITH RISKS**. `failed` is only `has_issues`, and `issues` is `[]`. `no_open_blockers` is not listed. The sentence on each row is in [When a failed check names its rule](#when-a-failed-check-names-its-rule).

This called the function in source commit `9134e0d`. A new Rovo chat was not opened. The production environment that a Marketplace install runs received this build on 21 November 2026 at 01:48 (Forge job `64cfed92056f`). The public listing version is still 2.0.0. The public highlight is the 21 November overview above.

### If your first check does not match

- **Agent missing:** confirm the app is installed on the same Jira site and that Rovo is available;
  ask the site administrator to check access. Do not register a new Forge app.
- **No project key:** there is no verdict. See
  [When the question has no project key](#when-the-question-has-no-project-key).
  A blank key is the same sentence. A key in any letter case is not.
- **Project not found or no permission:** these are different sentences. See
  [When Jira refuses the project](#when-jira-refuses-the-project). A 404 asks you to check the key.
  A 401 or 403 does not.
- **Version not found:** the sentence lists the names Jira returned. See
  [When the version name is not in the project](#when-the-version-name-is-not-in-the-project).
  With no name, the app chooses the next unreleased,
  non-archived version by release date; name the version explicitly when comparing results.
- **Zero issues:** check the issues' **Fix versions** field. An empty version is **GO WITH RISKS**,
  not a verified green release. That check lists no issue keys.
- **The date has passed and the verdict is GO:** every issue in the version is done. The overdue
  check fails only while work is open. Days left can stay negative on a GO.
- **An overview omits your version, or the answer says the read stopped:** see
  [When the read stops at 1000 issues](#when-the-read-stops-at-1000-issues).
  The overview stops at ten unreleased versions. One version stops at 1000 issues.
  Those are two different sentences.

**GO** means the listed checks passed for the data read. It is not a deployment approval,
security review, or guarantee that all work is complete: owned, non-blocking open tasks can
still pass these checks.

| Check | Rule | Effect |
|---|---|---|
| `no_open_blockers` | No unfinished Highest/Blocker/Critical issue | NO-GO |
| `not_overdue` | Release date not passed while work is open | NO-GO |
| `no_open_bugs` | No unfinished Bug | risk |
| `open_work_has_owner` | Every unfinished issue has an assignee | risk |
| `done_has_resolution` | Done issues carry a resolution | risk |
| `has_issues` | The version has at least one issue | risk |
| `has_release_date` | The version has a release date | risk |

The Rule column is a short name. The sentence copied into the answer is in [When a failed check names its rule](#when-a-failed-check-names-its-rule).

Runs on Atlassian: no external egress, no storage outside Jira, read-only scopes.

## When the question has no project key

[Install Release Gate for Jira](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).
Both checks need a project key before they read Jira. With no key, there is no verdict and no issue list.

**Input:** you ask whether a release can go live and you do not name a project key. A blank key, or a key that is not text, is the same input.

**Result:** `Ask the user for the Jira project key.`

That sentence is the whole answer. One version and every upcoming release return it. Name the key, such as `SHOP`, and ask again. A key in any letter case is read as uppercase, so `shop` is `SHOP` and is not this sentence. When the call sends no `projectKey` and the Jira context already has one, that context key is used. A blank `projectKey` is not replaced by the context.

The production checks are `checkRelease` and `checkAllReleases` in source `9134e0d`. They return before any Jira read. This was not a new Rovo chat.

## When Jira refuses the project

[Install Release Gate for Jira](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).
The check reads versions with your Jira permission. A refused read does not show Jira's JSON.
It shows one of the sentences below. A wrong key and a missing permission are not the same next step.

**Input:** the project key you asked about, and the HTTP status Jira returned for that read.

| Status | What you see | What to do |
|---|---|---|
| 404 | Jira project "ZZZ" was not found, or you cannot see it. Check the project key. | Use the key, such as `SHOP`, not the project name. |
| 401 or 403 | You have no permission to read project "ZZZ" in Jira. | The key can be right. You need permission to read that project's issues. Another key does not fix this. |
| Any other status, for example 500 | Jira returned an error (500). Try again in a moment. | Wait and ask again. This is not a wrong key and not a missing permission. |

Replace `ZZZ` with the key you sent. The number in the third sentence is the status Jira returned.

**Input:** the project exists, you do not name a version, and every version is released or archived.
**Result:** `SHOP has no unreleased version.` Name a version when you want a released one checked.

On 22 November 2026 a read of versions for the key `NOSUCH` returned HTTP 404. A read of versions for `SHOP` returned HTTP 200, so that key is not the 404 sentence. A 401 and a 403 were not produced on that site. Those two statuses are the second sentence in the production check (`jiraErrorMessage`, source `9134e0d`). This was not a new Rovo chat.

## When the version name is not in the project

[Install Release Gate for Jira](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).
If you name a version and that name is not in the project, the check does not show Jira's JSON.
It shows one sentence, and that sentence lists the version names Jira returned.

**Input:** project key `SHOP`, version name `9.9`.

**Result:** `Version "9.9" not found in SHOP. Known: 1.0, 1.1`

The name in quotes is the name you sent. The key is the project key in uppercase. The list after `Known:` is every version name Jira returned for that project, in that order. A released or archived name is included when Jira returns it. Letter case does not matter: `1.0` is found and this sentence is not shown.

On 22 November 2026 a read of versions for `SHOP` returned two names, both unreleased: `1.0` (release date 2026-11-12) and `1.1` (release date 2026-10-26). Asking for `9.9` is the sentence above. The production check is `findVersion` in source `9134e0d`. This was not a new Rovo chat.

## When the read stops at 1000 issues

[Install Release Gate for Jira](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).
For a release owner, a green answer based on only part of the version can hide unfinished work.
One version check reads pages until it reaches a 1000-issue budget. Since December 11, 2026, if another
page remains, it returns an error **without a verdict or totals**. Previously the
installed action could return a partial GO alongside a warning.

**Input:** a version whose issue search still has a next page after 1000 issues.

**Result (example version ID 123):** `Release check incomplete: only 1000 issues were read for version ID 123; more issues remain. No verdict or totals are available. Review the full version in Jira before deciding whether to release.`

Exactly 1000 issues with no next page still receive the normal verdict. The same
regression covers 999 issues, a hidden synthetic blocker at issue 1001, and a
second-page HTTP failure. [Reproduction, public data and limits](docs/incomplete-release-check.md).

An overview returns that error if any checked version is incomplete; it does not
return a partial release table or summary. A project with more than ten unreleased
versions still gets a separate note when all ten checked versions were read completely.

**Input:** 11 unreleased versions, and you do not name one.

**Result:** `Only 10 of 11 unreleased versions were checked; summary totals cover these versions only. Ask for a specific version name to check an omitted release.`

The first number is how many were checked, at most 10. The second is how many unreleased, non-archived versions the project has. Name the version you want. Ten or fewer unreleased versions do not add this sentence.

The checks are `versionIssues` and `checkAllReleases`. The production source and
public demo each have the guard and regression tests. This is an action-level
regression with stubbed Jira transport, not a new 1001-issue Rovo chat.

## When a failed check names its rule

[Install Release Gate for Jira](https://marketplace.atlassian.com/apps/2098465123/release-gate-for-jira).
`checkRelease` returns `failed` with the checks that are not ok. The agent prompt tells the model to copy `id`, `rule` and `issues` from that list, and to leave out a check that is not in it. `rule` is the sentence below, not the short name in the table above. A **GO** has no rows, so none of these sentences appear. Rows keep this order and skip a check that passed.

| Check | Sentence the answer copies | When this row is the only one |
|---|---|---|
| `no_open_blockers` | No unfinished issue with priority Highest/Blocker/Critical. | **NO-GO**. Issues: the unfinished issues at Highest, Blocker or Critical. |
| `no_open_bugs` | No unfinished Bug in the release. | **GO WITH RISKS**. Issues: the unfinished Bugs. |
| `open_work_has_owner` | Every unfinished issue has an assignee. | **GO WITH RISKS**. Issues: the unfinished issues with no assignee. |
| `done_has_resolution` | Issues in a Done status carry a resolution (otherwise reports count them as open). | **GO WITH RISKS**. Issues: the Done issues with no resolution. |
| `has_issues` | The version has issues (an empty version has nothing to verify, so it cannot be a green GO). | **GO WITH RISKS**. Issues: none. |
| `has_release_date` | The version has a release date. | **GO WITH RISKS**. Issues: none. |
| `not_overdue` | The release date has not passed while work is still open. | **NO-GO**. Issues: every unfinished issue. |

Highest, Blocker and Critical share the first sentence. The match ignores letter case, so `BLOCKER` and `Critical` are the same row. High, Medium and Low do not use it. `Bug` uses the second sentence. A Story does not, unless another row applies. A Done issue that already has a resolution does not use the resolution sentence. An empty `issues` list means the answer says no issue key.

One row on its own, checked at 10 November 2026 12:00 UTC, with release date 20 November 2026: unfinished Bug `A-6` is only `no_open_bugs`, and the verdict is **GO WITH RISKS**. Unfinished Story `A-7` with no assignee is only `open_work_has_owner`. Done Story `A-8` with no resolution is only `done_has_resolution`. Unfinished Story `A-4`, assigned, with release date 1 November 2026, is only `not_overdue`, and the verdict is **NO-GO**.

**Input:** version `1.0`, release date 20 November 2026, check time 10 November 2026 12:00 UTC, one unfinished Story `A-3` at priority Highest, with an assignee.

**Result:** **NO-GO**. `failed` has one row: `no_open_blockers`, issues `A-3`, sentence `No unfinished issue with priority Highest/Blocker/Critical.` The same story at Blocker or Critical is that same row. At High, the row is absent and this sentence is not in the answer.

**Input:** version `1.0`, no release date, check time 10 November 2026 12:00 UTC. Unfinished Bug `A-6` with an assignee. Unfinished Story `A-7` with no assignee. Done Story `A-8` with no resolution.

**Result:** **GO WITH RISKS**. `failed` has four rows, in this order:

1. `no_open_bugs`, issues `A-6`. `No unfinished Bug in the release.`
2. `open_work_has_owner`, issues `A-7`. `Every unfinished issue has an assignee.`
3. `done_has_resolution`, issues `A-8`. `Issues in a Done status carry a resolution (otherwise reports count them as open).`
4. `has_release_date`, issues none. `The version has a release date.`

**Input:** version `4.0`, release date written as `next week`, check time 10 November 2026 12:00 UTC, one unfinished Story `A-1` with an assignee.

**Result:** **GO WITH RISKS**. Days left is empty. `failed` has one row: `has_release_date`, issues none, the release-date sentence above. `not_overdue` is not a row.

**Input:** version `9.0`, release date 1 December 2026, check time 10 November 2026 12:00 UTC, no issues.

**Result:** **GO WITH RISKS**. `failed` has one row: `has_issues`, issues none. `The version has issues (an empty version has nothing to verify, so it cannot be a green GO).` `not_overdue` is not a row.

**Input:** version `1.0`, release date 12 November 2026, check time 20 November 2026 05:47 UTC, one unfinished Bug `SHOP-3` at priority High, with an assignee.

**Result:** **NO-GO**, days left **-8**. `failed` has two rows. `no_open_bugs`, issues `SHOP-3`, the Bug sentence above. Then `not_overdue`, issues `SHOP-3`. `The release date has not passed while work is still open.` `no_open_blockers` is not a row. A passed date with no open work does not use that sentence, and the verdict can be **GO** with days left still negative.

The production function is `releaseFacts` in source `9134e0d`. `checkRelease` returns that `failed` list unchanged. This was not a new Rovo chat.

## Development only

```bash
npm install
npm test                 # rules, no Jira needed
forge register && forge deploy && forge install --product jira
```

Then open Rovo in Jira and ask "Can our next release go live?", or "Which of our upcoming releases are ready?"
for one table with every unreleased version (nearest release date first), its verdict and the failed checks
(`check-all-releases`, first 10 versions by date).

The verified user path above uses Rovo. The project-page source in this public repository is
not a guarantee that a sidebar page is available in your installed version.

Demo data (the seed script creates two versions; the video recorded one GO WITH RISKS and one NO-GO; current QA numbers are in the worked example above):

```bash
JIRA_SITE=https://<site>.atlassian.net JIRA_EMAIL=<you> JIRA_TOKEN=<api token> node scripts/seed-demo.mjs SCRUM
```

The video used a free Atlassian developer site (`dms-release-gate.atlassian.net`, project `SHOP`)
seeded with this script. Its recorded verdicts depend on the dates and data at recording time;
see the newer worked example above.


## Demo video

[Release Gate running live in Jira, 2:24](https://youtu.be/5ldEYn52FKk), recorded December 2, 2026:
screen recording of the installed Forge app on the demo site. Version 1.0 of project SHOP, then Ask Rovo with the
Release Gate agent: NO-GO for 1.0 with SHOP-3, SHOP-4 and the overdue date as evidence, and both upcoming versions
NO-GO with 1.1 first (file: `video/live/demo-live.mp4`; recording `video/live/raw.mp4`, narration
`video/live/narration.txt`).

Earlier walkthrough, [2:23](https://youtu.be/gc8xQk8Q1Jc): GO WITH RISKS for 1.0 before its release date passed,
with the test run.

## For judges

1. Open the [installation link](https://developer.atlassian.com/console/install/4f921b30-1b0e-4951-b96c-4312c4d7e0d0?signature=AYABeOXYXqcMrUncna%2FLOFp41aMAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBlRoW%2Fl5Oxo2XF4%2FDwJgwPAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGc4J62UDNdvDlsj9AIBEIA79KK3RbgNo5YQRUnbM%2FtLGZr8IkKaLNOk11Q8kDzAaAnspgmG7hqq%2FNvbQVJhXtYVFFfKjZ8BmLjSsx8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF3UJgC%2BkDpGjvBI%2ByPnLLQAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3RrzgYVXCd1bTevFAgEQgDs304SnJtx1Jt%2FFEPJSr97FGyCLcX3IZu8xmjaaFrP%2F3v%2FI1NTkq2CE1pY95XRlEri5whiAFbAhTlWLogAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVuhq9BnCrlF%2F5GpMzTeIVQAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAydyNH45KW6V8dT67sCARCAOxIFthHAfY4%2B%2F103tef6F%2B2tScj42nFQNZUY%2BWGC62fgGRRqDqMrVwkL1wKgL%2B7t6PX46iuIFa%2FufXv4AgAAAAAMAAAQAAAAAAAAAAAAAAAAAFTi2iacCr4WkiJ8dx%2FMs77%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJD4Dco6VKyq1xkH36esB8Ws%2BFVMs3%2BnwRlMas%2Bi5r5%2ByKeWgmZb8RktkFklhHKbH%2Bz62aHugcArZ1gdX5v%2BmFEcF4%3D&product=jira) and install Release Gate on a Jira Cloud site with Rovo enabled.
2. Seed demo data in any project (or use your own versions):
   `JIRA_SITE=https://<site>.atlassian.net JIRA_EMAIL=<you> JIRA_TOKEN=<api token> node scripts/seed-demo.mjs <PROJECT KEY>`
3. In Jira, open Ask Rovo, change the agent to **Release Gate** and ask "What is blocking version 1.0?" or
   "Can our next release go live?". On the QA project, compare the verdict and the issue keys with the
   worked example above. The video's GO WITH RISKS for 1.0 is the result from before that release date
   passed. "Which of our upcoming releases are ready?" lists the unreleased versions in one table with the totals.

No configuration, no external accounts: the app only reads Jira (`read:jira-work`).

Built by Design Master Solutions LLC for Codegeist 2026. MIT.
