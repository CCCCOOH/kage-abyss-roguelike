import { BiomeDef, Direction, Obstacle, RoomData, RoomType } from './types';
import { RELICS, TILE_SIZE, ROOM_COLS, ROOM_ROWS, ROOM_W, ROOM_H } from './data';

const DIRS: { dir: Direction; dx: number; dy: number; opp: Direction }[] = [
  { dir: 'up', dx: 0, dy: -1, opp: 'down' },
  { dir: 'down', dx: 0, dy: 1, opp: 'up' },
  { dir: 'left', dx: -1, dy: 0, opp: 'right' },
  { dir: 'right', dx: 1, dy: 0, opp: 'left' },
];

export function roomKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickRelicPool(owned: Set<string>, rarity: 'common' | 'rare' | 'cursed' | 'any', count: number): string[] {
  let pool = RELICS.filter((r) => !owned.has(r.id) && (rarity === 'any' || r.rarity === rarity));
  if (pool.length < count) {
    pool = RELICS.filter((r) => rarity === 'any' || r.rarity === rarity);
  }
  if (pool.length < count) {
    pool = [...RELICS];
  }
  return shuffle(pool).slice(0, count).map((r) => r.id);
}

export function generateFloor(floorNum: number, biome: BiomeDef, ownedRelics: Set<string>): Map<string, RoomData> {
  const targetRooms = Math.min(13, 9 + floorNum);
  const grid = new Map<string, { gx: number; gy: number; type: RoomType }>();
  grid.set(roomKey(0, 0), { gx: 0, gy: 0, type: 'start' });
  const frontier: { gx: number; gy: number }[] = [{ gx: 0, gy: 0 }];

  while (grid.size < targetRooms && frontier.length > 0) {
    const idx = Math.floor(Math.random() * frontier.length);
    const cur = frontier[idx];
    const shuffled = shuffle(DIRS);
    let added = false;
    for (const d of shuffled) {
      const nx = cur.gx + d.dx;
      const ny = cur.gy + d.dy;
      const k = roomKey(nx, ny);
      if (grid.has(k)) continue;
      if (Math.abs(nx) > 3 || Math.abs(ny) > 3) continue;
      // Avoid overly dense clumps for cleaner dungeon feel
      let adj = 0;
      for (const d2 of DIRS) {
        if (grid.has(roomKey(nx + d2.dx, ny + d2.dy))) adj++;
      }
      if (adj > 2 && Math.random() < 0.7) continue;
      grid.set(k, { gx: nx, gy: ny, type: 'combat' });
      frontier.push({ gx: nx, gy: ny });
      added = true;
      break;
    }
    if (!added) frontier.splice(idx, 1);
  }

  // Compute Manhattan distance from start for special room placement
  const entries = Array.from(grid.values()).filter((r) => !(r.gx === 0 && r.gy === 0));
  const degree = (r: { gx: number; gy: number }) =>
    DIRS.reduce((acc, d) => acc + (grid.has(roomKey(r.gx + d.dx, r.gy + d.dy)) ? 1 : 0), 0);
  const dist = (r: { gx: number; gy: number }) => Math.abs(r.gx) + Math.abs(r.gy);

  // Dead ends first for Boss, Treasure, Shop, Blood Altar, Secret
  const sortedByDist = [...entries].sort((a, b) => dist(b) - dist(a) || degree(a) - degree(b));
  const used = new Set<string>();

  const bossNode = sortedByDist.find((r) => degree(r) === 1) ?? sortedByDist[0];
  bossNode.type = 'boss';
  used.add(roomKey(bossNode.gx, bossNode.gy));

  const deadEnds = shuffle(entries.filter((r) => !used.has(roomKey(r.gx, r.gy)) && degree(r) === 1));
  const fallback = shuffle(entries.filter((r) => !used.has(roomKey(r.gx, r.gy))));
  const pickSpecial = (type: RoomType) => {
    const node = deadEnds.pop() ?? fallback.pop();
    if (node) {
      node.type = type;
      used.add(roomKey(node.gx, node.gy));
    }
  };

  pickSpecial('treasure');
  pickSpecial('shop');
  pickSpecial('altar');
  if (entries.length >= 9) pickSpecial('secret');

  // Compute true BFS distance from Start room (0,0) for smooth progressive difficulty!
  const depths = new Map<string, number>();
  depths.set(roomKey(0, 0), 0);
  const bfsQueue: { gx: number; gy: number }[] = [{ gx: 0, gy: 0 }];
  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift()!;
    const cd = depths.get(roomKey(cur.gx, cur.gy)) ?? 0;
    for (const d of DIRS) {
      const nk = roomKey(cur.gx + d.dx, cur.gy + d.dy);
      if (grid.has(nk) && !depths.has(nk)) {
        depths.set(nk, cd + 1);
        bfsQueue.push({ gx: cur.gx + d.dx, gy: cur.gy + d.dy });
      }
    }
  }

  // Build final RoomData map
  const rooms = new Map<string, RoomData>();
  const reservedRelics = new Set<string>(ownedRelics);

  for (const node of grid.values()) {
    const k = roomKey(node.gx, node.gy);
    const doors: Record<Direction, boolean> = {
      up: grid.has(roomKey(node.gx, node.gy - 1)),
      down: grid.has(roomKey(node.gx, node.gy + 1)),
      left: grid.has(roomKey(node.gx - 1, node.gy)),
      right: grid.has(roomKey(node.gx + 1, node.gy)),
    };

    const room: RoomData = {
      gx: node.gx,
      gy: node.gy,
      key: k,
      depth: depths.get(k) ?? 1,
      type: node.type,
      doors,
      visited: node.type === 'start',
      cleared: node.type !== 'combat' && node.type !== 'boss',
      obstacles: [],
      pedestals: [],
      pickups: [],
      decals: [],
      enemySpawns: [],
      carpetStyle: Math.floor(Math.random() * 3),
      floorSeed: Math.floor(Math.random() * 99999),
      floorBuffs: 0,
    };

    populateRoom(room, floorNum, biome, reservedRelics);
    rooms.set(k, room);
  }

  return rooms;
}

function isNearDoor(tx: number, ty: number): boolean {
  const cx = Math.floor(ROOM_COLS / 2);
  const cy = Math.floor(ROOM_ROWS / 2);
  // Keep generous clear corridor at all 4 doors
  if (ty <= 2 && Math.abs(tx - cx) <= 1) return true;
  if (ty >= ROOM_ROWS - 3 && Math.abs(tx - cx) <= 1) return true;
  if (tx <= 2 && Math.abs(ty - cy) <= 1) return true;
  if (tx >= ROOM_COLS - 3 && Math.abs(ty - cy) <= 1) return true;
  return false;
}

function addObs(room: RoomData, tx: number, ty: number, kind: Obstacle['kind']): void {
  if (tx <= 0 || tx >= ROOM_COLS - 1 || ty <= 0 || ty >= ROOM_ROWS - 1) return;
  if (isNearDoor(tx, ty)) return;
  if (room.obstacles.some((o) => o.tx === tx && o.ty === ty)) return;
  const solid = kind === 'pillar' || kind === 'pot' || kind === 'crate' || kind === 'statue' || kind === 'brazier';
  const destructible = kind === 'pot' || kind === 'crate';
  room.obstacles.push({
    tx,
    ty,
    kind,
    hp: destructible ? 1 : 9999,
    maxHp: destructible ? 1 : 9999,
    solid,
    destructible,
    variant: Math.floor(Math.random() * 3),
  });
}

function populateRoom(room: RoomData, floorNum: number, biome: BiomeDef, reservedRelics: Set<string>): void {
  // Decorative corner braziers (warm atmospheric lighting!)
  addObs(room, 1, 1, 'brazier');
  addObs(room, ROOM_COLS - 2, 1, 'brazier');
  addObs(room, 1, ROOM_ROWS - 2, 'brazier');
  addObs(room, ROOM_COLS - 2, ROOM_ROWS - 2, 'brazier');

  if (room.type === 'start') {
    // Cozy shrine courtyard with pots in corners
    addObs(room, 2, 2, 'pot');
    addObs(room, ROOM_COLS - 3, 2, 'pot');
    addObs(room, 2, ROOM_ROWS - 3, 'crate');
    addObs(room, ROOM_COLS - 3, ROOM_ROWS - 3, 'crate');
    // Free little starter hint pot coins if broken
    return;
  }

  if (room.type === 'treasure') {
    // CHOICE MATTERS: 3 glowing pedestal relics — pick 1!
    const ids = [
      ...pickRelicPool(reservedRelics, 'rare', 1),
      ...pickRelicPool(reservedRelics, 'common', 2),
    ];
    // Guarantee uniqueness
    const unique = Array.from(new Set(ids));
    while (unique.length < 3) {
      const extra = pickRelicPool(new Set([...reservedRelics, ...unique]), 'any', 1)[0];
      if (!extra || unique.includes(extra)) break;
      unique.push(extra);
    }
    unique.forEach((id) => reservedRelics.add(id));
    const xs = [ROOM_W * 0.30, ROOM_W * 0.50, ROOM_W * 0.70];
    unique.forEach((id, i) => {
      room.pedestals.push({
        id: `t_${room.key}_${i}`,
        x: xs[i],
        y: ROOM_H * 0.52,
        relicId: id,
        taken: false,
        price: 0,
        hpCost: 0,
        isChoiceGroup: `choice_${room.key}`,
      });
    });
    addObs(room, 3, 2, 'statue');
    addObs(room, ROOM_COLS - 4, 2, 'statue');
    return;
  }

  if (room.type === 'shop') {
    // Merchant OldMan stands at top-center, 3 relics for coins + 1 heart + 1 bomb pack
    const ids = [
      ...pickRelicPool(reservedRelics, 'rare', 1),
      ...pickRelicPool(reservedRelics, 'common', 2),
    ];
    ids.forEach((id) => reservedRelics.add(id));
    const xs = [ROOM_W * 0.30, ROOM_W * 0.50, ROOM_W * 0.70];
    ids.forEach((id, i) => {
      const rarityMult = i === 0 ? 19 : 13;
      room.pedestals.push({
        id: `s_${room.key}_${i}`,
        x: xs[i],
        y: ROOM_H * 0.58,
        relicId: id,
        taken: false,
        price: rarityMult + (floorNum - 1) * 4,
        hpCost: 0,
      });
    });
    room.pickups.push({
      id: `shop_heart_${room.key}`,
      x: ROOM_W * 0.38,
      y: ROOM_H * 0.34,
      vx: 0,
      vy: 0,
      kind: 'heart',
      value: 2,
      life: 99999,
      bobPhase: 0,
    });
    return;
  }

  if (room.type === 'altar') {
    // Blood Altar (Devil Deal!): trade 1 Max Heart for a CURSED S-TIER RELIC!
    const ids = pickRelicPool(reservedRelics, 'cursed', 2);
    ids.forEach((id) => reservedRelics.add(id));
    const xs = [ROOM_W * 0.38, ROOM_W * 0.62];
    ids.forEach((id, i) => {
      room.pedestals.push({
        id: `a_${room.key}_${i}`,
        x: xs[i],
        y: ROOM_H * 0.54,
        relicId: id,
        taken: false,
        price: 0,
        hpCost: 2, // 1 full max heart container!
      });
    });
    addObs(room, 7, 2, 'statue');
    addObs(room, 5, 2, 'brazier');
    addObs(room, 9, 2, 'brazier');
    return;
  }

  if (room.type === 'secret') {
    // Bonus loot room full of coins, a shield, a bomb, and destructible pots!
    for (let i = 0; i < 6; i++) {
      room.pickups.push({
        id: `sec_c_${room.key}_${i}`,
        x: ROOM_W * (0.28 + (i % 3) * 0.22),
        y: ROOM_H * (i < 3 ? 0.38 : 0.62),
        vx: 0,
        vy: 0,
        kind: 'coin',
        value: 3,
        life: 99999,
        bobPhase: i * 0.8,
      });
    }
    room.pickups.push({
      id: `sec_sh_${room.key}`,
      x: ROOM_W * 0.5,
      y: ROOM_H * 0.5,
      vx: 0,
      vy: 0,
      kind: 'shield',
      value: 1,
      life: 99999,
      bobPhase: 0,
    });
    addObs(room, 3, 2, 'pot');
    addObs(room, 4, 2, 'pot');
    addObs(room, 10, 6, 'crate');
    addObs(room, 11, 6, 'crate');
    return;
  }

  if (room.type === 'boss') {
    // Wide open dramatic boss arena with corner braziers & 2 decorative statues
    addObs(room, 2, 2, 'pillar');
    addObs(room, ROOM_COLS - 3, 2, 'pillar');
    addObs(room, 2, ROOM_ROWS - 3, 'pillar');
    addObs(room, ROOM_COLS - 3, ROOM_ROWS - 3, 'pillar');
    return;
  }

  // === COMBAT ROOM ===
  const layout = randInt(0, 5);
  if (layout === 0) {
    // 4 classic pillars
    addObs(room, 4, 2, 'pillar');
    addObs(room, 10, 2, 'pillar');
    addObs(room, 4, 6, 'pillar');
    addObs(room, 10, 6, 'pillar');
    addObs(room, 2, 2, 'pot');
    addObs(room, 12, 6, 'crate');
  } else if (layout === 1) {
    // Central spike cross + corner pots
    addObs(room, 6, 4, 'spike');
    addObs(room, 8, 4, 'spike');
    addObs(room, 7, 3, 'spike');
    addObs(room, 7, 5, 'spike');
    addObs(room, 3, 2, 'pot');
    addObs(room, 11, 2, 'pot');
    addObs(room, 3, 6, 'pot');
    addObs(room, 11, 6, 'pot');
  } else if (layout === 2) {
    // Symmetric cover bars
    addObs(room, 5, 3, 'pillar');
    addObs(room, 5, 5, 'pillar');
    addObs(room, 9, 3, 'pillar');
    addObs(room, 9, 5, 'pillar');
    addObs(room, 7, 4, 'pot');
  } else if (layout === 3) {
    // Pot cluster arena
    for (let tx = 5; tx <= 9; tx += 2) {
      addObs(room, tx, 2, 'pot');
      addObs(room, tx, 6, 'crate');
    }
    addObs(room, 7, 4, 'statue');
  } else if (layout === 4) {
    // Twin diagonal pillars + spikes
    addObs(room, 4, 3, 'pillar');
    addObs(room, 10, 5, 'pillar');
    addObs(room, 6, 5, 'spike');
    addObs(room, 8, 3, 'spike');
  } else {
    // Open fast arena with corner crates
    addObs(room, 2, 2, 'crate');
    addObs(room, 12, 2, 'crate');
    addObs(room, 2, 6, 'pot');
    addObs(room, 12, 6, 'pot');
  }

  // Sweet-spot progressive ramp by (floorNum, room.depth):
  // Floor 1 Depth 1 = 3 basic enemies, 0% ambush.
  // Floor 1 Depth 2 = 3-4 enemies, 0% ambush.
  // Floor 1 Depth 3+ = 4-5 enemies, 20% small 2-add Wave 2.
  // Floor 2+ scales smoothly upward as player builds relic synergies!
  const d = Math.max(1, room.depth);
  let minCount = 3;
  let maxCount = 3;
  let wave2Chance = 0;
  let wave2Count = 2;

  if (floorNum === 1 && d === 1) {
    minCount = 3;
    maxCount = 3;
    wave2Chance = 0;
  } else if (floorNum === 1 && d === 2) {
    minCount = 3;
    maxCount = 4;
    wave2Chance = 0;
  } else if (floorNum === 1) {
    minCount = 4;
    maxCount = 5;
    wave2Chance = 0.20;
    wave2Count = 2;
  } else {
    minCount = Math.min(5, 3 + Math.floor((floorNum - 1) * 0.7) + (d >= 3 ? 1 : 0));
    maxCount = Math.min(7, minCount + 2);
    wave2Chance = Math.min(0.45, 0.20 + (floorNum - 1) * 0.10 + (d >= 3 ? 0.08 : 0));
    wave2Count = randInt(2, Math.min(4, 2 + floorNum - 1));
  }

  // Progressive enemy pool gating: early depth-1 rooms draw from the first 3 lighter enemies in the biome!
  const tierPool =
    floorNum === 1 && d === 1
      ? biome.enemyPool.slice(0, 4) // slime, bamboo, bat_blue, eye
      : d === 1
      ? biome.enemyPool.slice(0, Math.min(biome.enemyPool.length, 4))
      : biome.enemyPool;

  const count = randInt(minCount, maxCount);
  const blocked = new Set(room.obstacles.filter((o) => o.solid).map((o) => `${o.tx},${o.ty}`));
  const pickSpot = () => {
    for (let tries = 0; tries < 25; tries++) {
      const tx = randInt(2, ROOM_COLS - 3);
      const ty = randInt(2, ROOM_ROWS - 3);
      if (blocked.has(`${tx},${ty}`) || isNearDoor(tx, ty)) continue;
      return { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE };
    }
    return { x: ROOM_W * 0.5, y: ROOM_H * 0.5 };
  };
  for (let i = 0; i < count; i++) {
    const pos = pickSpot();
    room.enemySpawns.push({
      enemyId: pick(tierPool),
      x: pos.x,
      y: pos.y,
    });
  }
  if (Math.random() < wave2Chance) {
    room.wave2Spawns = [];
    for (let i = 0; i < wave2Count; i++) {
      const pos = pickSpot();
      room.wave2Spawns.push({
        enemyId: pick(biome.enemyPool),
        x: pos.x,
        y: pos.y,
      });
    }
  }
}
