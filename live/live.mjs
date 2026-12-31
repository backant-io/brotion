// Live numbers for the board: reads GitHub, the state of each website and PostHog, and writes only what has changed into databases of the board.
//   node live.mjs [CONFIG]        one run. A timer (launchd, systemd) starts it each 10 minutes
// CONFIG (default ~/.config/brotion-live/config.json, see config.example.json) names the sites, repos and pages. It has no secrets:
// the password of the board and the PostHog key come from the keychain of the Mac, or from BOARD_PASSWORD and POSTHOG_KEY.
// GitHub uses the sign-in of the command gh.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { board, secret } from './board.mjs';

const day = d => new Date(d).toISOString().slice(0, 10);

/** One row for each open pull request, and one for each repo. */
export function fromGithub(data, repos) {
  const pulls = [], list = [];
  for (const [i, { name, product }] of repos.entries()) {
    const r = data[`r${i}`];
    if (!r) continue;
    const last = r.defaultBranchRef?.target?.committedDate;
    list.push({ Title: name, Product: product, 'Open pull requests': r.pullRequests.totalCount, 'Open issues': r.issues.totalCount, ...(last ? { 'Last change': day(last) } : {}), 'Last release': r.releases.nodes[0]?.tagName ?? '', Link: r.url });
    for (const p of r.pullRequests.nodes) {
      const checks = p.commits.nodes[0]?.commit.statusCheckRollup?.state;
      const state = p.isDraft ? 'Draft' : ['FAILURE', 'ERROR'].includes(checks) ? 'Checks failed' : ['PENDING', 'EXPECTED'].includes(checks) ? 'Checks run' : p.reviewDecision === 'CHANGES_REQUESTED' ? 'Checks failed' : 'Ready to merge';
      pulls.push({ Title: p.title, Key: `${name} ${p.number}`, State: state, Product: product, Opened: day(p.createdAt), Changed: day(p.updatedAt), Link: p.url });
    }
  }
  return { pulls, list };
}

async function github(org, repos) {
  const q = `query{${repos.map((r, i) => `r${i}:repository(owner:${JSON.stringify(org)},name:${JSON.stringify(r.name)}){url issues(states:OPEN){totalCount} releases(first:1,orderBy:{field:CREATED_AT,direction:DESC}){nodes{tagName}} defaultBranchRef{target{...on Commit{committedDate}}} pullRequests(states:OPEN,first:40,orderBy:{field:UPDATED_AT,direction:DESC}){totalCount nodes{number title url isDraft createdAt updatedAt reviewDecision commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}}`).join(' ')}}`;
  const out = await new Promise((ok, no) => execFile('gh', ['api', 'graphql', '-f', `query=${q}`], { maxBuffer: 2e7, timeout: 40000 }, (e, o) => (o ? ok(o) : no(e))));
  return fromGithub(JSON.parse(out).data, repos);
}

/** With `health` (a page of the site) only the word "ok" is good: a wrong address can also answer with a page. */
export async function online({ domain, health }, get = fetch) {
  for (let n = 0; n < 2; n++) try { const r = await get(`https://${domain}/${health ?? ''}`, { signal: AbortSignal.timeout(12000) }); if (health ? (await r.text()).trim() === 'ok' : r.status < 500) return 'Online'; } catch { /* one more time */ }
  return 'Error';
}

/** Rows of PostHog: [site, day, visitors]. Gives the numbers of each site and one row for each day. */
export function fromPosthog(rows, sites, today) {
  const back = n => day(Date.parse(today) - n * 864e5), sum = (s, a, b) => rows.filter(r => r[0] === s && r[1] > back(b) && r[1] <= back(a)).reduce((x, r) => x + r[2], 0);
  const numbers = Object.fromEntries(sites.map(s => [s, { 'Visitors today': sum(s, 0, 1), 'Visitors, 7 days': sum(s, 0, 7), 'The 7 days before': sum(s, 7, 14) }]));
  const days = [...new Set(rows.map(r => r[1]))].sort().map(d => ({ Title: d, Date: d, ...Object.fromEntries(sites.map(s => [s, rows.find(r => r[0] === s && r[1] === d)?.[2] ?? 0])) }));
  return { numbers, days };
}

const SITE = "multiIf(properties.app = 'shepetal', 'shepetal.app', replaceRegexpOne(coalesce(properties.$host, ''), '^www[.]', ''))";
async function posthog(conf, key) {
  const ask = async (project, query) => {
    const r = await fetch(`${conf.host}/api/projects/${project}/query/`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }), signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`PostHog ${project}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    return (await r.json()).results;
  };
  const all = await Promise.all(conf.projects.map(p => Promise.all([
    ask(p, `select ${SITE} as site, toString(toDate(timestamp)) as d, count(distinct person_id) from events where event = '$pageview' and timestamp > now() - interval 30 day group by site, d limit 5000`),
    ask(p, `select ${SITE} as site, count(distinct person_id) from events where event = '$pageview' and timestamp > now() - interval 30 minute group by site`),
    ask(p, `select ${SITE} as site, count() from events where event in (${conf.leads.map(e => `'${e.replace(/[^\w$ -]/g, '')}'`).join(', ')}) and timestamp > now() - interval 7 day group by site`),
  ])));
  return { rows: all.flatMap(x => x[0]), now: Object.fromEntries(all.flatMap(x => x[1])), leads: Object.fromEntries(all.flatMap(x => x[2])) };
}

async function main() {
  const c = JSON.parse(fs.readFileSync(process.argv[2] ?? path.join(os.homedir(), '.config/brotion-live/config.json'), 'utf8')), problems = [];
  const go = f => f.catch(e => { problems.push(String(e.message).slice(0, 300)); });
  const key = c.posthog && secret('POSTHOG_KEY', 'brotion-live', 'posthog');
  const [git, states, hog] = await Promise.all([go(github(c.github.org, c.github.repos)), Promise.all(c.sites.map(s => (s.planned ? 'Planned' : online(s)))), key ? go(posthog(c.posthog, key)) : undefined]);

  const { call, close } = await board(c, ['upsert_database_rows', 'read_database_cells', 'delete_database_row']);
  let changed = 0;
  /** The same rows again change nothing, so the history of the board stays small. */
  const put = async (db, keyColumn, rows, whole) => {
    if (!db || !rows?.length) return;
    const at = { docId: db[0], databaseBlockId: db[1] };
    const look = await call('upsert_database_rows', { ...at, keyColumn, rows, dryRun: true });
    if (look.created + look.updated) await call('upsert_database_rows', { ...at, keyColumn, rows, dryRun: false, expectedRevision: look.revision });
    changed += look.created + look.updated;
    if (whole) for (const old of (await call('read_database_cells', { ...at, compact: true, columns: [keyColumn], limit: 1000 })).rows) if (!rows.some(x => x[keyColumn] === old.cells[keyColumn])) { await call('delete_database_row', { ...at, rowBlockId: old.rowBlockId }); changed++; }
  };
  const names = c.sites.map(s => s.domain), stat = hog && fromPosthog(hog.rows, names, day(Date.now()));
  await go(put(c.pages.sites, 'Address', c.sites.map((s, i) => ({ Title: s.domain, Address: s.domain, Business: s.business, State: states[i], ...(stat && !s.planned && hog.rows.some(r => r[0] === s.domain) ? { ...stat.numbers[s.domain], 'Visitors now': hog.now[s.domain] ?? 0, 'Leads, 7 days': hog.leads[s.domain] ?? 0 } : {}) }))));
  if (stat) await go(put(c.pages.days, 'Title', stat.days.map(d => ({ Title: d.Title, Date: d.Date, ...Object.fromEntries((c.charts ?? names).map(n => [n, d[n] ?? 0])) }))));
  if (git) { await go(put(c.pages.repos, 'Title', git.list)); await go(put(c.pages.pulls, 'Key', git.pulls, true)); }
  await close();
  console.log(new Date().toISOString(), `changed ${changed}, sites ${names.length}, errors ${states.filter(s => s === 'Error').length}, pull requests ${git?.pulls.length ?? '-'}, PostHog ${hog ? `${hog.rows.length} rows` : key ? 'failed' : 'no key'}`, problems.length ? `PROBLEMS: ${problems.join(' | ')}` : '');
  process.exitCode = problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
