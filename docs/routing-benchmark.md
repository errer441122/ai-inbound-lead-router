# What the workflow decided, measured

> Invented messages tested on both cloud OpenAI (`gpt-4o-mini`) and a small local model (`qwen3.5:4b`) using a **leak-free rubric** (no test-case phrases in the prompt). On 8 December 2026, the 5 E2E scenarios also ran live against a real HubSpot Free CRM account with `gpt-4o-mini` (`--live --cleanup`, 5/5 passed). Slack webhook delivery is wired in `scripts/run-live-e2e.mjs` (`SLACK_WEBHOOK_URL`) but not connected to a live workspace yet; Gemini and Claude have not been run.

## Primary Metric: 51 Unseen Messages (Zero Prompt Leakage)

These 51 English and Italian messages ([`data/unseen-messages.csv`](../data/unseen-messages.csv)) were **never used to write or tune the prompt**. Putting them first keeps the headline honest even where the numbers are worse than on the 30 company cases.

| 51 unseen messages | Word lists | 25 Nov (`qwen3.5:4b`, old prompt) | **08 Dec (`gpt-4o-mini`, leak-free rubric)** |
| --- | ---: | ---: | ---: |
| 24 requests: alert to Sales | 3 | 11 | **11** |
| 24 requests: read by a person | 0 | 13 | **4** |
| 24 requests: **lost in nurture** | 21 | **0** | **9** |
| 27 other messages: **alert to Sales by mistake** | 1 | 1 | **0** |
| 27 other messages: read by a person | 0 | 26 | **19** |
| 27 other messages: auto-routed to nurture | 26 | 0 | **8** |

One row per message: [25 November (`qwen3.5:4b`)](../data/unseen-2026-11-25.csv) · **[8 December (`gpt-4o-mini`)](../data/unseen-2026-12-08-gpt4omini.csv)**.

### What the unseen set reveals (honest trade-off)
- **What improved:** false Sales alerts dropped to **0 / 27** (from `1 / 27` on 25 Nov), manual review dropped from **39 / 51 → 23 / 51**, and `8 / 27` non-requests auto-routed cleanly to `marketing_nurture`. On 3 real Italian requests (`33, 34, 37`), the Code-node quote guard caught that `gpt-4o-mini` output `Tier 2` while quoting a request and escalated them to human review instead of nurture.
- **What regressed:** **9 / 24** real unseen requests (`04, 07, 09, 12, 27, 28, 30, 32, 36`) went to `marketing_nurture` (`Tier 2` with `request_quote: ""`). These were broader or non-standard requests (legacy system migration, high bounce-rate advice, startup digital transformation, GDPR compliance specialist, updating an existing quote, free consultation, campaign automation guide) that fell outside the strict Tier 1 MarTech/CRM rubric. In production, a team that cannot afford missed borderline leads should keep the wider 25 Nov posture (higher human review, `0` lost in nurture) or add a dedicated *"what do you need?"* form dropdown rather than relying on free text alone.

---

## Controlled Ablation on 30 Company Cases (Model Size vs. Prompt)

To separate the effect of the **leak-free rubric** from the **model upgrade (`qwen3.5:4b` → `gpt-4o-mini`)**, both models ran on the exact same workflow JSON on 8 December 2026 against live public homepages:

| 30 company cases | 25 Nov (`4B`, old prompt) | 07 Dec (`4B`, rubric v1) | **08 Dec (`4B`, leak-free rubric)** | **08 Dec (`gpt-4o-mini`, leak-free rubric)** |
| --- | ---: | ---: | ---: | ---: |
| 15 requests: alert to Sales | 5 | 3 | **5** | **14** *(100% of reachable)* |
| 15 requests: **lost in nurture** | 0 | 7 | **7** | **0** |
| 15 other cases: alert to Sales by mistake | 0 | 0 | **1** *(Case 17)* | **0** |
| All 30: read by a person | 21 | 11 | **9** | **12** |
| Exact route matches (of 30) | 11 | 12 | **15** | **20** |

One row per case: [22 Nov (`4B`)](../data/routing-2026-11-22.csv) · [25 Nov (`4B`)](../data/routing-2026-11-25.csv) · [07 Dec (`4B`)](../data/routing-2026-12-07.csv) · **[08 Dec (`4B`, leak-free)](../data/routing-2026-12-08-qwen4b.csv)** · **[08 Dec (`gpt-4o-mini`, leak-free)](../data/routing-2026-12-08-gpt4omini.csv)**.

- **What caused the improvement on the 30 cases?** Running the **exact same leak-free prompt** on `qwen3.5:4b` still lost **7 / 15** B2B/SaaS requests in nurture (`06, 07, 08, 09, 11, 13, 15`) and produced **1** false Sales alert (`17 Bending Spoons`). Switching to **`gpt-4o-mini`** on the identical prompt is what drove lost requests from **7 → 0**, reachable Tier-1 recall from **5/14 → 14/14**, and false Sales alerts from **1 → 0**.
- **Opening draft (`personalized_hook`) quality evaluation:** audited across all **86 records** (`51 unseen` + `30 cases` + `5 live HubSpot E2E`) in [`docs/draft-quality-evaluation.md`](draft-quality-evaluation.md) (**60/60** zero non-sales draft leaks; **10/11** unseen Sales drafts pass all checks).

---

## History of the Guards

1. **22 November, the problem.** On 30 test cases `qwen3.5:4b` alone got 10 routes right, alerted Sales on 2 non-requests at 95–98 confidence, and lost 3 real requests in nurture.
2. **Fixed word lists overfit.** Word lists tuned on the 30 cases hit 23/30, then collapsed to **3 / 24** requests found (21 lost in nurture) on the 51 unseen messages.
3. **25 November, the quote guard.** Requiring a verbatim `request_quote` verified by Node 8 cut lost requests to `0` on both sets at the cost of high human review (`21/30` and `39/51`).
4. **8 December, leak-free rubric + cloud `gpt-4o-mini` + live HubSpot v3.** Removed all benchmark example phrases from Node 7, added automated draft QA ([`scripts/evaluate-drafts.mjs`](../scripts/evaluate-drafts.mjs)), verified 5/5 live HubSpot v3 E2E scenarios (`--live --cleanup`, [`data/live-e2e-run.json`](../data/live-e2e-run.json)), and measured both `gpt-4o-mini` and `qwen3.5:4b` cleanly.

## Where it stops

- **Unseen recall vs. human-review load:** the leak-free rubric on `gpt-4o-mini` keeps false Sales alerts at `0/27` and halves human review (`39 → 23/51`), but drops `9/24` broader unseen requests into nurture.
- **A quote proves the words are in the message, not that they are a request.** On `unseen-2026-12-08-gpt4omini.csv`, the model quoted 4 non-requests (`13, 16, 19, 41, 51` — free report, whitepaper, overdue invoices, case-study example); because it graded them Tier 2/3, the quote guard caught every disagreement and sent them to human review (`0` reached Sales).
- **Orders for the AI.** Prompt-injection phrases in English, Italian, JSON, or website HTML go to human review via deterministic rules in Node 8.
- **The messages are invented.** Real inbound forms are messier; if your form has a structured *"what do you need?"* field, use it instead of free-text inference.

## Reproduce

```sh
node tests/routing-benchmark.mjs unseen --provider openai --json data/unseen-drafts-gpt4omini.json > rerun-unseen-gpt4omini.csv
node tests/routing-benchmark.mjs --provider openai --json data/benchmark-drafts-gpt4omini.json > rerun-30-gpt4omini.csv
node tests/routing-benchmark.mjs > rerun-30-qwen4b.csv
node scripts/evaluate-drafts.mjs data/unseen-drafts-gpt4omini.json data/benchmark-drafts-gpt4omini.json data/live-e2e-run.json
node tests/qualification-parser.mjs
```
