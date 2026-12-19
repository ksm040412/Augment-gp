# Rear contact: sporting time study (offline only)

Run `node tools/rear-contact-time-study.mjs` for every fixture, or pass case names such as `steady-lead last-sector-result side-offset`. Results are JSON lines. Run `node --test tests/rear-contact-time-study.test.mjs` for regressions.

The stopwatch study runs the unmodified engine to completion, then compares 0/1/2/3 seconds **on the same recorded stock driving result**. It makes no change to collision impulse, velocity, steering, AI, controls, raw finish times, lap times, or live standings. For the alternate, the front car uses the same per-tick tape and only the rear changes from no braking to cautious braking. A clean-exit comparison requires staying on asphalt without hitting a wall or recovering. The fixture supplies a staged last-sector checkpoint state for its ranking example; eight cars then cross the actual finish line and the actual game returns an eight-entry classification. It is not a full race replay. The projection applies the game's standard 39-point table only after that result exists; incomplete results remain incomplete.

| Case | Zero-second delta | +1 s | +2 s | +3 s |
|---|---:|---:|---:|---:|
| Harbor steady lead, clean exit (A 8.37 s vs braking 8.48 s) | −0.11 s | +0.89 s | +1.89 s | +2.89 s |
| Staged official finish (3.425 s P6 vs braking 3.609 s P7) | P6 / 3 pts | P8 / 1 pt | P8 / 1 pt | P8 / 1 pt |

Negative clean-exit delta means the rear car gets through sooner than cautious braking. The staged official finish delta is **a sensitivity illustration only**: it meets the broader 8 m/s study filter but measures 11.255 m/s normal closing speed, so under the proposed 18 m/s strong gate it receives a warning and stays P6 for all amounts. In contrast, steady lead is 24.750 m/s with 51 ticks of warning and matches the strong gate; +1 s is already enough in that fixture. The AI hairpin meets 18 m/s narrowly (18.030 m/s, 61 ticks) but the stock run spends 3.47 s on grass and hits the wall: do not use it as a clean advantage measurement.

## First trial candidates, not a deployed penalty

- Assess only a same-direction, in-lane, high-energy rear impact (proposed ≥18 m/s normal closing, ≥18 consecutive warning ticks, demonstrated room to brake safely). In this study we additionally require a matched counterfactual that gets through safely. A pedal alone cannot classify a contact. If borderline or proof is incomplete, report only; do not infer intent.
- Exclude side or ambiguous geometry, light contacts, abrupt lead braking from previously similar speeds, and a different contact involving the same cars within 12 ticks either side. Count a continuous event once. Merge additional qualified events by the same driver inside 120 ticks (2 s) anchored on the last accepted incident; a later independent qualifying incident is eligible again. This uses neither human nor AI identity.
- Start with +1 s only on a strongly supported first incident in a reversible trial. In the one staged field, even +1 s cost two places under the broad filter, so the 2/3 s first-incident amounts are not justified. A +2 s escalation for a genuinely separate repeat is an unvalidated escalation candidate, not a measured recommendation. Preserve the original finish times, session order and recording; show adjustments and recalculate points only after classification.
