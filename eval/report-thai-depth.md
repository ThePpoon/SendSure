# ThaiGuard evaluation report

Generated 2026-12-09T23:20:02.250Z · 280 synthetic samples (230 PII spans, 90 hard negatives) · ML threshold 0.5 (q4, CPU)

Modes: **rules-only** = L1 regex/checksum · **local** = L1 + L2 Thai heuristics · **ml-only** = openai/privacy-filter alone (what LogosGuard ships) · **hybrid-raw** = local + ML as-is · **hybrid** = local + ML after the sanity checks in src/detectors/mlFilter.ts (what ThaiGuard ships).

> Caveat: synthetic data from our own templates. Treat these numbers as regression tests and a direction, not as real-world accuracy.

## Summary

| Mode | Leak-free recall | Partial recall | Precision | Clean hard-negatives | Fully clean samples | Latency p50 / p95 |
|---|---|---|---|---|---|---|
| **rules-only** | 13.0% | 13.0% | 100.0% | 100.0% | 39.3% | 0.03 / 0.12 ms |
| **local** | 99.6% | 99.6% | 100.0% | 100.0% | 99.6% | 0.08 / 0.33 ms |
| **ml-only** | 59.1% | 65.2% | 94.5% | 100.0% | 65.4% | 216.69 / 367.06 ms |
| **hybrid-raw** | 99.6% | 99.6% | 93.1% | 100.0% | 93.9% | 216.76 / 367.17 ms |
| **hybrid** | 99.6% | 99.6% | 98.7% | 100.0% | 98.6% | 216.82 / 367.90 ms |

## By template

Positive templates: leak-free share of their PII spans. Negative templates: share of samples with no detection at all.

| Template | rules-only | local | ml-only | hybrid-raw | hybrid |
|---|---|---|---|---|---|
| plate-cue | 0.0% | 100.0% | 60.0% | 100.0% | 100.0% |
| plate-province | 0.0% | 100.0% | 20.0% | 100.0% | 100.0% |
| hn-summary | 0.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| an-discharge | 0.0% | 100.0% | 90.0% | 100.0% | 100.0% |
| line-customer | 0.0% | 100.0% | 40.0% | 100.0% | 100.0% |
| ig-line-caption | 0.0% | 100.0% | 65.0% | 100.0% | 100.0% |
| spelled-phone | 0.0% | 100.0% | 10.0% | 100.0% | 100.0% |
| spelled-id | 0.0% | 100.0% | 30.0% | 100.0% | 100.0% |
| name-listed | 0.0% | 100.0% | 50.0% | 100.0% | 100.0% |
| name-rare | 0.0% | 90.0% | 70.0% | 90.0% | 90.0% |
| name-glued-cue | 0.0% | 100.0% | 0.0% | 100.0% | 100.0% |
| rank-name | 0.0% | 100.0% | 40.0% | 100.0% | 100.0% |
| address-en | 0.0% | 100.0% | 20.0% | 100.0% | 100.0% |
| address-keywordless | 0.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| bank-name | 50.0% | 100.0% | 50.0% | 100.0% | 100.0% |
| promptpay-ewallet | 100.0% | 100.0% | 0.0% | 100.0% | 100.0% |
| licence-housecode | 0.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| student-id | 0.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| sso | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| neg-era | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-phase | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-number-words | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-teacher | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-price | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-trip | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-house-reg | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-words | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| neg-code | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |

## Breakdown

### rules-only

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 60 | 0.0% | 0.0% |
| SOCIAL | 30 | 0.0% | 0.0% |
| PLATE | 20 | 0.0% | 0.0% |
| MEDICAL_ID | 20 | 0.0% | 0.0% |
| THAI_ID | 20 | 50.0% | 50.0% |
| ADDRESS | 20 | 0.0% | 0.0% |
| BANK_ACCOUNT | 20 | 100.0% | 100.0% |
| GOV_ID | 20 | 0.0% | 0.0% |
| PHONE | 10 | 0.0% | 0.0% |
| ACCOUNT | 10 | 0.0% | 0.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 170 | 11.8% | 11.8% |
| mix | 50 | 20.0% | 20.0% |
| en | 10 | 0.0% | 0.0% |

### local

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 60 | 98.3% | 98.3% |
| SOCIAL | 30 | 100.0% | 100.0% |
| PLATE | 20 | 100.0% | 100.0% |
| MEDICAL_ID | 20 | 100.0% | 100.0% |
| THAI_ID | 20 | 100.0% | 100.0% |
| ADDRESS | 20 | 100.0% | 100.0% |
| BANK_ACCOUNT | 20 | 100.0% | 100.0% |
| GOV_ID | 20 | 100.0% | 100.0% |
| PHONE | 10 | 100.0% | 100.0% |
| ACCOUNT | 10 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 170 | 99.4% | 99.4% |
| mix | 50 | 100.0% | 100.0% |
| en | 10 | 100.0% | 100.0% |

### ml-only

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 60 | 46.7% | 48.3% |
| SOCIAL | 30 | 56.7% | 63.3% |
| PLATE | 20 | 40.0% | 50.0% |
| MEDICAL_ID | 20 | 95.0% | 95.0% |
| THAI_ID | 20 | 65.0% | 75.0% |
| ADDRESS | 20 | 60.0% | 85.0% |
| BANK_ACCOUNT | 20 | 40.0% | 45.0% |
| GOV_ID | 20 | 100.0% | 100.0% |
| PHONE | 10 | 10.0% | 20.0% |
| ACCOUNT | 10 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 170 | 63.5% | 67.6% |
| mix | 50 | 52.0% | 56.0% |
| en | 10 | 20.0% | 70.0% |

### hybrid-raw

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 60 | 98.3% | 98.3% |
| SOCIAL | 30 | 100.0% | 100.0% |
| PLATE | 20 | 100.0% | 100.0% |
| MEDICAL_ID | 20 | 100.0% | 100.0% |
| THAI_ID | 20 | 100.0% | 100.0% |
| ADDRESS | 20 | 100.0% | 100.0% |
| BANK_ACCOUNT | 20 | 100.0% | 100.0% |
| GOV_ID | 20 | 100.0% | 100.0% |
| PHONE | 10 | 100.0% | 100.0% |
| ACCOUNT | 10 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 170 | 99.4% | 99.4% |
| mix | 50 | 100.0% | 100.0% |
| en | 10 | 100.0% | 100.0% |

### hybrid

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| PERSON | 60 | 98.3% | 98.3% |
| SOCIAL | 30 | 100.0% | 100.0% |
| PLATE | 20 | 100.0% | 100.0% |
| MEDICAL_ID | 20 | 100.0% | 100.0% |
| THAI_ID | 20 | 100.0% | 100.0% |
| ADDRESS | 20 | 100.0% | 100.0% |
| BANK_ACCOUNT | 20 | 100.0% | 100.0% |
| GOV_ID | 20 | 100.0% | 100.0% |
| PHONE | 10 | 100.0% | 100.0% |
| ACCOUNT | 10 | 100.0% | 100.0% |

| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|
| th | 170 | 99.4% | 99.4% |
| mix | 50 | 100.0% | 100.0% |
| en | 10 | 100.0% | 100.0% |

## ML spans dropped by the sanity checks (hybrid)

"On real PII" = the dropped span overlapped a gold span (the filter removed something real; the local layers may still have covered it).

| Reason | Dropped | On real PII |
|---|---|---|
| thai-overlaps-local | 64 | 64 |
| date-not-personal | 8 | 6 |
| name-has-digits | 6 | 6 |
| too-few-digits | 6 | 6 |
| thai-mid-word | 4 | 0 |
| digits-only-address | 3 | 3 |
| no-content | 2 | 2 |
| digits-only-name | 2 | 2 |
| thai-no-address-anchor | 2 | 0 |

## Misses and false positives (local / hybrid, first 80)

| Mode | Kind | Covered | Text | Template |
|---|---|---|---|---|
| local | PERSON | 0% | `พิชญ์สินี ทองคำ` | name-rare |
| hybrid | FP:PERSON (ml:private_person) | — | `พ้ยาเพนนิซิลลิน` | hn-summary |
| hybrid | FP:PERSON (ml:private_person) | — | `พ้ยาเพนนิซิลลิน` | hn-summary |
| hybrid | PERSON | 0% | `พิชญ์สินี ทองคำ` | name-rare |
| hybrid | FP:PERSON (ml:private_person) | — | `ผู้รับผิดชอบคดี ช่วย` | rank-name |
