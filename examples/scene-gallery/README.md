# Scene gallery

Unity-style scenes built only from catalog components, one area per stage of the [Unity benchmark](../../docs/benchmark-unity.md). A toolbar cuts the camera between scenes, and a status bar reports what happens.

It is a benchmark check: its tests fail if a catalog component tagged `unity` is not used in it.

## Scenes so far

- **A · 2D physics**:
  - stacked crates, bouncing balls on a ramp, and a capsule
  - a pendulum chain (distance joints), a spring weight, and a seesaw (hinge)
  - an updraft (area effector) and a pool (buoyancy effector)
  - a laser (raycast)
  - a character (character controller) that walks with the arrow keys, jumps with Space, and picks up a coin (trigger)
- **A · 3D physics**: a pyramid of crates, bouncing spheres, a capsule, and bodies dropped from the toolbar.
- **B · Animation & effects**:
  - a robot whose Animator blends stand, walk, and run by a speed parameter, and jumps on a trigger with a clip event that bursts sparkles; its head follows by a parent constraint
  - a fly on a path with a trail, which eyes and a turret look at
  - a sprite-sheet coin and billboard trees
  - a fountain, fire, and star particles
  - a looped line, and a ball that switches LOD levels as it moves away
- **C · Audio**:
  - a radio playing music flat (2D) through the "music" mixer group
  - a car whose engine (low-pass filtered) pans and fades as it drives past
  - a walker carrying the AudioListener in and out of a cave with a reverb zone and dripping water (echo filter)
  - a bell rung by PlayOneShot
  - toolbar toggles that mute the music group and switch the engine filter

  Browsers only start sound after a click or key press. Until then the status bar says "click to enable sound".
- **D · World & navigation**:
  - a noise terrain with height-colored layers, trees, and grass swaying in the wind; a maze tilemap
  - a navmesh baked from the physics world, and three agents walking between waypoints on the hills and in the maze
  - a cart that carves the navmesh as it moves, and a plank (off-mesh link) over a maze wall
  - chimney smoke blown by a wind zone
  - toolbar: send agents on, a gust, and raising a hill, after which the navmesh is baked again
- **E · UI & events**:
  - three gems the mouse lights and recolors through the physics raycaster (pointer events reach the Thing hit, in every scene)
  - an overlay that fades in only here and lets clicks through elsewhere (canvas group), with rounded corners (mask), growing to fit its content (content size fitter)
  - a 16:5 banner (aspect ratio fitter) and quality check boxes that act as one choice (toggle group)
  - a card to drag into a bin (event triggers and the event system), and a line that reports the last event and fits its text
- **F · Direction**:
  - a train riding a closed spline track with a hill, at an even speed and facing along it
  - an orbit camera (drag and wheel on the view) and a ride camera behind the train (toolbar Ride)
  - a timeline show (toolbar Show): a sign switched on by an activation clip, a spotlight on keyed curves, and confetti and status cues on signals

## Run

```bash
npm run scene:build      # dist/scene-gallery.html: one offline file, open it from file://
npm run scene:test       # headless tests (ui-memory, renderer-memory, scripted input)
npm run scene:smoke:web  # real Chromium from file://: WebGL drawing, keyboard, mouse picking and drag and drop, toolbar (Playwright)
```

## How it is put together

- `things.ts` — every object as data. A physics object is a Thing with these components:
  - `transform` and `collider`
  - optionally `rigidbody` and `joint` / `effector`
  - `shape-renderer` to draw it

  The UI frame (toolbar, view, status bar) uses the Delphi-benchmark controls; three.js draws in the `viewport-3d` control.
- `components/scene-director` — the app's glue:
  - camera cuts and drops
  - input to the character controller
  - the laser raycast and its hit marker
  - stage E: gem highlights, the dragged card, and the overlay's fade
  - stage F: which camera rig drives the camera, and starting the show
- `web/main.ts` — the host: ui-dom, renderer-three (drawing in the view control), and the keyboard.
