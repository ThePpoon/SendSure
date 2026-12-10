# ThaiGuard evaluation report

Generated 2026-12-09T23:20:46.629Z · 50 synthetic samples (0 PII spans, 50 hard negatives) · ML threshold 0.5 (q4, CPU)

Modes: **rules-only** = L1 regex/checksum · **local** = L1 + L2 Thai heuristics · **ml-only** = openai/privacy-filter alone (what LogosGuard ships) · **hybrid-raw** = local + ML as-is · **hybrid** = local + ML after the sanity checks in src/detectors/mlFilter.ts (what ThaiGuard ships).

> Caveat: synthetic data from our own templates. Treat these numbers as regression tests and a direction, not as real-world accuracy.

## Summary

| Mode | Leak-free recall | Partial recall | Precision | Clean hard-negatives | Fully clean samples | Latency p50 / p95 |
|---|---|---|---|---|---|---|
| **rules-only** | — | — | — | 100.0% | 100.0% | 0.03 / 1.30 ms |
| **local** | — | — | — | 100.0% | 100.0% | 0.11 / 2.21 ms |
| **ml-only** | — | — | 0.0% | 92.0% | 92.0% | 154.25 / 197.74 ms |
| **hybrid-raw** | — | — | 0.0% | 92.0% | 92.0% | 154.90 / 197.81 ms |
| **hybrid** | — | — | — | 100.0% | 100.0% | 154.53 / 197.88 ms |

## By template

Positive templates: leak-free share of their PII spans. Negative templates: share of samples with no detection at all.

| Template | rules-only | local | ml-only | hybrid-raw | hybrid |
|---|---|---|---|---|---|
| holdout-th | 100.0% clean | 100.0% clean | 86.7% clean | 86.7% clean | 100.0% clean |
| holdout-en | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |
| holdout-code | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean | 100.0% clean |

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
| thai-no-address-anchor | 2 | 0 |
| too-few-digits | 2 | 0 |
| thai-building-only | 1 | 0 |

## Misses and false positives (local / hybrid, first 80)

| Mode | Kind | Covered | Text | Template |
|---|---|---|---|---|
