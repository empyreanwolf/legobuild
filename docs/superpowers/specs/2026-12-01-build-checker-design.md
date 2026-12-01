# Build checker design (approved 2026-12-01)

**Why:** models look right from far but have floating pieces and parts joined in impossible ways. Builders place pieces by rough position and never check that studs/sockets line up.

**Goal:** every piece must really attach (stud on stud lattice, or ball/pin/axle gripped), and no two pieces occupy the same space. Long-term fix, not per-screenshot patches.

**Non-goals:** changing the look of models just to pass; per-kind hacks.

**Approaches considered:** (1) patch per screenshot; (2) hand-designed robot templates; (3) a build checker. Chosen: 3 first, then use it as the acceptance test while rewriting builders (templates for robots as the first rewrite).

**Design:** `src/validate.js` (`analyze`, `snapToLattice`, `cleanBuild`), `scripts/check-kinds.js` (per-kind report, `--strict` fails on any dirty build).

**Finding (v1.14.0):** the grid builder (plane) passes 100%. The world-placed builders (robot/mech, car, spaceship, house, castle, boat, blaster, creatures) fail: most limb/neck pieces are spaced about 1.1-1.3 instead of exactly 1.2, tilted without a joint, or one layer is missing. Gating on the checker now would shrink models to about 10%, so it is measure-only for now; builders get rewritten one kind at a time until `check-kinds --strict` passes for that kind.

**v1.15.0:** the checker is now the gate in `attempt()`. A world-placed build is accepted only if `analyze` finds no floating pieces and no overlaps; otherwise the next plan or the grid fallback is used (mech now falls back to biped/tank). Result: 0 dirty builds on every kind (`node scripts/check-kinds.js --strict`). Cost: all world-placed builders currently fail the gate, so models are simpler. As each builder is rewritten to pass, it comes back automatically. Order: robot/mech, boat, car, spaceship, then creatures.
