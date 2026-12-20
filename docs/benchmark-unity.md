# Benchmark: Unity components

The second benchmark follows Unity's built-in components (the Component menu). Components that duplicate what the catalog already has are left out; the rest were built in six stages (all done), and the scene gallery (`examples/scene-gallery`) uses every one of them.

## What is already covered (not rebuilt)

| Unity | Vibe Prefab |
|---|---|
| GameObject, MonoBehaviour, SendMessage / BroadcastMessage | Thing, Component, `send` / `broadcast` (see ARCHITECTURE.md) |
| Transform | `transform` |
| Camera, Light | `camera`, `light` |
| RenderSettings / Lighting window (background, ambient light, linear fog) | `render-settings` (added for the editor's scene settings; the renderer interface gained `setFog`) |
| MeshFilter + MeshRenderer (primitives) | `shape-renderer` |
| uGUI: Text, Image, RawImage, Button, Toggle, Slider, Scrollbar, Dropdown, InputField, ScrollRect, Layout Groups | `label`, `image`, `button`, `check-box`, `slider`, `combo-box`, `edit`, `panel` (Delphi stage 1) |
| Animation (legacy property curves) | `animation` |
| VideoPlayer | `media-player` |
| Input (keyboard) | `input-keyboard`, `input-scripted` |

## Stages

| Stage | Scope | Status |
|---|---|---|
| A | Physics: rigidbodies, colliders, triggers, raycasts, joints, effectors, character controller | **done** |
| B | Animation and effects: Animator, constraints, ParticleSystem, Trail / Line / Sprite renderers, LOD, billboards | **done** |
| C | Audio: AudioSource (3D), AudioListener, filters, reverb zones | **done** |
| D | Navigation and world: NavMesh, NavMeshAgent / Obstacle, Tilemap, Terrain, WindZone | **done** |
| E | UI and events: CanvasGroup, ContentSizeFitter, AspectRatioFitter, Mask, EventTrigger, physics raycaster, ToggleGroup | **done** |
| F | Direction: Timeline (PlayableDirector), follow / orbit cameras, splines | **done** |

The renderer interface grows with the stages:
- Stage B added textures and sprites, lines and trails, and instanced batches.
- Stage D added custom meshes (shape `mesh`: positions, indices, vertex colors, and a version so renderers rebuild only on change).
- Stage E added picking (`pick`: the nearest drawn object under a point of the view) and the shared camera-ray math (`cameraRay`).

renderer-three and renderer-memory are extended together and pass the same conformance tests.

## Stage F mapping: direction

Direction ties the earlier stages together: a timeline calls any component's actions, camera rigs drive the existing `camera`, and splines move things through their `transform`.

- **Timeline value tracks** use the same sampling as Animator clips (`sampleTrack`), so keys, easing, step keys, and color mixing behave alike.
- **Activation clips** switch something on while they run. By default they send `setVisible` true and false, which shape renderers, controls, and other components already have. Any action can be named instead (camera rigs' `setActive`, for example).
- **Signals** fire only when playback passes them. Scrubbing with `setTime` moves values and activations but fires no signals, as in Unity.
- **Camera rigs take turns.** Only an active rig moves the camera, so several rigs can share one camera. Turning one on snaps it into place, then it eases with its damping.
- The ui event gained `deltaY` for wheel events (zooming the orbit). ui-dom and ui-memory pass it on, and the conformance test checks it.

| Unity | Component | Notes |
|---|---|---|
| PlayableDirector + TimelineAsset | `playable-director` | Tracks: `value` (keyed property of any action), `activation` (clips with enter and exit actions), `signal` (markers); play, pause, resume, stop, setTime, wrap modes none, hold, and loop; `onStopped` |
| Activation track, Animation track, Signal track and SignalEmitter | `playable-director` track kinds | Control tracks (nested timelines, particles) are activation clips with their own enter and exit actions |
| Cinemachine follow camera (Transposer + Composer) | `camera-rig` mode `follow` | Offset (turned with the target's yaw if asked), look offset, damping |
| Cinemachine orbital camera, FreeLook | `camera-rig` mode `orbit` | Yaw, pitch, and distance around a target or point; auto-rotate; drag and wheel on a view element |
| Cinemachine priority / blending between virtual cameras | `camera-rig.active`, `setActive` | One active rig at a time; the newly active one snaps, then eases |
| SplineContainer, SplineExtrude (as a line) | `spline` | Catmull-Rom (with tension) or linear, open or closed; `evaluate` by normalized distance (even speed), `getNearest`, `setKnots`, `setKnot`; draws through a line-renderer |
| SplineAnimate | `spline-animate` | By duration or speed; once, loop, or ping-pong; faces along the curve; play, pause, restart, setNormalizedTime; `onCompleted` |

The scene gallery's stage F area (x = 600):
- A closed track with a hill, drawn through its spline. A train rides it at an even speed, facing along it.
- An orbit camera that turns slowly by itself and by dragging and wheeling on the view, and a ride camera behind the train (toolbar **Ride**). They take the camera only in this scene.
- A timeline show (toolbar **Show**): a sign switches on, a spotlight moves on keyed curves, confetti bursts on signals, and cues reach the status bar.
- The toolbar captions were shortened again ("A 2D"), at a 12 px font, so the toolbar fits 1280 px without scrolling. The smoke test checks it.

Left out of stage F, to come later:
- **Timeline audio tracks and blending between clips** (ease-in and ease-out of overlapping animation clips). Audio is played by signals (`playOneShot`).
- **Bezier knots with tangent handles**, and extruding a spline into a road mesh.
- **Cinemachine noise, dolly tracks, and collision avoidance.**

## Stage E mapping: UI and events

The uGUI controls themselves came with the Delphi benchmark (see the table above). Stage E adds what Unity puts around them: grouping, fitting, clipping, and the event system.

The ui interface grew for this stage:
- `get` also answers `preferred` (the size the content wants: text on one line, child controls by how far they reach), `parent`, and `parentSize` (the room inside the parent). ui-dom measures the real element; ui-memory estimates text at 7 px a character and 18 px a line.

The renderer interface gained `pick` and the shared math behind it:
- `cameraRay(camera, aspect, u, v)` is Camera.ScreenPointToRay for any SceneCamera.
- `pick({ x, y, aspect?, reply })` finds the nearest object of the last draw under a point of the view. Objects are tested by their (rotated, scaled) boxes; instances one by one; lines are skipped.
- renderer-three and renderer-memory share the code (`SceneCollector.pick`), so they answer alike and pass the same conformance test.

Events follow Unity's split:
- `event-trigger` sits on a control. It hears its own element's pointer events.
- `event-system` (one per page) hears the page's pointer and key events. It keeps the selection, turns a press that moves past `dragThreshold` into a drag, finds the drop target, and sends submit, cancel, and move to the selected object.
- This leans on the delivery order noted in CLAUDE.md: element listeners run before page listeners, and each listener's messages are delivered before the next runs. So a press reaches the event system before the page's pointerdown, and a drop target reports itself before the page's pointerup.

| Unity | Component | Notes |
|---|---|---|
| CanvasGroup | `canvas-group` | alpha (as a CSS opacity filter, so it multiplies with the control's own opacity and with enclosing groups), interactable (`inert`), blocksRaycasts (`pointer-events`), `fade` |
| ContentSizeFitter | `content-size-fitter` | unconstrained or preferredSize per direction, padding, min and max; refits every update with `auto`, or on `fit` |
| AspectRatioFitter | `aspect-ratio-fitter` | widthControlsHeight, heightControlsWidth, fitInParent, envelopeParent (centered) |
| Mask, RectMask2D (softness) | `mask` | rect, rounded, ellipse, or an image's alpha; showMaskGraphic; soft edges |
| EventTrigger | `event-trigger` | Entries of event and Handler: pointerEnter / Exit / Down / Up / Click, scroll, beginDrag, drag, endDrag, drop, select, deselect, updateSelected, submit, cancel, move |
| EventSystem + StandaloneInputModule | `event-system` | Selection, drag threshold, drop targets, Enter / Escape / arrow keys |
| PhysicsRaycaster, Physics2DRaycaster | `physics-raycaster` modes `physics`, `physics2d` | The camera ray through the pointer into the physics world (2D: the point on z = 0); sends the hit Thing onPointerEnter / Exit / Down / Up / Click |
| GraphicRaycaster on world objects, Camera.ScreenPointToRay | `physics-raycaster` mode `renderer`, renderer `pick`, `cameraRay` | Hits what was drawn, without colliders |
| ToggleGroup | `toggle-group` | Check boxes as one choice; allowSwitchOff; `setAllTogglesOff` |

The scene gallery's stage E area (x = 500):
- Three gems in the 3D physics world. The raycaster lights the gem under the mouse and recolors a clicked one; it works in every scene.
- An HTML overlay that fades in only for this scene (canvas group) and otherwise lets clicks through. It is masked to rounded corners and grows to fit its content.
- In the overlay: a 16:5 banner (aspect ratio fitter), quality check boxes in a toggle group, a card to drag into a bin (event triggers and the event system), and a line that fits its text.
- The toolbar captions were shortened, with the full names as hints, so the toolbar keeps to one line at 1280 px.

Left out of stage E, to come later:
- **World-space canvases** (UI drawn in the 3D scene) and Canvas render modes; the ui stays an overlay of HTML elements.
- **Navigation between selectables** (Selectable.navigation): move events are sent, but focus does not travel by itself.
- **Pixel-exact picking of meshes and sprites.** `pick` tests boxes.

## Stage D mapping: navigation and world

Terrain and tilemaps build on earlier stages:
- They draw through the renderer's new custom-mesh shape and through instanced batches (from stage B).
- They collide through the physics world. The engine gained a **heightfield** collider: shapes rest on it, slide down it, and characters walk over it; rays hit it.

The navmesh is a grid baked by asking the physics world, so it walks on whatever ground there is (terrain, tile floors, boxes):
- In 3D, each cell casts a ray down onto the ground layers for its height and slope. It then checks the obstacle layers where an agent's body would be.
- In 2D, only the obstacle check is made.
- Paths are A* over the grid plus links, then straightened where a straight walk stays on walkable cells of no higher cost.

| Unity | Component | Notes |
|---|---|---|
| NavMeshSurface + NavMesh.CalculatePath / SamplePosition / Raycast | `nav-mesh` | Grid bake from the physics world (3D xz or 2D xy); agent radius, height, step height, max slope; `bake`, `findPath` (partial paths), `samplePosition`, `raycast` |
| NavMesh areas and costs | `nav-mesh.areas` | Rectangles with a cost |
| NavMeshAgent | `nav-agent` | `setDestination`, `stop` / `resume`, `warp`; speed, acceleration, angular speed, stopping distance, base offset; repaths on an interval; ground height; `onArrived` |
| NavMeshAgent obstacle avoidance | `nav-agent.avoidance` | Keeps apart from nearby agents, which it learns about by reporting to the navmesh, and steps right of agents ahead |
| NavMeshObstacle (carve) | `nav-obstacle` | Box or circle; moves its hole when it moves past moveThreshold |
| OffMeshLink / NavMeshLink | `nav-link` | Two ends (`from`, `to`; `start` is a reserved name), bidirectional, cost, activated |
| Terrain + TerrainData | `terrain` | Heightmap (given or noise-generated with border falloff), drawn as a vertex-colored mesh; `getHeight` (SampleHeight), `setHeights`, `raise` (a brush) |
| TerrainLayer | `terrain.layers` | Colors by height, blended |
| Terrain trees and details | `terrain.trees`, `terrain.grass` | Placed by height and slope, drawn instanced; grass and trees sway with wind zones |
| TerrainCollider | `collider` shape `heightfield` | The terrain hands the collider on its Thing its heights |
| MeshFilter + MeshRenderer (custom mesh) | `shape-renderer` shape `mesh` with `mesh` | |
| Grid + Tilemap + TilemapRenderer | `tilemap` | Rows of characters and a palette; one instanced batch per tile kind; xy (2D) or xz (3D); `setTile`, `fill` (BoxFill), `getTile`, `cellAt` (WorldToCell), `cellCenter` |
| TilemapCollider2D + CompositeCollider2D | `tilemap` (solid tiles) | Runs of a solid tile in a row merge into one box; contacts are broadcast like a collider's (`contactMessages`) |
| WindZone | `wind-zone` | Directional or spherical; main, turbulence, pulse magnitude and frequency; `getWind` |
| ParticleSystem External Forces | `particle-system.windZones` | Particles drift downwind |

The scene gallery's stage D area (x = 400):
- A noise terrain with trees and wind-blown grass, and a maze tilemap (walls and floor).
- A baked navmesh. Three agents walk between waypoints on the hills and in the maze, and are sent on when they arrive.
- A cart carving the navmesh as it moves, and a plank link over a maze wall.
- Chimney smoke blown by the wind.
- Toolbar: send the agents on, a gust (strong wind), and raising a hill, after which the navmesh is baked again.

Left out of stage D, to come later:
- **Polygon navmeshes**, NavMesh auto-generated links, and agent types of several sizes.
- **Terrain holes, painted splat maps, and LOD of the terrain mesh**; trees as prefabs.
- **Rule tiles, animated tiles, isometric and hexagonal grids.**
- **Arbitrary triangle MeshColliders.** Physics has heightfields, boxes, spheres, capsules, and 2D convex polygons.

## Stage C mapping: audio

Sound sits behind a new `audio` interface, like rendering and physics. Sources, the listener, and reverb zones
register with it by message.

There are two implementations, and both pass the same conformance tests (`interfaces/audio.testkit.ts`):
- `audio-webaudio` builds a Web Audio graph for each source: clip → filters → gain → stereo pan → mixer group → master. A room reverb is fed by the reverb zones. Output resumes on the first click or key press, since browsers block autoplay.
- `audio-memory` keeps the same clocks and mix without making a sound, for tests and headless runs.

The mix math (distance rolloff, pan, groups, zones) is shared through `AudioMixer` in `interfaces/audio.ts`. That way, what tests check is what the browser plays.

Offline clips are synthesized as WAV `data:` URLs by `synthWav` (also in `interfaces/audio.ts`). Those URLs work from `file://`.

| Unity | Component | Notes |
|---|---|---|
| AudioSource | `audio-source` | clip, volume, pitch, loop, mute, playOnAwake, spatialBlend, min / max distance, linear or logarithmic rolloff; Play / Pause / UnPause / Stop / PlayOneShot; `onEnded` |
| AudioSource.PlayClipAtPoint | `audio.playOneShot` with a `position` | |
| AudioListener (+ volume) | `audio-listener` | Follows its transform, or a camera (facing its target) |
| AudioLowPassFilter, AudioHighPassFilter | `audio-source.filters` (`lowpass`, `highpass`) | Cutoff and resonance |
| AudioEchoFilter | `audio-source.filters` (`echo`) | Delay, decay, wet |
| AudioDistortionFilter | `audio-source.filters` (`distortion`) | |
| AudioReverbFilter | `audio-source.filters` (`reverb`) | Decay, wet |
| AudioReverbZone (+ presets) | `audio-reverb-zone` | Full reverb inside minDistance, fading out by maxDistance; presets room / hallway / cave / arena / underwater, or custom |
| AudioMixer groups (volume) | `audio.setGroupVolume`, `audio-source.group` | |
| AudioClip | URL or `data:` URL (`synthWav`) | |

Unity's filter components become one `filters` list on the source, ordered like the components on a GameObject. Keeping each filter as its own component would mean one tiny component per filter, each relaying to the same source.

The scene gallery's stage C area (x = 300):
- A radio plays 2D music through the "music" group.
- A car's engine pans and fades as it drives past.
- A walker carries the AudioListener in and out of a cave with a reverb zone and dripping water.
- A bell rings by PlayOneShot.
- The toolbar mutes the music group, switches the engine filter, and rings the bell.

Left out of stage C, to come later:
- **AudioMixer snapshots, sends, and ducking.**
- **AudioChorusFilter.**
- **Doppler effect** and custom rolloff curves.
- **Microphone input.** Device input lives with the media components.
- **Streaming or compressed clip import settings.**

## Stage B mapping: animation and effects

The renderer interface grew instead of gaining new renderers. A SceneObject may now carry:
- a `texture` (with a `uv` rectangle)
- `billboard` and `unlit`
- a `line` shape with `points` and `width`
- `instances`: many copies in one object, which three.js draws as one InstancedMesh

renderer-three and renderer-memory both handle these, and the conformance tests check them.

| Unity | Vibe Prefab | Notes |
|---|---|---|
| SpriteRenderer | `shape-renderer` (plane + `texture`) | Sprite sheets (`columns` × `rows`, `frame`), flipX / flipY, sortingOrder, tint color |
| BillboardRenderer | `shape-renderer.billboard` | Faces the camera |
| Renderer.enabled | `shape-renderer.setVisible` | |
| LineRenderer | `line-renderer` | Points in world or local space, loop, width, color |
| TrailRenderer | `line-renderer` with `trail` | trailTime, minVertexDistance. One component for both, because they differ only in where the points come from |
| ParticleSystem | `particle-system` | See the list below |
| Animator + AnimatorController | `animator` | See the list below |
| AnimationClip, AnimationEvent | `animator.clips` (tracks, events) | Tracks call any action, for example transform `setRotation` or shape-renderer `setSprite` frame |
| PositionConstraint, RotationConstraint, ParentConstraint, LookAtConstraint, AimConstraint | `constraint` (`kind`) | Weighted sources, offsets, axis masks, 2D or 3D look-at. One component, because they differ only in what they copy |
| LODGroup | `lod-group` | Distance levels switch renderers on the same Thing; culling |
| Camera position for LOD and billboards | `camera.getView` | |

`particle-system` covers these modules:
- emission rate and bursts, looping or once (duration)
- emitter shapes: cone, sphere, hemisphere, box, circle
- lifetime, speed, and size, with randomness
- gravity modifier and damping
- size and color over lifetime, and spin
- floor collision (bounce)
- world or local simulation space
- shape or textured billboard particles
- a seed (repeatable)

`animator` covers:
- states with clips or 1D blend trees
- parameters: float, int, bool, and trigger
- transitions from a state or from Any, with conditions, exit time, and cross-fade duration
- Play and CrossFade
- clip events
- onStateEnter / onStateExit

Left out of stage B, to come later:
- **Skinned meshes and imported models** (FBX / glTF), Avatar / humanoid retargeting, and root motion.
- **2D blend trees** and animator layers / masks.
- **Particle sub-emitters**, noise, trails, and collision with physics colliders.
- **TextMesh** and 3D text.
- **Halo, LensFlare, Projector.**
- **VFX Graph.**

## Stage A mapping: physics

Physics sits behind a **`physics` interface**, like rendering. `physics-world` implements it with a small built-in engine (no dependencies; deterministic, fixed time step):
- 2D: circles, rotated boxes, capsules, and convex polygons, with spin.
- 3D: spheres, axis-aligned boxes, and vertical capsules, without spin.

Contacts are solved with sequential impulses: restitution, Coulomb friction, and positional correction.

| Unity | Vibe Prefab | Notes |
|---|---|---|
| Physics / Physics2D settings | `physics-world` | gravity, fixedDeltaTime, solver iterations, layer collision matrix (`pairs`) |
| Rigidbody, Rigidbody2D | `rigidbody` | dynamic / kinematic / static, mass, drag, angular drag, gravity scale, freeze rotation / position, AddForce with ForceMode, AddTorque, velocity, MovePosition |
| ConstantForce, ConstantForce2D | `rigidbody.constantForce` / `constantTorque` | A property of the body rather than a separate component |
| BoxCollider, SphereCollider, CapsuleCollider | `collider` (`box`, `sphere`, `capsule`) | 3D boxes are axis-aligned; 3D capsules stand along y |
| CircleCollider2D, BoxCollider2D, CapsuleCollider2D, PolygonCollider2D | `collider` (`circle`, `box`, `capsule`, `polygon`) | Polygons must be convex |
| isTrigger, PhysicMaterial (friction, bounciness) | `collider.isTrigger`, `friction`, `bounciness` | |
| OnCollisionEnter / Stay / Exit, OnTriggerEnter / Stay / Exit | broadcast to the Thing by `collider` | `{ other, otherLayer, point, normal, relativeSpeed }`, plus `onHit` on enter and stay |
| Physics.Raycast / RaycastAll, OverlapSphere / OverlapCircle | `physics-world` `raycast`, `overlap` | Answer by reply |
| FixedJoint, HingeJoint (2D), DistanceJoint2D, SpringJoint (2D) | `joint` (`fixed`, `hinge`, `distance`, `spring`) | breakForce and OnJointBreak; rope-like `maxDistanceOnly` |
| AreaEffector2D, PointEffector2D, BuoyancyEffector2D | `effector` (`area`, `point`, `buoyancy`) | Works inside a trigger collider on the same Thing |
| CharacterController | `character-controller` | Move, SimpleMove, jump, isGrounded, step offset, OnControllerColliderHit |

Changes to existing modules (one module, one code):
- `circle-collider` became `collider`, and `collision-world` became `physics-world`. The shooter moved to them, so there is still one collider and one world.
- `transform` gained `setRotation`.
- `camera` gained `setView` (cutting between shots).
- renderer-three draws capsules with round ends at any proportion.

Left out of stage A, to come later:
- **Mesh and terrain colliders.** These come with stage D.
- **3D rotation from collisions** and oriented 3D boxes.
- **ArticulationBody, Cloth, WheelCollider, ConfigurableJoint.**
- **PlatformEffector2D and SurfaceEffector2D.**
- **CompositeCollider2D.**
- **Continuous collision detection.**
