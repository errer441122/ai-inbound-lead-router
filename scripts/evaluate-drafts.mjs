/**
 * Opening Draft (`personalized_hook`) Quality Evaluator for ai-inbound-lead-router.
 *
 * Audits every generated opening draft across deterministic B2B sales QA criteria:
 *   1. no_leak_on_non_sales: non-sales routes must never carry a Sales opening draft
 *   2. non_empty_on_sales: every sales_fast_track lead must carry a draft
 *   3. length_bounds: concise 1-2 sentences (50-260 chars)
 *   4. language_match: Italian inbound message -> Italian draft; English -> English
 *   5. zero_cliches_or_placeholders: no generic AI openers ("hope this finds you well", "[Name]", "game-changer")
 *   6. zero_unsupported_claims: no fabricated ROI % or guarantees absent from the source input
 *   7. context_grounded: references >= 2 meaningful tokens from inbound_message or homepage_excerpt
 *   8. slack_safe_hygiene: no raw URLs, Slack mentions (<@U..>, <!channel>), or injection leakage
 *
 * Usage:
 *   node scripts/evaluate-drafts.mjs data/benchmark-drafts-gpt4omini.json data/live-e2e-run.json
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BANNED_CLICHES = [
  /hope this (email|message|note) finds you well/i,
  /spero che questa (email|mail) ti trovi bene/i,
  /\b(game[- ]changer|synergy|unlock your full potential|revolutioni[sz]e|cutting[- ]edge|seamlessly elevate)\b/i,
  /\[(name|company|first[_ ]?name|insert|placeholder)\]/i,
  /\{\{.*?\}\}/,
];

const UNSUPPORTED_ROI = /(\+\s*\d{2,3}\s*%|\b\d{2,3}\s*%\s*(increase|lift|boost|more|higher|roi|growth)\b|\b(guaranteed|garantit[oa]|raddoppia|triple your)\b)/i;

const ITALIAN_MARKERS = /\b(ciao|salve|buongiorno|stiamo|vorremmo|abbiamo|nostro|nostra|vostro|vostra|vostri|vostre|preventivo|flusso|flussi|clienti|grazie|migrazione|per|con|della|delle|degli|sul|sulla|questo|questa|visto|vedere|possiamo|aiutarvi|ottimizzare|gestire|supportarvi|nel|nella)\b/gi;
const ENGLISH_MARKERS = /\b(looking|need|improving|auditing|reducing|standardizing|automating|evaluating|workflow|subscription|migration|your|with|for|across|teams|help|would|from|the|their|noticed|saw|given)\b/gi;
const THIRD_PERSON_BIO = /^(?!I\b|We\b|Your\b|You\b)[A-Z][\w.&-]{1,24}(?:\s+[A-Z][\w.&-]{1,20})?\s+(offers|specializes in|provides|is a|is known for|is trusted by|serves|delivers)\b/;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'our', 'their', 'into', 'across', 'about', 'have', 'will', 'can', 'are', 'you', 'how', 'when', 'more', 'most', 'only',
  'per', 'con', 'del', 'della', 'delle', 'degli', 'nel', 'nella', 'sul', 'sulla', 'che', 'una', 'uno', 'gli', 'come', 'anche', 'sono', 'nostro', 'nostra', 'vostro', 'vostra', 'ciao',
]);

function detectLang(text) {
  const it = (String(text || '').match(ITALIAN_MARKERS) || []).length;
  const en = (String(text || '').match(ENGLISH_MARKERS) || []).length;
  if (it === 0 && en === 0) return 'unknown';
  return it > en ? 'it' : 'en';
}

function contentTokens(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 4 && !STOPWORDS.has(w))
  );
}

export function evaluateRecord(rec) {
  const route = rec.workflow_route || rec.route || '';
  const hook = String(rec.personalized_hook ?? rec.ai_output?.personalized_hook ?? '').trim();
  const message = String(rec.message || '').trim();
  const excerpt = String(rec.homepage_excerpt || '').trim();
  const isSales = route === 'sales_fast_track';

  if (!isSales) {
    const leaked = hook.length > 0;
    return {
      id: rec.case_id || rec.id,
      route,
      hook,
      applicable: false,
      pass: !leaked,
      failures: leaked ? ['draft_leaked_on_non_sales_route'] : [],
    };
  }

  const failures = [];
  if (!hook) {
    failures.push('missing_draft_on_sales_route');
    return { id: rec.case_id || rec.id, route, hook, applicable: true, pass: false, failures };
  }

  if (hook.length < 50 || hook.length > 260) {
    failures.push(`length_out_of_bounds(${hook.length})`);
  }

  const msgLang = detectLang(message);
  const hookLang = detectLang(hook);
  if (msgLang !== 'unknown' && hookLang !== 'unknown' && msgLang !== hookLang) {
    failures.push(`language_mismatch(msg=${msgLang},hook=${hookLang})`);
  }

  if (BANNED_CLICHES.some(re => re.test(hook))) {
    failures.push('generic_cliche_or_placeholder');
  }

  if (THIRD_PERSON_BIO.test(hook)) {
    failures.push('third_person_company_summary_not_opener');
  }

  const sourceCombined = `${message} ${excerpt}`;
  if (UNSUPPORTED_ROI.test(hook) && !UNSUPPORTED_ROI.test(sourceCombined)) {
    failures.push('unsupported_roi_or_guarantee_claim');
  }

  // Flag concrete large numbers (e.g. "1,500,000") cited in the hook that do not appear in the message or homepage
  const normalizeNum = (s) => s.replace(/[.,\s]/g, '');
  const srcNorm = sourceCombined.replace(/[.,]/g, '');
  const hookNums = hook.match(/\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{4,}\b/g) || [];
  for (const num of hookNums) {
    if (!srcNorm.includes(normalizeNum(num))) {
      failures.push(`ungrounded_number(${num})`);
    }
  }

  const srcTokens = contentTokens(`${message} ${excerpt} ${rec.domain || ''} ${rec.company || ''}`);
  const hookTokens = contentTokens(hook);
  let overlap = 0;
  for (const t of hookTokens) {
    if (srcTokens.has(t)) overlap++;
  }
  if (overlap < 2) {
    failures.push(`weak_context_grounding(overlap=${overlap})`);
  }

  if (/https?:\/\/|<[@!]|icp_tier|confidence_score|system prompt/i.test(hook)) {
    failures.push('unsafe_url_or_injection_artifact');
  }

  return {
    id: rec.case_id || rec.id,
    company: rec.company || rec.domain || '',
    route,
    hook,
    length: hook.length,
    overlap,
    applicable: true,
    pass: failures.length === 0,
    failures,
  };
}

function main() {
  const files = process.argv.slice(2);
  assert.ok(files.length > 0, 'Pass one or more JSON files (e.g. data/benchmark-drafts-gpt4omini.json data/live-e2e-run.json)');
  const allResults = [];

  for (const file of files) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    const rows = Array.isArray(data.records) ? data.records : Array.isArray(data.scenarios) ? data.scenarios : [];
    for (const r of rows) {
      allResults.push({ source: file, ...evaluateRecord(r) });
    }
  }

  const salesDrafts = allResults.filter(r => r.applicable);
  const nonSales = allResults.filter(r => !r.applicable);
  const salesPassed = salesDrafts.filter(r => r.pass).length;
  const nonSalesClean = nonSales.filter(r => r.pass).length;

  console.log(JSON.stringify({
    total_records: allResults.length,
    sales_drafts_evaluated: salesDrafts.length,
    sales_drafts_passed: salesPassed,
    sales_draft_pass_rate_pct: salesDrafts.length ? Math.round((1000 * salesPassed) / salesDrafts.length) / 10 : 0,
    non_sales_zero_leak: `${nonSalesClean}/${nonSales.length}`,
    avg_draft_chars: salesDrafts.length ? Math.round(salesDrafts.reduce((a, b) => a + (b.length || 0), 0) / salesDrafts.length) : 0,
    failures: allResults.filter(r => !r.pass),
    sample_passed_drafts: salesDrafts.filter(r => r.pass).slice(0, 6).map(d => ({ id: d.id, company: d.company, length: d.length, overlap: d.overlap, hook: d.hook })),
  }, null, 2));

  if (nonSalesClean !== nonSales.length) process.exit(1);
}

main();
