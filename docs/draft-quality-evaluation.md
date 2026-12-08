# Opening Draft (`personalized_hook`) Quality Evaluation

The workflow generates a 1-sentence Sales opener (`personalized_hook`) for Tier 1 leads so a rep can review and edit it before replying. Because routing accuracy alone does not prove that generated drafts are usable or safe, [`scripts/evaluate-drafts.mjs`](../scripts/evaluate-drafts.mjs) audits every generated draft across **8 deterministic QA checks** on both the 30-case cloud benchmark (`data/benchmark-drafts-gpt4omini.json`) and the 5-scenario live HubSpot E2E run (`data/live-e2e-run.json`).

---

## Automated QA Checks (`scripts/evaluate-drafts.mjs`)

1. **`no_leak_on_non_sales`**: Non-Sales routes (`marketing_nurture`, `self_serve_nurture`, `needs_human_review`) must carry an empty `personalized_hook` (prevents accidental Sales copy on rejected, low-confidence, or prompt-injected leads).
2. **`non_empty_on_sales`**: Every `sales_fast_track` lead must produce a draft.
3. **`length_bounds`**: Concise 1–2 sentences (`50–260` characters).
4. **`language_match`**: Italian inbound messages must receive an Italian opener; English messages must receive an English opener.
5. **`zero_cliches_or_placeholders`**: Blocks robotic templates (*"hope this email finds you well"*, *"game-changer"*, *"synergy"*, `[Name]`, `{{...}}`).
6. **`third_person_company_summary_not_opener`**: Flags Wikipedia-style third-person bios (*"Company X offers..."*, *"Company X specializes in..."*) that a rep cannot paste into a reply.
7. **`context_grounded` + `zero_ungrounded_numbers`**: Requires at least 2 meaningful overlapping tokens with the lead's message or fetched homepage excerpt, and flags large numbers (`>= 4` digits) cited in the draft that do not appear in the source input.
8. **`slack_safe_hygiene`**: No raw URLs (`https://`), Slack mention tokens (`<!channel>`, `<@U...>`), or prompt-injection tokens.

---

## Eval-Driven Iteration (`gpt-4o-mini`, `2026-12-08`, n = 35 records)

Running the evaluator on the first `gpt-4o-mini` pass exposed **three concrete bugs** that routing metrics alone hid:

| Check (35 total records: 15 Sales + 20 Non-Sales) | First pass (before fix) | Second pass (after Node 7 + Node 8 fix) |
| --- | ---: | ---: |
| Non-Sales zero draft leak (`no_leak_on_non_sales`) | 19 / 20 *(Case 04 `confidence=75` leaked a draft)* | **20 / 20 (100%)** |
| Second-person Sales opener (not 3rd-person bio) | 2 / 15 *(13 wrote "Company X offers...")* | **15 / 15 (100%)** |
| Zero clichés, placeholders, or fabricated ROI | 15 / 15 | **15 / 15 (100%)** |
| Zero ungrounded large numbers | 15 / 15 | **15 / 15 (100%)** |
| Scannable length (`50–260` chars; avg `138` chars) | 15 / 15 | **15 / 15 (100%)** |
| Grounded in message/homepage (`>= 2` tokens) | 8 / 15 | **15 / 15 (100%)** |
| Inbound message language match (`language_match`) | 13 / 15 *(Italian E2E got English hook)* | **9 / 15** *(see empirical finding below)* |
| **Strict all-8-checks pass rate** | **8 / 15 (53.3%)** | **9 / 15 (60.0%)** |

### What was fixed immediately
1. **Node 8 (`Parse AI ICP Output`):** tightened the strip guard from `(review || !tier1)` to `(review || !tier1 || score < 80)` and added a regression assertion in [`tests/qualification-parser.mjs`](../tests/qualification-parser.mjs). Result: **20/20 non-sales zero-leak**.
2. **Node 7 (`AI: Structured ICP Qualification`):** explicitly banned third-person company summaries and required second-person outreach framing tied to the sender's project. Result: **15/15 usable openers**, **15/15 grounded (`overlap` 2–10 tokens)**, and Italian E2E (`E2E-01`) switched cleanly to Italian.

### Real empirical failure mode still visible (6 / 15 cases)
All 6 remaining failures on the 30-case benchmark (`02 Cortilia`, `05 Huel`, `11 Pipedrive`, `12 Fatture in Cloud`, `13 Pennylane`, `15 Casavo`) failed **only** `language_match(msg=en, hook=it)`:
- **Root cause:** the synthetic benchmark messages are in English, while the live HTTP fetches ran from an Italian IP — so Italian sites (`cortilia.it`, `fattureincloud.it`, `casavo.com`) and geo-localized storefronts (`huel.com`, `pipedrive.com`, `pennylane.com`) served Italian homepage HTML. Faced with 2,500 characters of Italian homepage copy and a 10-word English headline, `gpt-4o-mini` followed the homepage language instead of the form message language.
- **Next production fix:** compute a deterministic `message_language` field in Node 2 (`Normalize Lead & Extract Domain`) and pass it explicitly into the LLM JSON input, or gate language mismatches in `evaluate-drafts.mjs` before Slack delivery.

---

## Sample Real Generated Drafts (`gpt-4o-mini`, `2026-12-08`)

| Case | Company | Status | Generated Opening Draft (`personalized_hook`) |
| --- | --- | --- | --- |
| `01` | Velasca | **PASS** | *"Restructuring your Klaviyo win-back and VIP exclusion flows can enhance customer engagement and retention, aligning perfectly with your brand's commitment to lasting style."* |
| `03` | Tannico | **PASS** | *"Auditing Meta Lead Ads can significantly enhance your CRM's double opt-in conversion rates, ensuring better customer engagement."* |
| `04` | Gymshark | **PASS** | *"Your focus on global promotional sends aligns perfectly with our expertise in optimizing pre-send QA processes."* |
| `06` | Factorial | **PASS** | *"Improving your HubSpot MQL-to-SQL routing speed can enhance your lead management across EU markets, aligning perfectly with your growth goals."* |
| `07` | Qonto | **PASS** | *"Your focus on managing finances aligns perfectly with improving HubSpot field hygiene and UTM attribution for better insights."* |
| `08` | Brevo | **PASS** | *"Your focus on benchmarking AI search visibility aligns perfectly with Brevo's capabilities in data management and customer activation."* |
| `02` | Cortilia | **FAIL (`language_match`)** | *"La tua attenzione alla freschezza e alla qualità dei prodotti è fondamentale, e possiamo aiutarti a gestire le promozioni CRM in caso di ritardi nelle consegne."* *(Italian homepage overrode English headline)* |
| `12` | Fatture in Cloud | **FAIL (`language_match`)** | *"Ridurre il tempo di risposta per le demo di contabilità è cruciale per migliorare l'efficienza e la soddisfazione del cliente con Fatture in Cloud."* *(Italian homepage overrode English headline)* |

---

## Reproduce

```bash
node scripts/evaluate-drafts.mjs data/benchmark-drafts-gpt4omini.json data/live-e2e-run.json
```
