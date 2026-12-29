export type Direction = 'up' | 'down' | 'left' | 'right';

export type RoomType = 'start' | 'combat' | 'treasure' | 'shop' | 'altar' | 'boss' | 'secret';

export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type DifficultyId = 'chill' | 'normal' | 'shura';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  desc: string;
  enemyHpMult: number;
  bossHpMult: number;
  bulletSpeedMult: number;
  fireRateMult: number; // enemy attack speed multiplier
  eliteChanceBonus: number;
  scoreMult: number;
}

export type Rarity = 'common' | 'rare' | 'cursed';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CharacterDef {
  id: string;
  name: string;
  role: string;
  desc: string;
  sheet: string;
  face: string;
  maxHp: number; // in half-hearts? We use whole units: 1 heart = 2 hp (half-heart precision, or 4hp) -> let's use 2 = 1 full heart
  speed: number;
  damage: number;
  fireRate: number; // shots per second
  projectileSprite: string;
  projectileSpeed: number;
  critChance: number;
  activeId: string;
  startingRelics: string[];
  accentColor: string;
  statsLabel: string[];
  dashClone?: boolean;
  meleeWave?: boolean;
  homingStart?: boolean;
}

export interface ActiveRelicDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  maxCharge: number; // rooms or kills scaled
}

export interface RelicDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  rarity: Rarity;
  cost: number; // coin cost in shop
  tags: string[];
  apply: (stats: ComputedStats) => void;
}

export interface SynergyDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  requires: string[]; // relic ids (at least 2 match)
}

export interface ComputedStats {
  damage: number;
  fireRate: number;
  speed: number;
  projectileSpeed: number;
  projectileScale: number;
  range: number;
  critChance: number;
  critMult: number;
  multishot: number; // extra shots in spread
  spreadAngle: number;
  pierce: number;
  bounce: number;
  homing: number; // steering strength
  boomerang: boolean;
  spectral: boolean; // passes through obstacles
  chainLightning: number; // bounces
  explosiveRadius: number;
  burn: number;
  freeze: number;
  poison: number;
  orbitals: number;
  killBurst: number; // shurikens spawned on enemy kill
  dashBombs: boolean;
  dashShurikens: number;
  dashClone: boolean;
  lifestealChance: number;
  bloodlust: number; // bonus fireRate per kill in room
  magnetRange: number;
  shieldRegen: number; // shields per floor
  bossDmgMult: number;
  coinMult: number;
}

export interface BiomeDef {
  id: string;
  floorName: string;
  wallOrigin: [number, number]; // tile col, row in TilesetWallSimple (5x5 block)
  floorOrigin: [number, number]; // tile col, row in TilesetInteriorFloor (6x5 block)
  ambientColor: string;
  ambientAlpha: number;
  torchColor: string;
  particleType: 'petal' | 'ember' | 'snow';
  musicKey: string;
  bossId: string;
  enemyPool: string[];
}

export interface EnemyDef {
  id: string;
  name: string;
  sprite: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  score: number;
  ai: 'chase' | 'hop' | 'shoot' | 'dash' | 'orbit' | 'split' | 'turret' | 'spiral';
  color: string;
  flying?: boolean;
  projectileSpeed?: number;
  projectileSprite?: string;
}

export interface BossDef {
  id: string;
  name: string;
  dir: string;
  face: string;
  hp: number;
  radius: number;
  frameW: number;
  frameH: number;
  idleFrames: number;
  walkFrames: number;
  attackFrames: number;
  hitFrames: number;
  hasWalk: boolean;
  hasAttack: boolean;
  attackSheet?: string;
  idleSheet?: string;
  walkSheet?: string;
  hitSheet?: string;
  accent: string;
  style: 'bamboo' | 'tengu' | 'samurai' | 'cyclop' | 'spirit';
}

export interface Obstacle {
  tx: number;
  ty: number;
  kind: 'pillar' | 'pot' | 'crate' | 'spike' | 'torch' | 'statue' | 'brazier' | 'hole';
  hp: number;
  maxHp: number;
  solid: boolean;
  destructible: boolean;
  broken?: boolean;
  variant?: number;
}

export interface Pedestal {
  id: string;
  x: number;
  y: number;
  relicId: string;
  taken: boolean;
  price: number; // 0 = free, >0 = coins
  hpCost: number; // 0 = free, >0 = maxHp cost (Blood Altar)
  isChoiceGroup?: string; // taking one removes others in same group
}

export interface Pickup {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'coin' | 'heart' | 'half_heart' | 'shield' | 'bomb' | 'key';
  value: number;
  life: number;
  bobPhase: number;
}

export interface Decal {
  x: number;
  y: number;
  kind: 'scorch' | 'pot' | 'wood' | 'blood' | 'slash' | 'ice';
  angle: number;
  size: number;
  color: string;
  alpha: number;
}

export interface RoomData {
  gx: number;
  gy: number;
  key: string;
  depth: number; // BFS distance from Start room (drives progressive difficulty!)
  type: RoomType;
  doors: Record<Direction, boolean>;
  visited: boolean;
  cleared: boolean;
  portalOpen?: boolean;
  obstacles: Obstacle[];
  pedestals: Pedestal[];
  pickups: Pickup[];
  decals: Decal[];
  enemySpawns: { enemyId: string; x: number; y: number }[];
  wave2Spawns?: { enemyId: string; x: number; y: number }[];
  wave2Triggered?: boolean;
  carpetStyle: number;
  floorSeed: number;
  floorBuffs: number;
}

export interface Projectile {
  id: number;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  originX: number;
  originY: number;
  radius: number;
  damage: number;
  sprite: string;
  angle: number;
  spinSpeed: number;
  life: number;
  maxLife: number;
  pierce: number;
  bounce: number;
  homing: number;
  boomerang: boolean;
  returning?: boolean;
  spectral: boolean;
  chainLightning: number;
  explosiveRadius: number;
  burn: number;
  freeze: number;
  poison: number;
  crit: boolean;
  hitIds: Set<number>;
  glowColor: string;
  scale: number;
  isSlashWave?: boolean;
  isPracticeOrb?: boolean;
}

export interface EnemyEntity {
  id: number;
  def: EnemyDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  facing: Direction;
  stateTimer: number;
  aiPhase: number;
  shootTimer: number;
  hitFlash: number;
  burnTimer: number;
  freezeTimer: number;
  poisonTimer: number;
  dotTick: number;
  squash: number;
  animTime: number;
  dashDir?: Vec2;
  telegraphTimer?: number;
  isElite?: boolean;
  spawnDelay: number;
}

export interface BossEntity {
  def: BossDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  state: 'idle' | 'move' | 'windup' | 'attack' | 'charge' | 'leap' | 'summon';
  stateTimer: number;
  attackIndex: number;
  hitFlash: number;
  freezeTimer: number;
  burnTimer: number;
  poisonTimer: number;
  dotTick: number;
  animTime: number;
  targetPos: Vec2;
  dir: number; // -1 left, 1 right
  spawnDelay: number;
}

export interface BombEntity {
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
  radius: number;
  damage: number;
  fromPlayer: boolean;
}

export interface ShadowClone {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  shootTimer: number;
  sheet: string;
}

export interface AnimFX {
  sheet: string;
  x: number;
  y: number;
  frameW: number;
  frameH: number;
  frames: number;
  fps: number;
  time: number;
  scale: number;
  angle: number;
  alpha: number;
  additive?: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity?: number;
  fade?: boolean;
}

export interface LightningArc {
  points: Vec2[];
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface PlayerState {
  charDef: CharacterDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Direction;
  aimAngle: number;
  hp: number;
  maxHp: number;
  shields: number;
  coins: number;
  bombs: number;
  keys: number;
  invulnTimer: number;
  hitFlash: number;
  shootTimer: number;
  dashCharges: number;
  maxDashCharges: number;
  dashRegenTimer: number;
  dashTimer: number;
  dashDir: Vec2;
  dashAfterimages: { x: number; y: number; alpha: number; facing: Direction }[];
  parryTimer: number;
  parryCooldown: number;
  activeId: string;
  activeCharge: number;
  activeMaxCharge: number;
  relics: string[];
  activeSynergies: string[];
  animTime: number;
  moving: boolean;
  roomKills: number;
  comboCount: number;
  comboTimer: number;
  critBuffTimer: number;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  shields: number;
  coins: number;
  bombs: number;
  combo: number;
  floorText: string;
  roomTag: string;
  activeIcon: string;
  activeName: string;
  activeCharge: number;
  activeMaxCharge: number;
  dashCharges: number;
  maxDashCharges: number;
  parryReady: boolean;
  boss: {
    name: string;
    face: string;
    hp: number;
    maxHp: number;
    phase: number;
  } | null;
  relics: string[];
  synergies: string[];
  muted: boolean;
  tooltip: {
    rarity: string;
    rarityColor: string;
    name: string;
    desc: string;
    cost: string;
  } | null;
  dialogue: {
    speaker: string;
    portrait: string;
    text: string;
    hint?: string;
  } | null;
}
