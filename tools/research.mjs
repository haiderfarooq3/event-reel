#!/usr/bin/env node
// event-reel research: start a fact sheet for an event. It does not decide what is true; it gathers a starting point.
//   node tools/research.mjs <piece> "<event>" [--lang en]
// Writes <piece>/facts.md with: the encyclopedia summary (Wikipedia REST API, CC BY-SA text, used only as a lead),
// the article's own reference links (often the primary sources: agency reports, official histories, newspapers of record),
// a claims table to fill in (each claim needs the primary source plus two reliable sources), and archive search leads.
import fs from 'node:fs'; import path from 'node:path';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const piece = path.resolve(argv[0] || ''), event = argv[1];
if (!argv[0] || !event) { console.error('usage: research.mjs <piece> "<event>"'); process.exit(2); }
const lang = opt('lang', 'en'), UA = 'event-reel/1.0 (https://github.com/haiderfarooq3/event-reel)';
const get = async (u, json = true) => { const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return json ? r.json() : r.text(); };
let title = event;
try { const s = await get(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', list: 'search', srsearch: event, srlimit: '1', format: 'json' })}`); if (s.query.search[0]) title = s.query.search[0].title; } catch (e) { console.log('search:', e.message); }
let sum = null, refs = [];
try { sum = await get(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`); } catch (e) { console.log('summary:', e.message); }
try { const p = await get(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'parse', page: title, prop: 'externallinks', format: 'json' })}`); refs = (p.parse?.externallinks || []).filter((u) => /^https?:/.test(u) && !/wikipedia|wikimedia|wikidata|archive\.org\/web|google\.|doi\.org\/10\.\d+\/?$|worldcat|isbn|jstor\.org\/action/i.test(u)); } catch (e) { console.log('links:', e.message); }
const rank = (u) => (/\.(gov|mil)(\/|$)|nasa\.gov|ntsb|faa\.gov|archives\.gov|loc\.gov|nps\.gov|si\.edu|\.edu\//i.test(u) ? 0 : /britannica|nytimes|bbc\.|theguardian|reuters|apnews|smithsonian|nationalgeographic|history\.com|museum/i.test(u) ? 1 : 2);
refs = [...new Set(refs)].sort((a, b) => rank(a) - rank(b)).slice(0, 40);
const md = `# Fact sheet: ${event}

Status: DRAFT. Nothing below is checked yet. Every claim that goes into the script needs the primary source plus two reliable sources; cut anything you can't confirm.

## Lead (encyclopedia summary, not a source)
${sum ? `**${sum.title}**: ${sum.extract}\n\n${sum.content_urls?.desktop?.page || ''}` : '(no summary found)'}

## Primary sources to read first
Official reports, agency histories, transcripts, court or board findings, the museum that holds the object.
${refs.filter((u) => rank(u) === 0).map((u) => `- ${u}`).join('\n') || '- (none in the article; search the agency site directly)'}

## Reliable secondary sources
${refs.filter((u) => rank(u) === 1).map((u) => `- ${u}`).join('\n') || '- (add an encyclopedia, a museum page, a university page or a newspaper of record)'}

## Other links from the article (check before trusting)
${refs.filter((u) => rank(u) === 2).slice(0, 20).map((u) => `- ${u}`).join('\n') || '- (none)'}

## Claims used in the script
| # | claim (exact words and numbers) | primary source | source 2 | source 3 | status |
|---|---|---|---|---|---|
| 1 | | | | | |

## Numbers for the data pill (with both unit systems)
| beat | value | unit | converted | source |
|---|---|---|---|---|

## Archive leads
Run: \`event-reel archive <piece> "${event}" --list\` (add --video for film, --years 1969-1971 to narrow).
Only public domain, CC0, CC BY and CC BY-SA. Never TV news footage, agency photos (AP, Reuters, Getty, AFP, UPI), other creators' videos or newspaper scans still under copyright.
`;
fs.mkdirSync(piece, { recursive: true });
const out = path.join(piece, 'facts.md');
if (fs.existsSync(out) && !argv.includes('--force')) { const alt = path.join(piece, 'facts.draft.md'); fs.writeFileSync(alt, md); console.log(`facts.md exists; wrote ${alt}`); }
else { fs.writeFileSync(out, md); console.log(`wrote ${out}: summary of "${sum?.title || title}", ${refs.filter((u) => rank(u) === 0).length} primary-looking links, ${refs.filter((u) => rank(u) === 1).length} secondary`); }
