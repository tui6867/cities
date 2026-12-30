# Streetlevel implementation and development options

## Import evidence

**Package.** BigDog is 17,779,370 bytes. The file begins with `CRAP`, a little-endian version of 12, and a directory ending at byte 304. Directory sizes and offsets are 64-bit integers. The four member types are `52` (simulation data), `3` and `3` (images), and `101` (save metadata), in decimal. All four original payloads were retained and checked against their directory digests. The [manifest](extracted/BigDog/manifest.json) gives absolute offsets and sizes.

**Type hints.** The supplied `0x53`–`0x69` examples are useful clues when inspecting wrapped Unity objects. In this save, the previews start `00 69` followed by a 105-byte class name beginning `ColossalFramework.Importers.Image`. The save metadata starts `00 58` followed by `SaveGameMetaData`, despite `0x58` also appearing for materials in other contexts. Here the byte denotes the length of a following string. `src/crp.js` uses the directory type, actual string and data signature. This avoids treating a save's metadata as a material.

**Simulation.** The first four bytes of `BigDog_Data` are `00 01 D8 CA` (121034, big endian). The simulation stream has different byte ordering and string encoding from the outer package. The reader locates the manager section markers and decodes runs of absolute values, second differences and repeated differences. For supported records, it links active indices to prefab strings and checks segment endpoints. It skips unwanted fields by encoded length. The CLI preserves the entire binary if decoding a layer fails. There is no execution of code found in a CRP.

The version-specific field order was checked using the locally installed CS1 managed serialization metadata and the supplied save. In particular, lane, node and segment flags are separate streams; building width/length use eight-metre cells. The runtime contains an independent JavaScript data reader. It ships without game assemblies or extracted game code.

**Coordinates.** Positions use metres, Y up, with Unity Z negated for the Three.js world. Terrain and water are 1,081 × 1,081 raw unsigned grids. The terrain sampler uses 16 m cells, 64 units per metre and grid index `(540 + x/16, 540 - z/16)`. Road and platform height comes from network nodes. Geometry between nodes is reconstructed. The tree coordinate pairs are signed fixed-point values with a scale of 0.263671875 m per unit.

### JSON schema

The current converter writes [format 2](FORMAT.md). The following format 1 fields remain available. Format 2 appends an association object to each node, segment and building tuple. The renderer and driving model still use the original columns.

- `nodes`: `[id, x, y, z, flags, buildingId, prefab]`
- `segments`: `[id, startId, endId, flags, startDirX, startDirZ, endDirX, endDirZ, density, nameSeed, prefab]`
- `buildings`: `[id, x, y, z, normalizedAngle, widthCells, lengthCells, level, prefab]`
- `trees`: a flat sequence of raw signed X/Z pairs, after the Z flip.
- `transit`: line ID, line number, first stop node, RGB, saved length and transport type. Follow outgoing line links from the first stop to recover the cycle.
- `terrain`, `water`, `warnings`, `name`, `source`, `version`, `laneCount` and `format` complete the export.

## Simulation architecture

1. **Convert.** `src/crp.js` serves both the browser and Node. `tools/convert.js` extracts the directory and writes JSON. `tools/build.js` embeds gzip-compressed JSON and bundles Three.js into a portable HTML document.
2. **Reconstruct.** `src/world.js` samples cubic road curves, creates directed edges, routes with A*, projects stops and indexes road and building geometry. A segment inversion flag reverses one-way travel. The nearest-road score includes vertical separation and recent connectivity so a bridge and the road underneath can coexist.
3. **Simulate.** `src/sim.js` advances the simulation in steps no longer than 1/60 s during normal play. `src/vehicle.js` handles steering, longitudinal forces, contact heights and suspension. Local traffic varies desired speed and headway, checks adjacent gaps and responds to vehicles ahead. Traffic signals use generated timings. Game times and fares are independent of the save's clock and economy.
4. **Render.** `src/city.js` assembles 224 m tiles in a 5 × 5 window, batches surfaces, instances nearby traffic and discards geometry outside the window. `src/art.js` draws textures and builds the player car. `src/render.js` switches between road, platform and train views. `src/map.js` and `src/main.js` implement navigation, controls, HUD and conversion.

## Phase 2 · Driving and camera

- **Handling.** The player car has a 2.788 m wheelbase and a 1.832 m track. Drive force tapers with speed. Steering returns faster than it turns in. Gravel and shoulders reduce acceleration, braking and lateral grip. Opposite input brakes to zero, pauses for 0.26 s, then engages the other gear. Steering assist previews gentle bends between two connected segments and leaves intersection turns to the player.
- **Contact.** The road mesh and tire sampler share strip corners and the triangle diagonal. Each tire checks the active road and adjacent segments, which keeps a crossing deck on a separate graph branch from capturing a wheel. Pitch and roll come from the front/rear and left/right height differences. Hubs follow those samples, the front wheels steer, and rotation follows signed travel. A damped spring and small acceleration and turning offsets move the body. Nearby traffic and the bus also use four samples for their rendered poses; distant traffic uses segment grade.
- **Camera.** `src/camera.js` filters height, grade, heading and follow distance separately. The horizon stays level through body roll. A central ray and four offset rays check the current scenery tiles for obstructions including buildings, retaining walls, road decks and tunnel ceilings. A hit shortens the camera distance immediately; recovery is gradual. Foreground foliage fades along the sightline. Each driving view has independent parameters. Mouse offsets persist until manual recentering, recovery or fast travel.
- **Transit.** Mode changes transfer the current viewing direction between walking yaw and vehicle-relative yaw. Platform constraints only limit position. Once aboard, the view turns with the vehicle. The game releases pointer capture on cancellation, focus loss and menu entry.
- **Scope.** The current road meshes still interpolate elevation between saved nodes. Small gaps at joins use an estimated edge height. Continuous road surfaces, ramp geometry and portal cuts remain separate work.

## Validation and evidence boundaries

- The original and workspace CRPs matched byte for byte. Each raw extracted file matched its directory checksum. Both PNGs decoded, at 644 × 360 and 400 × 224.
- Node tests cover conversion and compatibility, malformed directory handling, city counts, road graph continuity, braking, traffic response, job rewards, station transfer, all 22 metro legs and 217 bus legs. The bus sweep disables traffic to isolate route connectivity. The two driving payout tests place the car at the goal to check the completion condition.
- `tests/driving.test.js` samples four wheels at five positions on each of 2,688 roads (53,760 contacts). It also checks bridge node 10525, a stacked road fixture, a steep deck in both directions, grip, braking, reverse, steering, camera damping, wall and tunnel clearance, and changes between Union platforms. At full throttle with traffic disabled, the Expressway start reaches 100 km/h in 6.55 s at 60 simulation steps per second.
- The Edge controls test exercises persistent right drag, left drag, focus loss, pause during drag, camera settings, platform changes, wheel animation and hub heights. Views: [first person](screens/first-person.jpg), [distant chase](screens/distant.jpg), [camera settings](screens/camera-settings.jpg), [bridge](screens/bridge.jpg), [incline](screens/incline.jpg), [tunnel ceiling](screens/tunnel-distant.jpg).
- An Edge test loads the standalone file, enters Central, boards, samples the tunnel view, tests alighting, opens the map, visits a highway and road tunnel, takes a bus with traffic, accepts a delivery, accelerates, then converts and opens a second copy. The browser test advances part of the ride programmatically. Screenshots: [street](screens/downtown.jpg), [highway](screens/highway.jpg), [tunnel](screens/tunnel.jpg), [platform](screens/station.jpg), [metro](screens/rail.jpg), [bus](screens/bus.jpg), [map](screens/map.jpg).
- Only the BigDog version is validated. The tests demonstrate connectivity and specific interactions; lane accuracy, sustained high-density behavior and frame times across different GPUs remain unmeasured.

## Further development options

### 1. Confirm lane geometry and traffic rules

The largest accuracy gain would come from a second export made with the city loaded in CS1. Use a read-only mod to identify each network prefab's lane offsets, travel direction, vehicle permissions and turn links. Store those as a sidecar keyed by original segment ID. Check city identity and node positions before merging. Keep inferred lanes as a fallback for users who only have a CRP.

Use the interchange near the Expressway start, a signalized downtown intersection and a tunnel portal as repeatable test sites. Replay the same timed demand and collect queue lengths, throughput, travel time, hard braking and vehicle overlap. Compare with recorded runs in the original game before claiming improved realism. Then replace the current reservation with per-movement conflict zones and use a lane-change incentive model with braking checks for trailing vehicles.

### 2. Improve vehicle handling and visuals independently

For handling, record repeated slalom, emergency braking and ramp cornering tests at 40, 80 and 110 km/h. Use these to refine steering and lateral grip. Future options include gamepad input and analog pedals. A rigid-body mode would also require continuous collision geometry across every road seam.

For visuals, start with one block of Grant Avenue and one elevated interchange. Replace a few high-frequency facade and car types with original or licensed glTF models. Build near, middle and distant representations, filter models by the saved footprint, and measure GPU frame time and tile construction time. Move tile assembly to a worker if crossing a tile boundary stalls the main thread. Use a 16.7 ms frame budget at 1080p as a target for a named reference GPU.

### 3. Extend transit and jobs

Use terrain-to-track height to cut portals and transition between tunnel, ground-level and elevated scenery near Union. Add walkable stairs and fare gates, then persistent passenger vehicles, dwell times and transfers on a timetable. Validate that the two Union platforms stay connected and no transition places the player inside terrain. The four train line records require investigation; three have zero recorded length in this file.

For more gameplay, add delivery windows, fares based on route distance, a transit shift, vehicle damage costs and a local save for earnings. Keep progression separate from the original CRP and key it to the imported city. These additions can ship without an editor or changes to the city save.

### 4. Broaden save compatibility

Build a permissioned fixture set with different game revisions, left-hand traffic, modded networks and cities without metros. Select a decoder by simulation version and verify expected record counts, known landmarks and section endings. For unrecognized layouts, preserve extraction and report exactly which fields could not be read.

## Resources

- [Cities: Skylines Wiki: CRAP File Format](https://skylines.paradoxwikis.com/CRAP_File_Format) and [LiamBrandt/crp-extract](https://github.com/LiamBrandt/crp-extract) describe the package directory and embedded images. The wiki's example version predates BigDog.
- [Cities: Skylines Multiplayer: Save Games](https://github.com/CitiesSkylinesMultiplayer/CSM/wiki/Development-Notes:-Save-Games) discusses the distinction between package and serialized simulation data.
- [CSL Modding: Network Asset Creation](https://cslmodding.info/asset/network) describes lane direction, inversion and network asset variants. [GeoSkylines](https://github.com/gonzikcz/GeoSkylines) and [Cities: Skylines Mapper](https://github.com/lxteo/Cities-Skylines-Mapper) offer in-game reference export approaches.
- [Intelligent Driver Model](https://traffic-simulation.de/info/info_IDM.html) informed the current gap and speed response. [MOBIL](https://traffic-simulation.de/info/info_MOBIL.html) is a candidate for more complete lane-change modeling.
- [Three.js InstancedMesh](https://threejs.org/docs/#InstancedMesh) and [BufferGeometry](https://threejs.org/docs/#BufferGeometry) document the rendering primitives used for repeated traffic and grouped city geometry.
