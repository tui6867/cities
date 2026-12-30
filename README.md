# Streetlevel · Lakedale

Open **[dist/BigDog.html](dist/BigDog.html)** in a recent Edge or Chrome browser with WebGL 2. The HTML contains the city, Three.js, game code and artwork. You can move it anywhere and play offline. A keyboard and mouse are recommended.

The starting point is Grant Avenue beside Central metro. **J → Metro courier**, then **E** twice, starts a paid ride to East Market. Hold **Shift** to speed up the journey. When the doors open, press **E** to step onto the platform and **F** to reach the street.

![Grant Avenue at the start of the game](screens/downtown.jpg)

## Controls

- **W / S or up / down:** accelerate or brake. Keep holding the opposite direction through a brief stop to change between forward and reverse. **Space** brakes to a stop and holds the car there.
- **A / D or left / right:** steer or turn on foot. **Z / X** sidestep on foot.
- **Left or right mouse drag:** look around. Release to hold that view. **V** recenters on the vehicle, faces the track on a platform or levels the view on foot.
- **C:** cycle chase, first person and distant chase. On a bus, switch between exterior and front views.
- **Esc → Driving cameras:** adjust height, field of view and vertical smoothing for each driving view. Chase cameras also have a follow distance that increases with speed. Selecting a tab activates that view. Reset affects only the selected view. Settings persist when your browser permits local storage for the file.
- **F:** leave a stopped car, re-enter it within six metres, or leave a station. **R** recovers the car on a nearby street.
- **M:** city map. Click a road or station to travel there. Drag to pan, scroll to zoom. Use Expressway, Tunnel, Nearest metro or Nearest bus to try those modes quickly. Fast travel cancels an active job.
- **J:** take a parcel, taxi or metro job. Driving jobs begin with cargo or passenger aboard. Follow the orange route and stop within 14 m of the target. Fares last for the session.
- **E:** enter a nearby metro station, board, or step off during the stop. **Q** changes direction or switches lines at Union. You can walk the platform before boarding. Changing platforms and boarding preserve your viewing direction.
- **B:** choose a line near a bus stop or leave a bus during a stop. **Shift** speeds up a transit trip or lets you run on foot.
- **Esc:** pause, controls, traffic density, steering assist, graphics and conversion. Eco mode disables shadows. The speaker toggles synthesized engine sound.

## Convert another save

While playing, choose **Esc → Import a save → Choose .crp file**. Select a Cities: Skylines 1 city save. The browser converts it locally and downloads another standalone HTML game. Open that file to play the new city. The current session stays open. The same menu exports the current city as readable JSON. No game installation, online account or server is required to play or import.

The package extractor and city reader are separate. A building, theme, or map package can have a valid CRP directory without a playable city. The simulation decoder was verified on **BigDog, package 12, save version 121034**. Other versions and mods that replace manager data can fail or omit layers. Check the converter's warnings. The browser caps inputs at 256 MB.

### Source workflow

The included sources target Node 24. From this folder:

```sh
npm ci --include=dev
npm run convert -- "BigDog.crp"
npm run build -- "BigDog.city.json"
npm test
npm run test:browser
```

`convert` produces `extracted/<name>/manifest.json`, raw members, recognized PNGs and `<name>.city.json`. Append `--extract-only` for directory extraction alone. `build` produces `dist/<name>.html`. The command-line tools replace their previous outputs for the same sanitized base name. Keep source saves in a different folder from generated files. `npm start` serves the built game at `http://127.0.0.1:4173/`; the standalone HTML also works directly. `index.html` is the bundler template.

The tests use BigDog and its extraction as local fixtures. The optional browser test expects Microsoft Edge and writes screenshots to `screens/`. It also reloads a second game produced by the browser converter.

## What came from BigDog

- The input was a workspace copy of the local Steam cloud save named `BigDog.crp`. The original was checked byte-for-byte after conversion. Its internal city name is **Lakedale**.
- All four member payloads match the checksums recorded in [the package directory](extracted/BigDog/manifest.json). The two images were also exported as [Steam preview](extracted/BigDog/001-BigDog_SteamPreview.png) and [snapshot](extracted/BigDog/002-BigDog_Snapshot.png). The original wrapped image payloads are preserved alongside them.
- [BigDog.city.json](BigDog.city.json) uses [city format 2](FORMAT.md). It contains 6,176 nodes, 6,310 network segments, 19,152 linked lane records, 5,485 building records, 229,382 tree positions with prefab references, 11,216 props and 27 transit line records. Some building records represent service poles, boulders or invisible connection points.
- The converter also reads TM:PE configuration, full 3D network tangents, purchased tiles, districts, zoning blocks, resources, water sources and selected utility and simulation data. **Esc → Import a save → Export city data** downloads the decoded city. See [the layer inventory and limitations](FORMAT.md#additional-manager-findings) for coverage. Four zoning blocks have implausible positions; their IDs are in `zoning.outOfBounds`.
- 2,688 segments were classified as roadway, including 264 ramps and 117 tunnels. Together the sampled road centrelines span about 205 km, counting the two carriageways of divided roads separately. There are four outbound highway ends, all at the map boundary.
- 21 bus lines and two metro lines are rideable. The metro has 13 served platform tracks at 12 named locations; Union connects both services. All 22 directed metro legs route along the recovered metro track graph. The four mainline train records are retained; passenger mainline service is unimplemented.

## Fidelity and known limitations

Streetlevel is a read-only driving simulation. It does not modify saves or reproduce the original city economy. Positions, links, directions, elevation and stop order come from the save. The game creates its own vehicle bodies, facades, street and station labels, platforms and tunnel interiors. The city save contains model references rather than a complete library of renderable models. Graphics are procedural and stylized.

Road widths, lane counts, driving side (right), speed limits and intersection geometry are inferred. Driving uses speed-sensitive bicycle steering, drag, surface-dependent grip and proximity collisions. Gravel has less grip than pavement. The player car samples the roadway beneath all four tires to follow slopes. At gaps between road meshes, the nearest edge supplies the missing height. Some sharp joins can still cause a bump. The body rides on a simplified spring, and the camera smooths height and grade independently.

Roadside barriers assist the player. AI cars use local car-following, lane changes, signals and junction reservations. They may clip, queue poorly, or choose a different lane through complex merges. No comparison against the base game's traffic has been established.

Boarding starts a service on demand. Bus stops are real stop records; bus paths are reconstructed on the directed graph and can take different streets. Metro journeys use enclosed corridors, including the approaches to the surface and elevated hub. Platform entry and street exit are transitions. Walking collision, water, portal cuts, intersections and distant scenery are approximations. No timetable, pedestrian population or mod-specific traffic rules are replayed.

See the [format reference](FORMAT.md) and [implementation notes](PLAN.md) for architecture, validation and next steps.
