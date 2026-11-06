# EWS evaluation

Run date 2026-10-30: 12137 alerts over 128 UKO (94.8 per UKO over the whole period). GARCH fits: 1621 converged, 11 skipped.

Data is synthetic, and the limits were chosen with the same scenarios used here, so these figures show the pipeline works as designed and are not real detection accuracy. GARCH parameters are fitted on the full sample; the regime threshold uses past values only.

## Days under a band alert, % per scenario (offices with the metric only)

| Skenario | DPK | Kredit | NPL | Kol-2 | CoF | CoC | CIR | CKPN |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dana_mahal | 1.5 | 0.8 | 1.6 | 1.6 | 1.9 | 1.4 | 1.6 | 0.1 |
| dpk_menurun | 2.1 | 1.0 | 1.8 | 1.7 | 2.0 | 1.5 | 1.7 | 0.0 |
| korporat_volatil | 1.5 | 1.3 | 1.6 | 1.9 | 1.7 | 1.3 | 1.9 | 0.1 |
| kredit_memburuk | 1.5 | 1.2 | 1.8 | 2.2 | 1.8 | 2.0 | 1.8 | 0.0 |
| pemulihan | 1.7 | 1.0 | 1.3 | 1.6 | 1.5 | 1.1 | 1.7 | 0.0 |
| sehat | 1.6 | 1.1 | 1.7 | 1.7 | 1.6 | 1.4 | 1.8 | 0.1 |
| tidak_efisien | 1.6 | 1.2 | 1.8 | 1.9 | 1.8 | 1.2 | 2.1 | 0.0 |
| tumbuh_agresif | 1.4 | 0.4 | 1.9 | 2.0 | 1.4 | 1.6 | 1.6 | 0.1 |

## Days under a drift alert, % per scenario (offices with the metric only)

| Skenario | DPK | Kredit | NPL | Kol-2 | CoF | CoC | CIR | CKPN |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dana_mahal | 10.1 | 0.0 | 0.0 | 6.7 | 16.6 | 19.2 | 34.6 | 0.0 |
| dpk_menurun | 29.1 | 0.4 | 1.9 | 2.3 | 0.1 | 19.3 | 18.7 | 0.0 |
| korporat_volatil | 28.0 | 1.2 | 0.7 | 4.3 | 0.6 | 25.0 | 10.6 | 0.0 |
| kredit_memburuk | 21.6 | 1.3 | 48.1 | 54.5 | 0.0 | 62.0 | 29.3 | 0.0 |
| pemulihan | 14.0 | 0.5 | 82.8 | 51.5 | 1.4 | 46.3 | 34.1 | 0.0 |
| sehat | 12.5 | 0.1 | 1.1 | 1.6 | 0.0 | 20.5 | 15.9 | 0.0 |
| tidak_efisien | 9.0 | 0.0 | 0.0 | 0.7 | 0.0 | 16.9 | 93.9 | 0.0 |
| tumbuh_agresif | 3.2 | 0.0 | 13.5 | 26.8 | 0.0 | 52.4 | 0.0 | 0.0 |

## Next-day forecast backtest (warn at 50% or more)

A warning on day T-1 counts as proven when an office inside the limit crosses it on day T. Recall is the share of crossings warned one day ahead; base rate is how often an office inside the limit crosses it on a given day. GARCH parameters use the full sample, so these scores are slightly optimistic.

| Metrik | Peringatan | Terbukti | Presisi % | Recall % | Base rate % |
| --- | --- | --- | --- | --- | --- |
| DPK | 207 | 145 | 70.0 | 71.1 | 0.56 |
| Kredit | 14 | 5 | 35.7 | 71.4 | 0.02 |
| NPL | 41 | 22 | 53.7 | 19.8 | 0.35 |
| Kol-2 | 145 | 49 | 33.8 | 14.6 | 1.08 |
| CoF | 9 | 6 | 66.7 | 66.7 | 0.02 |
| CoC | 447 | 253 | 56.6 | 66.2 | 1.76 |
| CIR | 148 | 82 | 55.4 | 30.7 | 0.79 |

## Alerts true on the run date

| Metrik | Aturan | Alert aktif |
| --- | --- | --- |
| cir | drift | 39 |
| cir | regime | 20 |
| ckpn | regime | 2 |
| coc | drift | 59 |
| coc | forecast | 1 |
| coc | regime | 2 |
| cof | drift | 6 |
| dpk | band | 2 |
| dpk | drift | 18 |
| dpk | forecast | 1 |
| dpk | regime | 6 |
| kol2 | band | 1 |
| kol2 | drift | 19 |
| kol2 | regime | 8 |
| kredit | regime | 35 |
| npl | band | 1 |
| npl | drift | 20 |
| npl | regime | 43 |
