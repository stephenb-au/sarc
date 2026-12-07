# Decision log

One entry per decision, newest at the bottom. Every Claude Code session ends by appending what was
decided and why. Record the owner's decisions as the owner's; agents may propose but not decide.

Template:

```
## YYYY-MM-DD — <short title>
- **Decision:** what was chosen.
- **Why:** the reason.
- **Alternatives considered:** what was rejected, and why.
- **Decided by:** owner | proposed by agent, approved by owner
```

---

## 2026-11-26 — Test set: two reviews on the same question
- **Decision:** primary correct-answer sets are JAHA 2021 (PMID 34472360) and Eur Respir J 2022
  (PMID 34531273), both on corticosteroid/immunosuppressant therapy for cardiac sarcoidosis.
- **Why:** both open access, same question, so the two human teams' agreement can be compared with Claude's.
- **Alternatives considered:** diagnostic-accuracy reviews (mostly paywalled); J Int Med Res 2025 and
  SVDLD 2020 kept as later test sets.
- **Decided by:** owner

## 2026-11-26 — Method choices for the evaluation
- **Decision:** recall is the primary metric; precision reported as a lower bound; full-text-only
  criteria (SIGN quality) left out of the abstract prompt, with an ablation that adds them back;
  rebuilt searches use PubMed only, with coverage of included studies reported; at least one
  post-training-cutoff test set as a contamination check; the review is never named in the prompt.
- **Why:** included-study lists reflect full-text decisions; Embase isn't freely accessible; both
  primary reviews predate the models' training cutoff.
- **Alternatives considered:** treating all non-included records as true negatives (overstates errors).
- **Decided by:** proposed by agent, approved by owner

## 2026-11-26 — Stack
- **Decision:** TypeScript (strict), pnpm workspace, Node 24 (superseded: Node 26, see 2026-12-07), SST (latest; 4.17.2 at scaffold),
  AWS region ap-southeast-2.
- **Why:** owner's preferred language and package manager; SST keeps infrastructure in TypeScript
  without HashiCorp-licensed tooling.
- **Alternatives considered:** npm; OpenTofu (fine licence-wise, but HCL rather than TypeScript).
- **Decided by:** owner

## 2026-11-26 — Claude access and budget
- **Decision:** Anthropic API direct; US$50/month cap (Console limit + local budget guard).
  Haiku and Sonnet on full sets, Opus on a sample unless budget allows.
- **Why:** matches "a Claude API tool"; keeps cost predictable.
- **Alternatives considered:** Amazon Bedrock; higher caps (US$150, US$300).
- **Decided by:** owner

## 2026-11-26 — Repo visibility and timeline
- **Decision:** private GitHub repo now, public at submission after a history review. Application
  due in 2–4 weeks.
- **Why:** a history review before going public catches anything that shouldn't be there.
- **Alternatives considered:** public from the start; private only.
- **Decided by:** owner

## 2026-11-26 — Later test sets
- **Decision:** after cardiac sarcoidosis, evaluate on pulmonary sarcoidosis reviews and
  mimics-focused reviews.
- **Decided by:** owner

## 2026-12-01 — Working method
- **Decision:** Claude Code on the owner's Mac for building, in short sessions, one per task; planning
  and paper reading can happen in Claude chat. `AGENTS.md` holds standing instructions; this log
  is the handoff between sessions.
- **Why:** long sessions lose detail as context fills.
- **Decided by:** owner

## 2026-12-01 — Plain-language descriptions
- **Decision:** README, package description and AGENTS.md describe the tool in plain English
  (goal, screening, the tool, the test, why it matters), with technical terms defined on first use
  and a "Words used here" glossary. All people-facing text follows this style.
- **Why:** the original one-line description was hard to follow for non-specialists.
- **Decided by:** owner

## 2026-12-01 — Mimics as a core theme
- **Decision:** the fact that sarcoidosis mimics, and is mimicked by, many other conditions is a
  core theme of the project. README gets a prominent "great mimic" section; search combines
  sarcoidosis and mimic terms; screening output records which mimic a study concerns; mimics-focused
  reviews are part of later evaluation. README opening edited by owner; agent tidied wording.
- **Why:** sarcoidosis is diagnosed partly by excluding alternatives, so relevant research is spread
  across literature filed under other conditions' names.
- **Decided by:** owner

## 2026-12-05 — Replace SST with OpenTofu
- **Decision:** infrastructure moves from SST to OpenTofu (1.13.x), with state in a versioned, encrypted
  S3 bucket using S3-native locking. Nothing had been deployed with SST.
- **Why:** SST has been in maintenance mode since its team moved to OpenCode (one release since July
  2026, hundreds of open issues). OpenTofu is Linux Foundation-governed, MPL-licensed and was on the
  original shortlist.
- **Alternatives considered:** AWS CDK (TypeScript, AWS-maintained); Pulumi (TypeScript, closest to SST).
- **Decided by:** owner

## 2026-12-07 — Node 26
- **Decision:** move both projects to Node 26 (`.nvmrc`, `engines >=26`, `@types/node@26`). pnpm comes
  from Corepack (installed separately, since Node 25+ no longer bundles it), pinned by `packageManager`.
  Old global pnpm 8 removed from the owner's machine.
- **Why:** Node 26 has been Active LTS since 28 Oct 2026 (supported to Apr 2029); a mixed pnpm 8/12
  setup broke installs.
- **Decided by:** owner
