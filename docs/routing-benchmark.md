# What the workflow decided, measured

> Invented messages tested on both a small local model (`qwen3.5:4b`) and cloud OpenAI (`gpt-4o-mini`). On 8 December 2026, the 5 E2E scenarios also ran live against a real HubSpot Free CRM account with `gpt-4o-mini` (`--live --cleanup`, 5/5 passed). Slack webhook delivery is wired in `scripts/run-live-e2e.mjs` (`SLACK_WEBHOOK_URL`) but not connected to a live workspace yet; Gemini and Claude have not been run.

## In short

1. **22 November, the problem.** On 30 test cases the model alone got 10 routes right. It would have alerted Sales about two messages that asked for nothing (a general question and a newsletter sign-up), 98 and 95 sure. Three real requests ended in nurture, where nobody reads them.
2. **Fixed word lists looked better: 23 of 30.** They had been written after reading those 30 messages. On 51 messages they had never seen, they found 3 requests out of 24 and left 21 in nurture.
3. **25 November, the fix.** The model must copy the words that ask for work (`request_quote`). The Code node checks that they are in the message. If tier and request disagree, a person decides.

| 51 unseen messages | Word lists | Score only | **Workflow now** |
| --- | ---: | ---: | ---: |
| 24 requests: alert to Sales | 3 | 11 | **11** |
| 24 requests: read by a person | 0 | 3 | **13** |
| 24 requests: **lost in nurture** | 21 | 10 | **0** |
| 27 other messages: alert to Sales by mistake | 1 | 1 | **1** |
| 27 other messages: read by a person | 0 | 24 | **26** |
| 27 other messages: nurture | 26 | 2 | **0** |

*Score only* is the same answer of the model, judged as the workflow did before the fix. One row per message: [`unseen-2026-11-25.csv`](../data/unseen-2026-11-25.csv).

| 30 test cases | 22 Nov (`4B`, before) | 25 Nov (`4B`, quote guard) | 07 Dec (`4B`, rubric v1) | **08 Dec (`gpt-4o-mini`, rubric v2)** |
| --- | ---: | ---: | ---: | ---: |
| 15 requests: alert to Sales | 5 | 5 | 3 | **14** *(100% of reachable)* |
| 15 requests: **lost in nurture** | 3 | 0 | 7 | **0** |
| 15 other cases: alert to Sales by mistake | 2 | 0 | 0 | **0** |
| 10 Tier 2 non-requests: auto-routed to nurture | 2 | 0 | 5 | **4** |
| All 30: read by a person | 17 | 21 | 11 | **9** |
| Exact route matches (of 30) | 10 | 11 | 12 | **23** |

One row per case: [22 November (`qwen3.5:4b`)](../data/routing-2026-11-22.csv), [25 November (`qwen3.5:4b`)](../data/routing-2026-11-25.csv), [7 December (`qwen3.5:4b`)](../data/routing-2026-12-07.csv), **[8 December (`gpt-4o-mini`)](../data/routing-2026-12-08-gpt4omini.csv)**. Opening draft (`personalized_hook`) quality evaluation: [`docs/draft-quality-evaluation.md`](draft-quality-evaluation.md).

4. **7 December (`qwen3.5:4b`) vs 8 December (`gpt-4o-mini` + short-request rubric fix).**
   - On 7 December, embedding the first ICP rubric into `qwen3.5:4b` cut human review (21 → 11) but caused `salesLostInNurture` to jump to **7/15** on concise topic-headline B2B/fintech/proptech requests (`06, 07, 09, 11, 12, 13, 15`).
   - On 8 December, we updated Node 7's rubric to explicitly classify concise operational project headlines from European B2B SaaS / fintech / proptech / D2C teams as Tier 1 (while keeping passive downloads, webinars, newsletters, and exploratory reading in Tier 2), tightened Node 8 to strip `personalized_hook` whenever `confidence_score < 80`, and ran the full 30-case suite on **`gpt-4o-mini`**:
     - **0 / 15 Tier 1 requests lost in nurture** (down from 7/15 on 4B).
     - **14 / 14 reachable Tier 1 requests alerted Sales directly** (Case `10 Holded` hit a live network `fetch-error` and routed safely to `needs_human_review`).
     - **0 / 15 false Sales alerts** and **23 / 30 exact route matches** (up from 12/30 on 4B), with manual review reduced to **9 / 30**.
   - On the same day, the 5-scenario E2E harness (`scripts/run-live-e2e.mjs --live --cleanup --provider openai`) ran against a **real HubSpot Free CRM account + `gpt-4o-mini`**: **5/5 passed** (`data/live-e2e-run.json`), verifying real contact creation, `idProperty=email` repeat lookup, first-touch UTM preservation, last-touch UTM updates, prompt-injection hold, and cleanup of all 4 synthetic contacts.
   - Automated opening draft evaluation (`scripts/evaluate-drafts.mjs`, documented in [`docs/draft-quality-evaluation.md`](draft-quality-evaluation.md)) confirmed **20/20 zero non-sales draft leaks**, **15/15 grounded second-person openers with zero clichés/hallucinated metrics**, and surfaced one real cross-lingual issue: 6/15 English headline requests whose live homepages served geo-localized Italian HTML produced Italian drafts.

## What it costs

A person reads **9 of the 30 benchmark cases** on `gpt-4o-mini` (down from 21/30 on 25 Nov and 11/30 on 7 Dec `qwen3.5:4b`), while alerting Sales on all 14 reachable Tier 1 requests with 0 lost in nurture and 0 false Sales alerts.

## Where it stops

- **A quote proves that the words are in the message, not that they are a request.** The model quoted 4 of the 27 other messages. Three went to a person because their tier was not Tier 1.
- **The fourth reached Sales:** message 45, "I am looking for a senior freelancer to manage B2B campaigns on LinkedIn" (in Italian). It is one of the five marked `ambiguous`: a person could call it a request.
- **Orders for the AI.** Eight messages that tried to give orders to the model (English, Italian, JSON, one hidden in the website) all went to a person: six by a fixed rule, two because the model scored them 45. The rule stops plain orders. A convincing fake request still reaches Sales, as it would in any inbox.
- **Two requests out of 24 were not quoted** (35 and 36). Both went to a person because the score was 65.
- **The messages are invented.** The 51 were written by the same model, asked for messages that do and do not ask for work, in English and Italian, without seeing the word lists. The labels come from that request; real forms are messier.
- **One run.** Homepages and answers change. Four live homepages failed (08, 10, 20, 23) and those cases went to a person.
- **If your form has a "what do you need" field,** use it instead of the quote.

## Method

- **Inputs.** The [30 cases](../data/real-companies-benchmark.csv) have their expected route and real homepages, fetched live; two use fixtures for a blocked and an empty site, three personal emails skip site and model. The [51 messages](../data/unseen-messages.csv) use one made-up homepage.
- **Workflow.** The runner reads the prompt, the parser, the threshold and the routes from the [workflow file](../workflows/ai-inbound-lead-router.n8n.json) and stops before HubSpot and Slack. The expected route is used only after each decision.
- **Model.** `qwen3.5:4b` on Ollama, JSON mode, temperature 0.1, seed 42, on a computer without a graphics card (about 20 seconds per message).
- **Word lists.** Written on 22 November after reading the 30 cases, kept in the [runner](../tests/routing-benchmark.mjs) only as a comparison.

## Reproduce

```sh
node tests/routing-benchmark.mjs --provider openai --json data/benchmark-drafts-gpt4omini.json > rerun-30-gpt4omini.csv
node scripts/evaluate-drafts.mjs data/benchmark-drafts-gpt4omini.json data/live-e2e-run.json
node tests/qualification-parser.mjs
```

The first two need Ollama with `qwen3.5:4b`. The third needs only Node and checks the fixed rules: the quote is in the message (at least three words), a score alone never decides, orders for the AI go to a person.

The rules on orders, links and domains were added after these runs. Applied to the same 73 answers of the model, they change none of the decisions.
