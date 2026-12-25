# Neon Inferno

**[Play the game](https://neon-inferno.vercel.app/game.html)** or [watch the film](https://neon-inferno.vercel.app). Pushes to `main` update the live site.

A 10-second, 1080p60 cinematic in Three.js. All geometry, textures and effects are procedural.

    npm install
    npm run dev        # preview page with timeline: http://localhost:5178
    npm run export     # re-render public/neon-inferno.mp4 (needs Google Chrome)
    npm run sound      # rebuild only the soundtrack and remux it (about 3 s)
    npm run stills -- stills/out 3.3 7.3 9.25   # stills at given times
    node tools/determinism.mjs                  # same time in, same pixels out

Keys: space play/pause, arrows step a frame (shift: 10), 1-4 jump to a shot.

- `src/story.js`   timing, slow motion, car path, blast schedule
- `src/camera.js`  the four shots
- `src/car.js`     car sculpted as an implicit surface
- `src/city.js`    towers, signs, street furniture, wet highway
- `src/fx.js`      raymarched fire and fog, puffs, sparks, debris
- `tools/sound.mjs` synthesised soundtrack, driven by the same timeline
- `src/engine.js`, `src/post.js`   sub-frame accumulation, reflections, bloom, grade

The film is a pure function of film time, so frames can be drawn in any order.

## The game

`npm run dev`, then http://localhost:5178/game.html. An endless run down the same street: a gunship fires
missiles at painted marks, you steer clear, and one hit ends it.

Drive first plays the film (`public/intro.mp4`, a small copy), then hands over to the game as the car passes the
lens. Skip with the button, Esc or Enter. After re-exporting the film, run `npm run intro` to refresh that copy.

`C` or the on-screen button switches between the chase view and the driver's view.

Keys: left/right or A/D steer, P or Esc pause, M mute, Enter restart. Touch: hold the left or right half.

- `src/game/sim.js`     rules and difficulty, no graphics; refuses to fire a salvo that has no way out
- `src/game/game.js`    ties rules to the scene: endless tiling, effects, wreck, camera
- `src/game/cockpit.js`  driver's view: cabin, yoke, live screens, threat map and alerts
- `src/game/models.js`  gunship, missiles, target marks
- `src/game/audio.js`   live engine, missile and blast synthesis
- `src/game/main.js`    input, score display, menus, automatic resolution

Checks:

    node tools/simtest.mjs          # difficulty and fairness over many simulated runs
    node tools/gametest.mjs outdir  # plays it in Chrome: controls, pause, frame rate, death, restart
    node tools/viewtest.mjs outdir  # driver's view: alerts lead to safety, switching, frame rate
    node tools/introtest.mjs outdir # opening film, handover, skip, missing-video fallback
    node tools/filmhash.mjs         # confirms shared code edits left the film's frames unchanged
