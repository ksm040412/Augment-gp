# Harbor rear-contact study (offline only)

`node tools/rear-contact-study.mjs` prints one JSON object per fixture; pass fixture names to select a subset, e.g. `node tools/rear-contact-study.mjs hairpin-warmup return-bend steady-lead`. `node --test tests/rear-contact-study.test.mjs` checks replay parity and exclusions. Based on Augment GP #104 head e02644f2 (includes main ff2ee22). No runtime file, default balance, UI, AI implementation, scoring, or deployment is changed.

**Reproduction:** an actual game AI leads at 0.84 pace in the two comparison corner fixtures. A no-brake input tape is captured from stock A; B, C and D replay both cars' tick-exact tape from identical initial state, with only the indicated one-shot intervention. The cautious reference starts identically and changes throttle/brake (sensible safe following, not a claim to optimal driving). Other cars are parked away from the initial corner duel; these are segment fixtures, not season simulations or real player replays. The steady-lead fixture uses a scripted constant-ish pace to isolate following/pushing behavior. No augments are active during the segment fixtures, so interactions with the #104 cards are not established.

| Candidate | Test perturbation |
|---|---|
| A | Unmodified collision and driving |
| B | Extra speed loss once: 28% of normal closing speed, capped at 8 m/s |
| C | Player or AI rear car's accelerating input reduced 40% for 1 logical second |
| D | B + C |
| C/D low and high | 0.8 s / 30%, and 1.5 s / 50% |

A conservative study label requires an aligned rear impact, ≥8 m/s normal closing speed, 12 ticks of observable closing while the rear car is still on throttle with adequate braking room at first warning, and no evidence in the fixture of near-simultaneous chain or sudden lead braking from comparable speeds. Side/ambiguous, light, sudden leader braking and chain controls stay unchanged, as does the result when human and AI IDs are swapped. This label is a fixture filter, not a production fault determination. A and C have the same immediate post-collision speed; the C/D acceleration effect begins next tick. No collision evidence means no intervention.

**Representative results** (2s progress in m; time and km/h at the segment exit; dash means not reached within 12s):

| Fixture | A progress / exit | B progress / exit | C progress / exit | D progress / exit | C high progress / exit | D high progress / exit | Clean brake progress / exit |
|---|---|---|---|---|---|---|---|
| Hairpin approach, AI | 82.05 / 10.37s, 129.59 | 81.97 / 10.33s, 74.91 | 81.00 / 10.63s, 105.43 | 80.94 / – | 80.68 / 6.67s, 119.15 | 80.60 / – | 74.22 / 7.80s, 147.88 |
| Return bend, AI | 87.35 / 9.33s, 46.21 | 87.77 / 5.82s, 142.19 | 85.91 / 6.00s, 39.65 | 86.20 / – | 85.43 / – | 85.72 / – | 82.92 / 6.73s, 132.70 |
| Steady scripted lead | 67.27 / 8.37s, 119.01 | 67.28 / 8.30s, 71.45 | 67.27 / 8.37s, 118.97 | 67.28 / 8.28s, 71.47 | 67.27 / 8.33s, 121.91 | 67.28 / 8.27s, 72.85 | 61.84 / 8.47s, 118.55 |

The raw output includes repeated contacts, grass seconds, wall ticks, speed and centerline progress. A rear-hit with no brake removed 41.82 km/h on the hairpin approach and 52.95 km/h on the return bend. That earns earlier progress than braking, but stock runs with excursions lose to clean braking by the exit even though a particular setup with a steady lead yields a small no-brake advantage to the exit. More severe slowing may make a different dirt/track line or additional contact: the hairpin's C high arrives earlier than A or clean braking but has 3 contacts and touches grass; B is faster in the return-bend fixture and also touches grass. Progress or exit speed alone is not a clean race win. This does not measure points or lap results. Neither B nor C nor D consistently makes cautious braking preferable. Use this harness for further replay comparisons, not as a reason to enable a blanket collision penalty.
