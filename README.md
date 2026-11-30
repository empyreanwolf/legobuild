# Box to Bot

Type a LEGO set number: the app checks which builds the box can make (robot, monster, animal, dinosaur, car, plane, boat, spaceship, house, castle tower, blaster), rates each, and builds a random one from only those bricks, with 3D step-by-step instructions.

- Parts lists come from the [Rebrickable API](https://rebrickable.com/api/).
- Body plans: walker robot, tank-bot, four-legged beast, crawler, blob monster.
- Models are mirror-symmetric. Every piece sits on studs (at least half of it supported) or hangs under another piece, in step order. Slopes, tiles and Technic beams only go where nothing is built on top.
- Real LEGO 3D shapes load from the LDraw parts library (toggle "Simple blocks" to switch off).
- Size picker (tiny to huge) and "Print / PDF" for a printable instruction book.
- My boxes: every set you add is saved in the browser. Tick boxes to put them in the pile (all their bricks are combined), untick to leave them out, × to forget one.
- The size menu shows how many pieces each size uses for the current pile. "Fit the box" picks a size from how many usable bricks you have.
- Opens on the finished model; tap Start building for the steps. Black and very dark parts are drawn as charcoal with light outlines so they stay readable.
- Technic style: 3D models built middle-out from criss-crossed layers of beams pinned together (thick bodies, thinner heads/arms/tails, legs on the outside layers; cars get axles running through the body). L-shaped beams wrap outside corners, bent beams angle up for tails and fins, angled axle-pin connectors, hinges and pipes click in on top, armour panels clip on the sides, pin connectors become bolts, and cars get a crank handle that drives the back wheels through two meshing gears ("Turn the crank" animates it at the real gear ratio) (robot, monster, animal, dinosaur, car with wheels, spaceship). Steps go "push in the pins", then "add the next layer". Technic-heavy boxes start in this style; switch with Bricks / Technic.
- Hybrid joints in brick builds: if the pile has Technic bricks, cars get wheels on axle pins through them, and robots get beam arms pinned at the shoulders.
- Links like `/?set=31058-1&mode=robot&seed=123` always rebuild the same model.

## Deploy on Vercel

1. Vercel → Add New → Project → import `empyreanwolf/legobuild` (framework: Vite, auto-detected).
2. Settings → Environment Variables → add `REBRICKABLE_KEY` = your Rebrickable API key.
3. Deploy. (If you add the key after the first deploy, redeploy once.)

Without the env var, the app asks for a key and keeps it in that browser only.

## Local dev

```
npm install
echo REBRICKABLE_KEY=your_key > .env.local
npm run dev
```

`npm test` runs the generator against saved Rebrickable responses (pass a folder path).

## Files

- `api/set.js` – serverless function: set number → compact parts list
- `src/parts.js` – sorts parts into bricks, plates, tiles, slopes, beams and decorations
- `src/generator.js` – body plans and the brick placer
- `src/technic.js` – Technic style: beam layers and pins
- `src/render.js` – three.js viewer and step animation
- `src/main.js` – UI
- Red arrows point at where each new brick goes, like a real instruction booklet (also in the printed PDF).

Brick builds end with a detail pass that uses hinges, panels, pipes (hoses, nozzles, engine parts), pin\/axle connectors, bushes, gears and track pads.

Scan a photo: pick a photo of a LEGO model, choose Claude, ChatGPT or Gemini (paste your own API key, saved in this browser only, or set `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY` in Vercel), or use the free colours-only mode. The AI lists the bricks it can see; you can fix the counts, then "Build it in 3D" saves the pile to My boxes and builds a similar model with step-by-step instructions.

Loose pieces: in the scan dialog choose "Loose pieces" and photograph a pile of bricks. The AI counts them and adds them to one "My pieces" box (each photo adds to it), which you can build from alone or with your sets.

Sandbox: the Sandbox button builds with every common part in colours you pick (body, armour, trim, frame), no box limits. The "Jointed mech" kind makes a posable-frame style mech: ball-joint spine, knees, hips and elbows, armour plates, a shield and a sword. The scan dialog's "Sandbox" tick rebuilds a photographed model the same way, using its colours. Any box can also offer the Jointed mech if it has the right brick sizes.

Bigger sizes add variety, not just scale: a creative detail pass covers exposed studs with parts the model hasn't used yet (plates, tiles, slopes, in mirrored pairs), and the part picker rotates through different parts. The summary line shows how many different parts a build uses.
