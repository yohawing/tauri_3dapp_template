import {
  assetKindFromName,
  joinAssetPath,
  type AssetDataSource,
  type AssetEntry,
} from "../core/assetSource";

/*
 * Browser fixture: a realistic project tree for the asset browser when there
 * is no Tauri runtime (mirrors how sceneProjectionDataSource picks
 * DEMO_FIXTURE). Sizes and dates are fixed so screenshots and tests are
 * stable. Edge cases on purpose: an empty folder, a 6-level chain, a very
 * long file name, a 64-file folder that scrolls, and a folder whose listing
 * fails.
 */

interface FixtureFile {
  size: number;
  /** Days before FIXTURE_NOW. */
  age: number;
}

interface FixtureFolder {
  [name: string]: FixtureFolder | FixtureFile | FixtureFailure;
}

interface FixtureFailure {
  fails: string;
}

const DAY_MS = 86_400_000;
/** 2026-12-01T09:00:00Z: "now" for the fixture's modification dates. */
const FIXTURE_NOW = Date.UTC(2026, 11, 1, 9, 0, 0);

const KB = 1024;
const MB = 1024 * KB;

function file(size: number, age: number): FixtureFile {
  return { size, age };
}

const LONG_NAME = "hero_character_final_final_v12_approved_by_art_director_do_not_touch_retopo_lod0.glb";

/** 64 numbered frames: the folder that has to scroll. */
function frameSequence(): FixtureFolder {
  const folder: FixtureFolder = {};
  for (let frame = 1; frame <= 64; frame += 1) {
    folder[`smoke_${String(frame).padStart(4, "0")}.png`] = file(180 * KB + frame * 977, 30 - (frame % 7));
  }
  return folder;
}

export const FIXTURE_ASSET_TREE: FixtureFolder = {
  Models: {
    Characters: {
      "robot.glb": file(4.2 * MB, 3),
      "robot_rig.fbx": file(6.8 * MB, 12),
      [LONG_NAME]: file(18.4 * MB, 1),
    },
    Props: {
      "crate.glb": file(512 * KB, 9),
      "crate_damaged.glb": file(604 * KB, 9),
      "barrel.fbx": file(1.1 * MB, 20),
      "lamp_post.gltf": file(88 * KB, 40),
      "bench.obj": file(2.3 * MB, 61),
      "traffic_cone.glb": file(140 * KB, 5),
      "README.txt": file(2 * KB, 61),
    },
    Environment: {
      "terrain_tile_a.glb": file(9.6 * MB, 33),
      "rock_cluster.fbx": file(3.4 * MB, 47),
    },
    Archive: {},
  },
  Textures: {
    "crate_albedo.png": file(2.1 * MB, 9),
    "crate_normal.png": file(2.4 * MB, 9),
    "crate_roughness.png": file(1.2 * MB, 9),
    "robot_basecolor.jpg": file(1.6 * MB, 3),
    "concrete_tiled.jpg": file(3.3 * MB, 75),
    "noise_blue.png": file(64 * KB, 200),
    "ui_logo.webp": file(36 * KB, 14),
    Decals: {
      "graffiti_01.png": file(820 * KB, 18),
      "graffiti_02.png": file(790 * KB, 18),
      "oil_stain.tga": file(1.0 * MB, 52),
    },
    "Smoke Sequence": frameSequence(),
  },
  HDRI: {
    "studio_small_03_2k.hdr": file(6.2 * MB, 120),
    "sunset_field_4k.hdr": file(24.8 * MB, 90),
    "overcast_courtyard.exr": file(31.5 * MB, 64),
  },
  Audio: {
    "song_master.wav": file(42.3 * MB, 2),
    "footstep_concrete_01.wav": file(96 * KB, 26),
    "ambience_wind_loop.ogg": file(1.9 * MB, 44),
  },
  Scenes: {
    "main.t3scene": file(48 * KB, 0),
    "lighting_test.t3scene": file(21 * KB, 6),
    "turntable.scene.json": file(12 * KB, 15),
  },
  Materials: {
    "steel_brushed.t3mat": file(3 * KB, 11),
    "rubber_black.t3mat": file(2 * KB, 11),
    "glass_clear.t3mat": file(2 * KB, 30),
    "legacy_props.mtl": file(1 * KB, 180),
  },
  Projects: {
    Client: {
      Delivery: {
        "2026": {
          Week48: {
            Review: {
              "shot_010_layout.t3scene": file(64 * KB, 1),
              "shot_010_notes.md": file(4 * KB, 1),
            },
          },
        },
      },
    },
  },
  "Network Share": { fails: "The folder could not be read (the network share is offline)." },
  "notes.md": file(6 * KB, 4),
};

function isFolder(node: FixtureFolder[string]): node is FixtureFolder {
  return !("size" in node) && !("fails" in node);
}

function isFailure(node: FixtureFolder[string]): node is FixtureFailure {
  return "fails" in node && typeof (node as FixtureFailure).fails === "string";
}

function resolve(tree: FixtureFolder, path: string): FixtureFolder[string] | undefined {
  if (path === "") return tree;
  let node: FixtureFolder[string] | undefined = tree;
  for (const name of path.split("/")) {
    if (!node || !isFolder(node)) return undefined;
    node = node[name];
  }
  return node;
}

/** Entries of one fixture folder, in insertion order (the UI sorts). */
export function listFixtureFolder(tree: FixtureFolder, path: string): AssetEntry[] {
  const node = resolve(tree, path);
  if (node === undefined) throw new Error(`No such folder: ${path || "/"}`);
  if (isFailure(node)) throw new Error(node.fails);
  if (!isFolder(node)) throw new Error(`Not a folder: ${path}`);
  return Object.entries(node).map(([name, child]): AssetEntry => {
    const childPath = joinAssetPath(path, name);
    if (isFolder(child) || isFailure(child)) {
      return { name, path: childPath, kind: "folder", modified: FIXTURE_NOW - 7 * DAY_MS };
    }
    return {
      name,
      path: childPath,
      kind: assetKindFromName(name),
      size: Math.round(child.size),
      modified: FIXTURE_NOW - child.age * DAY_MS - (name.length % 9) * 3_600_000,
    };
  });
}

/** Default artificial latency: long enough for the loading state to render. */
export const FIXTURE_LATENCY_MS = 50;

export function createFixtureAssetSource(
  tree: FixtureFolder = FIXTURE_ASSET_TREE,
  latencyMs = FIXTURE_LATENCY_MS,
): AssetDataSource {
  return {
    rootLabel: "Project",
    async list(path) {
      await new Promise<void>((resolveDelay) => setTimeout(resolveDelay, latencyMs));
      return listFixtureFolder(tree, path);
    },
  };
}

export type { FixtureFolder };
