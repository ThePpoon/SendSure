# ThaiGuard evaluation report

Generated 2026-12-09T23:19:59.657Z · 172 synthetic samples (0 PII spans, 172 hard negatives) · ML threshold 0.5 (q4, CPU)

Modes: **rules-only** = L1 regex/checksum · **local** = L1 + L2 Thai heuristics · **ml-only** = openai/privacy-filter alone (what LogosGuard ships) · **hybrid-raw** = local + ML as-is · **hybrid** = local + ML after the sanity checks in src/detectors/mlFilter.ts (what ThaiGuard ships).

> Caveat: synthetic data from our own templates. Treat these numbers as regression tests and a direction, not as real-world accuracy.

## Summary

| Mode | Leak-free recall | Partial recall | Precision | Clean hard-negatives | Fully clean samples | Latency p50 / p95 |
|---|---|---|---|---|---|---|
| **rules-only** | — | — | — | 100.0% | 100.0% | 0.03 / 0.17 ms |
| **local** | — | — | — | 100.0% | 100.0% | 0.08 / 0.31 ms |
| **ml-only** | — | — | 0.0% | 90.7% | 90.7% | 165.25 / 260.23 ms |
| **hybrid-raw** | — | — | 0.0% | 90.7% | 90.7% | 165.32 / 260.29 ms |
| **hybrid** | — | — | — | 100.0% | 100.0% | 165.38 / 260.36 ms |

## By template

Positive templates: leak-free share of their PII spans. Negative templates: share of samples with no detection at all.

| Template | rules-only | local | ml-only | hybrid-raw | hybrid |
|---|---|---|---|---|---|
| work | 100.0% clean | 100.0% clean | 66.7% clean | 66.7% clean | 100.0% clean |
| travel | 100.0% clean | 100.0% clean | 90.0% clean | 90.0% clean | 100.0% clean |
| money | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| health | 100.0% clean | 100.0% clean | 87.5% clean | 87.5% clean | 100.0% clean |
| study | 100.0% clean | 100.0% clean | 90.9% clean | 90.9% clean | 100.0% clean |
| law | 100.0% clean | 100.0% clean | 85.7% clean | 85.7% clean | 100.0% clean |
| food | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| shopping | 100.0% clean | 100.0% clean | 83.3% clean | 83.3% clean | 100.0% clean |
| daily | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| en-work | 100.0% clean | 100.0% clean | 87.5% clean | 87.5% clean | 100.0% clean |
| en-life | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| code | 100.0% clean | 100.0% clean | 94.4% clean | 94.4% clean | 100.0% clean |
| code-th | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| mixed | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| tricky | 100.0% clean | 100.0% clean | 86.7% clean | 86.7% clean | 100.0% clean |
| en-tricky | 100.0% clean | 100.0% clean | 90.0% clean | 90.0% clean | 100.0% clean |

## Breakdown

### rules-only

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|


| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|


### local

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|


| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|


### ml-only

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|


| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|


### hybrid-raw

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|


| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|


### hybrid

| Gold type | Count | Leak-free recall | Partial recall |
|---|---|---|---|


| Language | Count | Leak-free recall | Partial recall |
|---|---|---|---|


## ML spans dropped by the sanity checks (hybrid)

"On real PII" = the dropped span overlapped a gold span (the filter removed something real; the local layers may still have covered it).

| Reason | Dropped | On real PII |
|---|---|---|
| thai-no-address-anchor | 5 | 0 |
| date-not-personal | 4 | 0 |
| business-reference | 3 | 0 |
| too-few-digits | 2 | 0 |
| arithmetic | 2 | 0 |
| thai-mid-word | 1 | 0 |
| name-has-digits | 1 | 0 |
| thai-too-short | 1 | 0 |
| hex-hash | 1 | 0 |
| thai-building-only | 1 | 0 |

## Misses and false positives (local / hybrid, first 80)

| Mode | Kind | Covered | Text | Template |
|---|---|---|---|---|
