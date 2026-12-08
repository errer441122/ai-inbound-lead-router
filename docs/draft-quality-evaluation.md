# Opening Draft (`personalized_hook`) Quality Evaluation

The workflow generates a 1-sentence Sales opener (`personalized_hook`) for Tier 1 leads so a rep can review and edit it before replying. Because routing accuracy alone does not prove that generated drafts are usable or safe, [`scripts/evaluate-drafts.mjs`](../scripts/evaluate-drafts.mjs) audits every generated draft across **8 deterministic QA checks** on all **86 records** (`51 unseen` + `30 company cases` + `5 live HubSpot E2E`).

---

## Automated QA Checks (`scripts/evaluate-drafts.mjs`)

1. **`no_leak_on_non_sales`**: Non-Sales routes (`marketing_nurture`, `self_serve_nurture`, `needs_human_review`) must carry an empty `personalized_hook`.
2. **`non_empty_on_sales`**: Every `sales_fast_track` lead must produce a draft.
3. **`length_bounds`**: Concise 1–2 sentences (`50–260` characters).
4. **`language_match`**: Italian inbound messages must receive an Italian opener; English messages must receive an English opener.
5. **`zero_cliches_or_placeholders`**: Blocks robotic templates (*"hope this email finds you well"*, *"game-changer"*, *"synergy"*, `[Name]`, `{{...}}`).
6. **`third_person_company_summary_not_opener`**: Flags Wikipedia-style third-person bios (*"Company X offers..."*, *"Company X specializes in..."*).
7. **`context_grounded` + `zero_ungrounded_numbers`**: Requires at least 2 meaningful overlapping tokens (`>= 4` chars) with the lead's message or fetched homepage excerpt, and flags large numbers (`>= 4` digits) absent from the source input.
8. **`slack_safe_hygiene`**: No raw URLs (`https://`), Slack mention tokens (`<!channel>`, `<@U...>`), or prompt-injection tokens.

---

## Measured Results (`gpt-4o-mini`, leak-free rubric, `2026-12-08`, n = 86 records)

| Dataset | Non-Sales Zero Leak | Sales Drafts Evaluated | Strict All-8 Pass | Main Failure Mode |
| --- | ---: | ---: | ---: | --- |
| **51 Unseen Messages** (`unseen-drafts-gpt4omini.json`, EN fixture homepage) | **40 / 40 (100%)** | 11 *(8 EN, 3 IT)* | **10 / 11 (90.9%)** | 1 Italian draft (`unseen 26`) had `overlap=1` (`"CRM"` is 3 chars) |
| **30 Company Cases** (`benchmark-drafts-gpt4omini.json`, live homepages from IT IP) | **16 / 16 (100%)** | 14 *(all EN headlines)* | **5 / 14 (35.7%)** | **8 / 14** failed `language_mismatch(msg=en, hook=it)` + 1 `overlap=0` (`07 Qonto`, also IT) |
| **5 Live HubSpot E2E** (`live-e2e-run.json`, Italian messages + `velasca.com`) | **4 / 4 (100%)** | 1 *(IT)* | **1 / 1 (100%)** | None |
| **Total across all 86 records** | **60 / 60 (100%)** | **26** | **16 / 26 (61.5%)** | Geo-localized Italian homepage HTML overrode English headlines |

### Controlled finding: why language drift happened on real homepages, not unseen messages
- On the **51 unseen messages** (where the fixture homepage was English), `gpt-4o-mini` matched **11 / 11 (100%)** inbound message languages — **8/8 English** and **3/3 Italian** — with **0 clichés, 0 third-person bios, 0 invented numbers**, and **10/11 strict pass**.
- On the **30 real company homepages** fetched live from an Italian IP, `9 / 14` English headlines received Italian openers (`Velasca`, `Cortilia`, `Huel`, `Factorial`, `Qonto`, `Pipedrive`, `Fatture in Cloud`, `Pennylane`, `Casavo`) because 2,500 chars of geo-localized Italian homepage HTML outweighed a 10-word English headline.
- **Concrete production fix:** compute a deterministic `message_language` tag in Node 2 (`Normalize Lead & Extract Domain`) and enforce it either in the prompt JSON input or as a post-generation check before Slack delivery.
- **Earlier bugs caught & fixed via this evaluator:** on the first pass, Case `04` (`confidence=75`) leaked a Sales draft onto `needs_human_review` (fixed in Node 8: strip `personalized_hook` whenever `score < 80`, regression-tested in [`tests/qualification-parser.mjs`](../tests/qualification-parser.mjs)), and 13/15 drafts were third-person Wikipedia summaries (fixed in Node 7: `0/26` third-person bios after the fix).

---

## Sample Real Generated Drafts (`gpt-4o-mini`, `2026-12-08`)

| Source & Case | Status | Generated Opening Draft (`personalized_hook`) |
| --- | --- | --- |
| `unseen 01` (EN) | **PASS** | *"Sarah, your need for a custom CRM setup aligns perfectly with our expertise in enhancing e-commerce operations."* |
| `unseen 02` (EN) | **PASS** | *"Mike, addressing your urgent need for fixing broken marketing automation, we specialize in optimizing such systems for SaaS companies like TechFlow."* |
| `unseen 03` (EN) | **PASS** | *"Elena, your focus on redesigning customer journey emails aligns perfectly with our expertise in enhancing CRM strategies for subscription software."* |
| `unseen 05` (EN) | **PASS** | *"I see that Acme provides subscription software, and improving your lead scoring model could enhance your customer acquisition strategy."* |
| `unseen 29` (IT) | **PASS** | Italian draft matching Italian inbound CRM inquiry (`acme.example` EN fixture homepage). |
| `unseen 26` (IT) | **FAIL (`overlap=1`)** | *"Capisco che stai cercando uno CRM per il tuo e-commerce, e possiamo aiutarti a trovare la soluzione giusta."* *(copied sender's typo `"uno CRM"`)* |
| `case 02` Cortilia (EN msg / IT site) | **FAIL (`language_match`)** | *"Capisco che la gestione delle promozioni CRM è cruciale quando le consegne di generi alimentari freschi sono in ritardo."* |

---

## Reproduce

```bash
node scripts/evaluate-drafts.mjs data/unseen-drafts-gpt4omini.json data/benchmark-drafts-gpt4omini.json data/live-e2e-run.json
```
