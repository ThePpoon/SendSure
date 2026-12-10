# ThaiGuard evaluation report

Generated 2026-12-09T23:20:01.000Z · 300 synthetic samples (468 PII spans, 96 hard negatives) · ML threshold 0.5 (q4, CPU)

Modes: **rules-only** = L1 regex/checksum · **local** = L1 + L2 Thai heuristics · **ml-only** = openai/privacy-filter alone (what LogosGuard ships) · **hybrid-raw** = local + ML as-is · **hybrid** = local + ML after the sanity checks in src/detectors/mlFilter.ts (what ThaiGuard ships).

> Caveat: synthetic data from our own templates. Treat these numbers as regression tests and a direction, not as real-world accuracy.

## Summary

| Mode | Leak-free recall | Partial recall | Precision | Clean hard-negatives | Fully clean samples | Latency p50 / p95 |
|---|---|---|---|---|---|---|
| **rules-only** | 56.4% | 56.4% | 100.0% | 100.0% | 52.0% | 0.04 / 0.17 ms |
| **local** | 99.8% | 99.8% | 100.0% | 100.0% | 99.7% | 0.09 / 0.28 ms |
| **ml-only** | 79.5% | 85.3% | 89.9% | 70.8% | 60.7% | 562.39 / 866.18 ms |
| **hybrid-raw** | 100.0% | 100.0% | 89.8% | 70.8% | 84.0% | 562.59 / 866.64 ms |
| **hybrid** | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 562.63 / 866.46 ms |

## By template

Positive templates: leak-free share of their PII spans. Negative templates: share of samples with no detection at all.

| Template | rules-only | local | ml-only | hybrid-raw | hybrid |
|---|---|---|---|---|---|
| th-medical | 66.7% | 100.0% | 75.0% | 100.0% | 100.0% |
| th-job-letter | 50.0% | 100.0% | 89.6% | 100.0% | 100.0% |
| th-bank-transfer | 50.0% | 100.0% | 54.2% | 100.0% | 100.0% |
| th-form | 60.0% | 100.0% | 91.7% | 100.0% | 100.0% |
| th-hr-no-title | 0.0% | 100.0% | 75.0% | 100.0% | 100.0% |
| th-credit-card | 50.0% | 100.0% | 83.3% | 100.0% | 100.0% |
| th-patient-list | 50.0% | 100.0% | 72.9% | 100.0% | 100.0% |
| th-code-secret | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| th-env-secret | 100.0% | 100.0% | 0.0% | 100.0% | 100.0% |
| en-refund | 66.7% | 97.2% | 100.0% | 100.0% | 100.0% |
| en-patient | 33.3% | 100.0% | 100.0% | 100.0% | 100.0% |
| en-api-key | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| mix-meeting | 50.0% | 100.0% | 91.7% | 100.0% | 100.0% |
| mix-romanized | 50.0% | 100.0% | 83.3% | 100.0% | 100.0% |
| adv-thai-digits | 100.0% | 100.0% | 0.0% | 100.0% | 100.0% |
| adv-zero-width | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| adv-no-space-address | 0.0% | 100.0% | 91.7% | 100.0% | 100.0% |
| neg-quality | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-order-id | 100.0% clean | 100.0% clean | 0.0% clean | 0.0% clean | 100.0% clean |
| neg-git | 100.0% clean | 100.0% clean | 58.3% clean | 58.3% clean | 100.0% clean |
| neg-meeting-date | 100.0% clean | 100.0% clean | 8.3% clean | 8.3% clean | 100.0% clean |
| neg-edu-zone | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-price | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-employer | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-en-generic | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |

## Breakdown

### rules-only

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 144 | 0.0% | 0.0% |
| PHONE | 96 | 100.0% | 100.0% |
| THAI_ID | 48 | 100.0% | 100.0% |
| ADDRESS | 48 | 0.0% | 0.0% |
| EMAIL | 36 | 100.0% | 100.0% |
| SECRET | 36 | 100.0% | 100.0% |
| DATE | 24 | 100.0% | 100.0% |
| BANK_ACCOUNT | 12 | 100.0% | 100.0% |
| ACCOUNT | 12 | 0.0% | 0.0% |
| CARD | 12 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 312 | 53.8% | 53.8% |
| mix | 72 | 66.7% | 66.7% |
| en | 84 | 57.1% | 57.1% |

### local

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 144 | 99.3% | 99.3% |
| PHONE | 96 | 100.0% | 100.0% |
| THAI_ID | 48 | 100.0% | 100.0% |
| ADDRESS | 48 | 100.0% | 100.0% |
| EMAIL | 36 | 100.0% | 100.0% |
| SECRET | 36 | 100.0% | 100.0% |
| DATE | 24 | 100.0% | 100.0% |
| BANK_ACCOUNT | 12 | 100.0% | 100.0% |
| ACCOUNT | 12 | 100.0% | 100.0% |
| CARD | 12 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 312 | 100.0% | 100.0% |
| mix | 72 | 100.0% | 100.0% |
| en | 84 | 98.8% | 98.8% |

### ml-only

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 144 | 72.9% | 77.1% |
| PHONE | 96 | 87.5% | 87.5% |
| THAI_ID | 48 | 58.3% | 66.7% |
| ADDRESS | 48 | 93.8% | 95.8% |
| EMAIL | 36 | 94.4% | 100.0% |
| SECRET | 36 | 66.7% | 100.0% |
| DATE | 24 | 87.5% | 95.8% |
| BANK_ACCOUNT | 12 | 100.0% | 100.0% |
| ACCOUNT | 12 | 58.3% | 58.3% |
| CARD | 12 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 312 | 75.0% | 79.2% |
| mix | 72 | 75.0% | 94.4% |
| en | 84 | 100.0% | 100.0% |

### hybrid-raw

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 144 | 100.0% | 100.0% |
| PHONE | 96 | 100.0% | 100.0% |
| THAI_ID | 48 | 100.0% | 100.0% |
| ADDRESS | 48 | 100.0% | 100.0% |
| EMAIL | 36 | 100.0% | 100.0% |
| SECRET | 36 | 100.0% | 100.0% |
| DATE | 24 | 100.0% | 100.0% |
| BANK_ACCOUNT | 12 | 100.0% | 100.0% |
| ACCOUNT | 12 | 100.0% | 100.0% |
| CARD | 12 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 312 | 100.0% | 100.0% |
| mix | 72 | 100.0% | 100.0% |
| en | 84 | 100.0% | 100.0% |

### hybrid

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 144 | 100.0% | 100.0% |
| PHONE | 96 | 100.0% | 100.0% |
| THAI_ID | 48 | 100.0% | 100.0% |
| ADDRESS | 48 | 100.0% | 100.0% |
| EMAIL | 36 | 100.0% | 100.0% |
| SECRET | 36 | 100.0% | 100.0% |
| DATE | 24 | 100.0% | 100.0% |
| BANK_ACCOUNT | 12 | 100.0% | 100.0% |
| ACCOUNT | 12 | 100.0% | 100.0% |
| CARD | 12 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 312 | 100.0% | 100.0% |
| mix | 72 | 100.0% | 100.0% |
| en | 84 | 100.0% | 100.0% |

## ML spans dropped by the sanity checks (hybrid)

"On real PII" = the dropped span overlapped a gold span (the filter removed something real; the local layers may still have covered it).

| Reason | Dropped | On real PII |
|---|---|---|
| thai-overlaps-local | 138 | 138 |
| business-reference | 24 | 0 |
| digits-only-address | 14 | 7 |
| date-not-personal | 7 | 2 |
| hex-hash | 5 | 0 |
| too-few-digits | 3 | 3 |
| no-content | 3 | 2 |
| thai-form-word | 2 | 0 |
| thai-mid-word | 2 | 0 |
| thai-no-address-anchor | 2 | 0 |

## Misses and false positives (local / hybrid, first 80)

| Mode | Kind | Covered | Text | Template |
|---|---|---|---|---|
| local | PERSON | 0% | `Grace Wilson` | en-refund |
