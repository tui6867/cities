# Streetlevel city format 2

`format` identifies the Streetlevel JSON schema. `version` is the saved simulation version. BigDog uses package 12, simulation 121034, city name Lakedale. The expanded layers were checked against this save and the corresponding local CS1 serialization metadata. Conversion requires only JavaScript. The game and its mods are never loaded.

The CLI, the embedded standalone game and **Esc → Import a save → Export city data** use the same schema. The original save is read-only. The CLI also preserves the raw package members. See [README](README.md) for the build and test commands.

## Reading an export

IDs are sparse, and zero ends a linked list. Coordinates use metres with Y up and Unity Z negated. Angles are in radians in the original save's convention. A position vector is `[x,y,z]`. The original rounded columns remain in place for existing consumers. The extra fields preserve the full precision of the saved network direction vectors. Asset names identify the original prefab references.

```js
import fs from 'node:fs';
import {World} from './src/world.js';

const world = new World(JSON.parse(fs.readFileSync('BigDog.city.json')));
world.segmentLanes(21591).map(l => l.id); // [246972, 4248, 204927, 230855]
world.buildingNodes(4361).length;         // 113 network nodes at the metro hub
world.treeType(0);                        // 'Alder01'
world.areaAt({x: 0, z: 0});               // {id: 12, order: 1}
world.resourceAt({x: 0, z: 0}, 'forest');
world.districtAt({x: 0, z: 0});           // pass true as the second argument for park areas
```

`World` accepts format 1 and 2. Fields unavailable in a legacy export return empty collections or `null` from these helpers. Missing optional sections generate warnings in `warnings`; consult these before interpreting empty arrays. Additional manager layers are enabled for simulation 121034. Other simulation versions receive a compatibility warning.

## Network and building records

- `nodes`: `[id,x,y,z,flags,buildingId,prefab,links]`. `links` contains `segmentIds` in saved order, `flags2`, `buildIndex`, `nextBuildingNode`, `laneId`, `laneOffset`, `elevation`, `heightOffset`, `connectCount` and `eventRoute`. `buildingId` identifies a building attached to the node, such as a support pillar.
- `segments`: `[id,startId,endId,flags,startDirX,startDirZ,endDirX,endDirZ,density,nameSeed,prefab,links]`. `links.startDirection` and `links.endDirection` point from their respective endpoints into the segment. `links` also contains `firstLane`, `zoneBlocks` (start left/right, end left/right), `buildIndex`, `modifiedIndex`, `pathId`, `flags2`, `trafficBuffer`, `trafficLights`, override and decoration flags, `eventRoute` and `nextEventSegment`. Raw signal state and saved TM:PE programs are separate.
- `lanes`: `{id,flags,nextLane,segmentId,reservedPrev,reservedNext,reservedFrame,lastReserveID}`. `segmentId` is derived by following `firstLane` and `nextLane`. Invalid, cyclic or shared links fail conversion. Unclaimed records remain in the export with `segmentId:0` and a warning. BigDog has 5,283 nonempty chains covering all 19,152 records. These include several uses of the network, including pedestrian lanes. Physical widths, offsets, permitted vehicle types and lane direction still require prefab interpretation.
- `buildings`: `[id,x,y,z,angle,widthCells,lengthCells,level,prefab,links]`. Cell size is 8 m. `links` contains `flags`, `flags2`, `buildIndex`, `netNode`, `subBuilding`, `waterSource`, `accessSegment` and `eventAccessSegment`. `netNode` begins the building's own node list. `subBuilding` follows the saved sub-building chain. These links identify 526 network nodes associated with 53 buildings and 4,372 building access segments in BigDog.
- `transit`: existing line records (`id`, `number`, `first`, `color`, `length`, `type`). `first` refers to a stop node. `terrain` and `water` retain the original 1,081 × 1,081 samples, spaced 16 m apart, in units of 1/64 m.

`world.segmentsById` and `world.buildingsById` return the saved tuples. `world.lanesById` returns lane records. `world.nodes` includes the saved links. Phase 1 preserves the driving model, its inferred lane counts and the existing road meshes. Exactly 2,039 road segments have a nonzero Y tangent at one or both endpoints; rounding to three decimals had hidden 19 of them.

## Traffic Manager: President Edition

`tmpe` is `null` when the extension is absent. The three independent fields are `versionInfo`, `options` (raw option bytes) and `config`. The bounded binary reader treats all records as data. It preserves original member names, enum values, nullable restrictions, list order and dictionary entries as key/value pairs. A failed extension reports a warning while the rest of the city remains available.

BigDog's `config` contains 33 `LaneConnections`, 43 `LaneArrows`, 179 `LaneSpeedLimits`, 18 `CustomPrioritySegments`, seven `SegmentNodeConfs` and one `TimedLights` program at node 16799. Its three steps each contain segment-level signal states. Speed values are raw TM:PE values, including two values of 1000. Gameplay does not apply these overrides yet.

## Vegetation, props and geography

- `trees` remains a flat array of signed X/Z pairs in units of 0.263671875 m. `treePrefabs[treeTypes[i]]` gives the name for tree `i`. The palette contains spare entries. BigDog uses 24 types at 229,382 positions.
- `props`: `[id,x,z,angle,prefab,flags,rawTurn]`, 11,216 records of 49 types. `rawTurn` is a 16-bit rotation, with 65,536 units per turn. The save stores planar coordinates. Prop height is reconstructed on load in CS1, so the export leaves it unspecified.
- `areas`: a 5 × 5 `grid` in 1,920 m cells. Zero means unpurchased. Other values give purchase order. `startTile` is 12 and `purchased` is `[12,13,18,17,14,8]` in BigDog.
- `resources.layers`: eleven 512 × 512 grids of unsigned raw bytes: `ore`, `oil`, `sand`, `forest`, `tree`, `fertility`, `water`, `shore`, `pollution`, `burned`, `destroyed`. `tree` and `fertility` are stored under complementary forest masks and expanded during conversion. Resource `water` describes coverage; the separate top-level `water` array holds simulated water heights. Tests compare these layers with the saved tree locations, wet cells and landfill sites.

For areas, resources and districts, the flat index is `floor(size/2 - z/cellSize) * size + floor(size/2 + x/cellSize)`. Check each axis before indexing. The resource and district grids have 33.75 m cells.

## Additional manager findings

| Section | Exported data and evidence | Remaining limits |
| --- | --- | --- |
| DistrictManager | `districts.districts` and `districts.parks` contain `flags`, `primary` and sparse `blends` rows `[cell,primaryWeight,otherId,weight,…]`. Seven painted district IDs (121–127); only the default park ID 0. | The reader identifies both grids by the unpainted outer margin, flag consistency and exact trailer alignment. It skips the layer if that check fails. Policies, specializations and generated names remain unresolved. |
| ZoneManager | `zoning.blocks` contains 4,744 blocks, each linked back to a segment. Positions, angles, flags, build indices and six 64-bit masks (`valid`, `shared`, `occupied1`, `occupied2`, `zone1`, `zone2`) are preserved. Masks are 16-digit hex strings to prevent precision loss. | Exclude `zoning.outOfBounds` IDs 816, 2339, 16787 and 27965 from spatial queries. Their raw coordinates exceed horizontal or vertical bounds. Individual cell use has not been classified. |
| InstanceManager | `instances.customNameCount` is zero. | Existing street and station labels remain generated. Other saves' individual names are not decoded. |
| WaterSimulation | `waterState` contains 38 sources with input/output positions and raw type, target, storage and rates; sea level 45 m; zero active waves. Pollution and signed X/Z flow summaries include counts and ranges. | One snapshot gives no tidal history. Per-cell flow and pollution values are summarized. |
| WeatherManager | `weather` includes saved wind, temperature (about 22.69 °C), rain, fog, clouds, wetness, northern lights, rainbow and target values. | No forecast or replay. |
| VehicleManager | `vehicles` contains counts by active and parked prefab: 7,387 active and 3,547 parked records across 60 types. | Counts include non-road vehicles and trailers. Individual trajectories remain unresolved. |
| CitizenManager | `citizens.occupiedRecords` is 50,112. | This is a record count. Residency, population by district and trip demand remain unresolved. |
| ElectricityManager | `electricity.conductivity`: 256 × 256, 6,304 nonzero cells. | Conductivity alone cannot establish delivered power. |
| WaterManager | `pipes` contains 256 × 256 conductivity and heating grids, plus closest pipe segment IDs. All 7,612 nonzero primary cells reference saved water pipes. | Service availability and pressure over time remain unresolved. |

## Verification

`npm test` checks the input bytes, the SHA-256 of the complete legacy export projection, lane ownership, station associations, traffic controls, layer alignment and the existing driving and transit tests. `npm run test:browser` checks the offline HTML in Edge, compares the downloaded JSON with the CLI export and imports the CRP again in the browser. The input SHA-256 for the original BigDog fixture is `3fbf2874a93fd94c50d3a94ff6b47d986e1f97de05ff5ae6bd4c815bb4c39c55`.
