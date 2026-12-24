# O1-c P2: reduce the rival's one-frame jump on impact notice

> **사용 안 함 (사용자 결정, 2026-12-24):** 온라인 서버는 Cloudflare로 확정했다([구조와 한도](ONLINE-CLOUDFLARE.md) · [켜는 법](ONLINE-CLOUDFLARE-DEPLOY.md)). 아래 Render 내용은 측정 기록과 설치 자료로만 남긴다. 새로 가입하거나 배포하지 않는다.

PR #141 baseline: `21166e937d6152ba804de0998eec887a0ca67bea`. This change is client presentation only. The original delayed rival was mixed with a more recent self prediction. The authoritative impact then moved the rival representation to a shared pose in one render frame. The reproduced 170 ms rear-impact jump was from −2.992 m to +4.899 m in the observing car's longitudinal frame.

**Chosen:** retain the ordinary buffer at distance. For launched two-car O1-c views, gradually blend toward visualization on a shared time reference between 26 m and 12 m (centre to centre). Project the observed relative velocity for at most 220 ms, using the last real pair if the buffer is starved. Stop that visual extrapolation at the first predicted intersection of the fixed-heading footprints, only when all four axes agree. This bounds which point to show, not where either car drives. Sufficiently clear side-by-side lanes are never clamped by the front/rear axis alone, and opening positions are not pinned. Confirmation still switches to the previous authoritative impact path. No new wire fields, impulses, steering changes, or changes to local pose/camera inputs.

**Rejected:** matching clocks without checking visual overlap. It worsened the largest per-frame displacement from 10.645 m to 14.049 m in the 250 ms ordered-stall fixture; 18 order reversals still occurred on an impact notice. Do not ship that candidate.

## 60 Hz sampled display comparison

Each view uses the difference between displayed rival and displayed self centres, rotated by **displayed self heading**, then takes the Euclidean change across consecutive 60 Hz sampled frames. A notice frame is the first frame with a new authoritative impact marker; no artificial deltas across disconnect/reconnect. These are visual metrics, not displacement in simulation. Max means worst view, not the average across two clients.

| Scene | RTT (ms) | Largest frame change (m), before → after | On notice (m), before → after |
|---|---:|---:|---:|
| Rear | 140 | 6.968 → 1.020 | 6.968 → 0.064 |
| Rear | 170 | 7.892 → 1.066 | 7.892 → 0.064 |
| Corner ram | 140 | 5.833 → 0.705 | 5.833 → 0.001 |
| Corner ram | 170 | 6.605 → 0.705 | 6.605 → 0.001 |
| Rear | 139 / 119 | 6.934 → 0.982 | 6.934 → 0.064 |
| Rear after ordered stall | 170 | 10.645 → 1.835 | 10.645 → 1.835 |
| Side / parallel contact | 170 | 6.017 → 0.080 | 6.017 → 0.028 |
| Countersteer | 170 | 6.338 → 1.675 | 6.338 → 0.729 |
| Head-on | 170 | 4.111 → 2.535 | 4.111 → 0.049 |

- 103 paired scenarios: 13 fixtures each at RTT 0/50/100/140/170/200/250 ms, plus six each at 139/119 and 120/170 ms. Includes sudden brake, evasive pass, sustained clean parallel, spin and damage reconnection, and 380 ms ordered downlink stall. The 103 comparisons are not live WAN trials.
- Worst across all fixtures: any frame 10.645 → 2.535 m; notice frame 10.645 → 1.836 m; order reversals on notice 30 → 0. Maximum before-notice displayed overlap 1.948 → 0.164 m (remaining countersteer, 250 ms); after notice 0.054 → 0.054 m, no case above the existing 0.10 m threshold. This does not guarantee no jump or overlap.
- Clean pass and evasive pass each still reverse order once per view; parallel has zero spurious crossovers. Worst per-fixture close-range relative-position p95 error for clean pass 9.966 → 0.006 m, evasive pass 10.649 → 0.067 m, clean parallel 8.706 → 0 m. Clean and braking fixtures have no overlap. Evasive maximum frame delta 0.874 → 0.881 m.
- Every sampled own pose/heading/velocity (camera/prediction inputs) has the exact same digest. Own pose correction peaks and times are likewise unchanged, including the worst 7.436 m correction and 483.333 ms to get six consecutive frames within 0.25 m of the same-tick server pose. The P2 fix is not an own-camera smoothing change. 212 repeated impact-packet checks and both seats' authoritative state, damage, repair/reconnect and JSON traffic are unchanged.
- Snapshot payload across all fixtures: 13,678,851 bytes in each version (application JSON, not TCP/TLS). No added network calls. Near path uses a single two-car, four-axis numeric sweep independent of server/physics. Five alternating Node runs (37,190 `motion.frame` calls per run): median of run means 18.77 → 17.08 μs; ranges 14.33–21.54 → 15.83–27.21 μs overlap. No measurable claim about mobile GPU/CPU or an overall speedup.
- Node online/unit/static: 69/69; focus solo: 52/52; stock native-heartbeat loopback passes. Two local software Chromium processes rendered actual AG07 cockpit/T-Cam, received the same 411th-tick hit with correct damage HUD and no duplicate damage on reconnect. Separate 667×320 local repair UI verified 50→20 with exactly one reroll and no duplicate after reconnect (stubbed 3D, staged pick). Recommended: independent review, then device check over real Wi-Fi, especially a sharp lane escape and a post-stall head-on. This is not a Render deployment or a Safari FPS result.

## Reproduce

```sh
npm ci --prefix tools/online-o0 --ignore-scripts
# The shallow checkout must include baseline 21166e9.
git show 21166e9:js/online/o1-motion.js > js/online/.o1-motion-baseline.mjs
O1C_MOTION_MODULE=../../js/online/.o1-motion-baseline.mjs node tools/online-o0/o1c-impact-matrix.mjs >/tmp/o1c-before.json
node tools/online-o0/o1c-impact-matrix.mjs >/tmp/o1c-after.json
node tools/online-o0/o1c-compare-render.mjs /tmp/o1c-before.json /tmp/o1c-after.json
rm js/online/.o1-motion-baseline.mjs
node --test tools/online-o0/*.test.mjs tests/static.test.mjs
node tools/online-o0/o1-heartbeat.check.mjs
```

[All 103 paired fixture rows](evidence/online-o1c-render-p2.csv). For CPU sampling, set `O1C_FRAME_COST=1` on both matrix invocations; results include only the existing and new work inside `motion.frame`, not WebGL draw time. The full JSON outputs independently preserve overlap counts, post- and same-tick error, settlement, FPS-independent fixture timings, and per-view order reversals.
