import { ActiveRelicDef, BiomeDef, BossDef, CharacterDef, ComputedStats, DifficultyDef, DifficultyId, EnemyDef, RelicDef, SynergyDef } from './types';

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  chill: {
    id: 'chill',
    name: '轻松',
    desc: '敌血 0.72x · 爽快割草',
    enemyHpMult: 0.72,
    bossHpMult: 0.72,
    bulletSpeedMult: 0.85,
    fireRateMult: 0.82,
    eliteChanceBonus: -0.08,
    scoreMult: 0.8,
  },
  normal: {
    id: 'normal',
    name: '试炼',
    desc: '标准平衡 · 循序渐进',
    enemyHpMult: 1.0,
    bossHpMult: 1.0,
    bulletSpeedMult: 1.0,
    fireRateMult: 1.0,
    eliteChanceBonus: 0,
    scoreMult: 1.0,
  },
  shura: {
    id: 'shura',
    name: '修罗',
    desc: '硬核弹幕 · 敌血 1.4x · 积分+50%',
    enemyHpMult: 1.4,
    bossHpMult: 1.4,
    bulletSpeedMult: 1.15,
    fireRateMult: 1.18,
    eliteChanceBonus: 0.12,
    scoreMult: 1.5,
  },
};

export const ROOM_COLS = 15;
export const ROOM_ROWS = 9;
export const TILE_SIZE = 16;
export const ROOM_W = ROOM_COLS * TILE_SIZE; // 240
export const ROOM_H = ROOM_ROWS * TILE_SIZE; // 144

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'ninja',
    name: '疾风忍 · 影',
    role: '影分身 / 高机动',
    desc: '灵活走位，影步闪避会在原地留下自动射击的影分身！',
    sheet: './assets/actors/chars/NinjaDark.png',
    face: './assets/actors/chars/NinjaDark_face.png',
    maxHp: 8,
    speed: 108,
    damage: 8.5,
    fireRate: 4.3,
    projectileSprite: './assets/fx/Shuriken.png',
    projectileSpeed: 245,
    critChance: 0.12,
    activeId: 'thunder_scroll',
    startingRelics: [],
    accentColor: '#5ce1e6',
    statsLabel: ['❤ 4', '速 ★★★', '攻 ★★☆'],
    dashClone: true,
  },
  {
    id: 'samurai',
    name: '绯刃侍 · 雷',
    role: '穿透苦无 / 强力弹反',
    desc: '自带 1 层护盾与 1 次穿透，居合弹反范围更大且冷却更快！',
    sheet: './assets/actors/chars/SamuraiRed.png',
    face: './assets/actors/chars/SamuraiRed_face.png',
    maxHp: 8,
    speed: 98,
    damage: 12.5,
    fireRate: 2.9,
    projectileSprite: './assets/fx/BigKunai.png',
    projectileSpeed: 225,
    critChance: 0.18,
    activeId: 'nova_seal',
    startingRelics: [],
    accentColor: '#f6a04e',
    statsLabel: ['❤ 4+盾', '速 ★★☆', '攻 ★★★'],
    meleeWave: true,
  },
  {
    id: 'shaman',
    name: '狐火巫 · 灵',
    role: '追踪灵珠 / 时停控制',
    desc: '灵弹自带追踪弧线，配备碎时沙漏从容化解弹幕！',
    sheet: './assets/actors/chars/Shaman.png',
    face: './assets/actors/chars/Shaman_face.png',
    maxHp: 8,
    speed: 102,
    damage: 7.5,
    fireRate: 4.5,
    projectileSprite: './assets/fx/EnergyBall.png',
    projectileSpeed: 205,
    critChance: 0.14,
    activeId: 'time_hourglass',
    startingRelics: [],
    accentColor: '#c084fc',
    statsLabel: ['❤ 4', '速 ★★★', '法 ★★★'],
    homingStart: true,
  },
];

export const ACTIVE_RELICS: Record<string, ActiveRelicDef> = {
  thunder_scroll: {
    id: 'thunder_scroll',
    name: '雷鸣卷轴',
    desc: '召请四道落雷劈向敌人并附加麻痹减速',
    icon: './assets/items/ScrollThunder.png',
    maxCharge: 12,
  },
  time_hourglass: {
    id: 'time_hourglass',
    name: '碎时沙漏',
    desc: '冻结全房敌人与弹幕 3.0 秒，并提升自身暴击',
    icon: './assets/items/Hourglass.png',
    maxCharge: 12,
  },
  nova_seal: {
    id: 'nova_seal',
    name: '绯炎爆阵',
    desc: '向四周爆发 14 枚火镖并震碎附近敌弹',
    icon: './assets/items/ScrollFire.png',
    maxCharge: 12,
  },
  heal_gourd: {
    id: 'heal_gourd',
    name: '神露葫芦',
    desc: '立即回复 1 颗红心并获得 1 层灵能护盾',
    icon: './assets/items/Gourd.png',
    maxCharge: 14,
  },
};

export const RELICS: RelicDef[] = [
  // === COMMON ===
  {
    id: 'twin_fangs',
    name: '双影苦无',
    desc: '多重射击 +1，单发伤害调整为 80%',
    icon: './assets/items/KunaiItem.png',
    rarity: 'common',
    cost: 12,
    tags: ['multi'],
    apply: (s) => {
      s.multishot += 1;
      s.spreadAngle = Math.max(s.spreadAngle, 0.15);
      s.damage *= 0.80;
    },
  },
  {
    id: 'jade_shuriken',
    name: '旋风手里剑',
    desc: '射速 +22%，弹速 +15%',
    icon: './assets/items/Shuriken2.png',
    rarity: 'common',
    cost: 11,
    tags: ['speed'],
    apply: (s) => {
      s.fireRate *= 1.22;
      s.projectileSpeed *= 1.15;
    },
  },
  {
    id: 'crimson_scarf',
    name: '绯风围巾',
    desc: '移速 +15%，暴击率 +10%',
    icon: './assets/items/ScarfRed.png',
    rarity: 'common',
    cost: 11,
    tags: ['crit'],
    apply: (s) => {
      s.speed *= 1.15;
      s.critChance += 0.10;
    },
  },
  {
    id: 'titan_gauntlet',
    name: '破军铁手',
    desc: '伤害 +25%，弹体体积增大',
    icon: './assets/items/Gauntlet.png',
    rarity: 'common',
    cost: 12,
    tags: ['heavy'],
    apply: (s) => {
      s.damage *= 1.25;
      s.projectileScale += 0.22;
    },
  },
  {
    id: 'winged_boots',
    name: '疾羽长靴',
    desc: '移速 +18%，金币吸附范围翻倍',
    icon: './assets/items/BootsWinged.png',
    rarity: 'common',
    cost: 11,
    tags: ['move'],
    apply: (s) => {
      s.speed *= 1.18;
      s.magnetRange += 75;
    },
  },
  {
    id: 'amber_ring',
    name: '金纹指环',
    desc: '暴击伤害 +45%，暴击率 +6%',
    icon: './assets/items/RingGold.png',
    rarity: 'common',
    cost: 13,
    tags: ['crit'],
    apply: (s) => {
      s.critMult += 0.45;
      s.critChance += 0.06;
    },
  },
  {
    id: 'ember_scroll',
    name: '炽焰忍卷',
    desc: '弹体附带灼烧伤害，伤害 +8%',
    icon: './assets/items/ScrollFire.png',
    rarity: 'common',
    cost: 13,
    tags: ['fire'],
    apply: (s) => {
      s.burn += 1;
      s.damage *= 1.08;
    },
  },
  {
    id: 'frost_scroll',
    name: '玄冰符印',
    desc: '命中冰缓敌人，降低移速与攻速',
    icon: './assets/items/ScrollIce.png',
    rarity: 'common',
    cost: 13,
    tags: ['ice'],
    apply: (s) => {
      s.freeze += 1;
    },
  },
  {
    id: 'venom_scroll',
    name: '青藤毒卷',
    desc: '命中施加持续剧毒，可叠加',
    icon: './assets/items/ScrollPlant.png',
    rarity: 'common',
    cost: 13,
    tags: ['poison'],
    apply: (s) => {
      s.poison += 1;
    },
  },
  {
    id: 'spirit_orb',
    name: '护身灵镖',
    desc: '召唤 +2 枚环绕手里剑，可切敌弹并伤敌',
    icon: './assets/items/RingShuriken.png',
    rarity: 'common',
    cost: 14,
    tags: ['orbit'],
    apply: (s) => {
      s.orbitals += 2;
    },
  },
  {
    id: 'gold_pouch',
    name: '招财忍袋',
    desc: '金币掉落 +45%，对首领伤害 +12%',
    icon: './assets/items/BeltPouch.png',
    rarity: 'common',
    cost: 11,
    tags: ['eco'],
    apply: (s) => {
      s.coinMult += 0.45;
      s.bossDmgMult += 0.12;
    },
  },
  {
    id: 'samurai_armor',
    name: '黑曜胴甲',
    desc: '每进入新楼层获得 +1 灵能护盾',
    icon: './assets/items/ArmorSamurai.png',
    rarity: 'common',
    cost: 13,
    tags: ['def'],
    apply: (s) => {
      s.shieldRegen += 1;
    },
  },

  // === RARE ===
  {
    id: 'lotus_burst',
    name: '千瓣莲华',
    desc: '多重射击 +2，单发伤害调整为 74%（贴脸爆发！）',
    icon: './assets/items/BookWind.png',
    rarity: 'rare',
    cost: 18,
    tags: ['multi'],
    apply: (s) => {
      s.multishot += 2;
      s.spreadAngle = Math.max(s.spreadAngle, 0.22);
      s.damage *= 0.74;
    },
  },
  {
    id: 'mirror_jade',
    name: '琉璃折镜',
    desc: '弹体可在墙壁反弹 2 次，狭窄地形绝杀',
    icon: './assets/items/Mirror.png',
    rarity: 'rare',
    cost: 18,
    tags: ['bounce'],
    apply: (s) => {
      s.bounce += 2;
      s.range *= 1.28;
    },
  },
  {
    id: 'phantom_edge',
    name: '幽影穿透',
    desc: '弹体穿透障碍与 +2 名敌人',
    icon: './assets/items/MagicSword.png',
    rarity: 'rare',
    cost: 19,
    tags: ['pierce'],
    apply: (s) => {
      s.pierce += 2;
      s.spectral = true;
    },
  },
  {
    id: 'foxfire_seal',
    name: '狐火追魂',
    desc: '所有弹体自动追踪最近敌人',
    icon: './assets/items/PendantBlue.png',
    rarity: 'rare',
    cost: 20,
    tags: ['homing'],
    apply: (s) => {
      s.homing += 3.6;
    },
  },
  {
    id: 'raijin_book',
    name: '雷神禁书',
    desc: '命中敌人触发 2 次连锁闪电！',
    icon: './assets/items/BookThunder.png',
    rarity: 'rare',
    cost: 21,
    tags: ['lightning'],
    apply: (s) => {
      s.chainLightning += 2;
    },
  },
  {
    id: 'boomerang_blade',
    name: '月牙回旋',
    desc: '弹体飞至末端折返，造成二段切割',
    icon: './assets/items/Scythe.png',
    rarity: 'rare',
    cost: 18,
    tags: ['boomerang'],
    apply: (s) => {
      s.boomerang = true;
      s.damage *= 1.05;
    },
  },
  {
    id: 'oni_bomb_book',
    name: '鬼火爆经',
    desc: '命中引发范围爆破溅射（清群利器！）',
    icon: './assets/items/BookFire.png',
    rarity: 'rare',
    cost: 22,
    tags: ['explode'],
    apply: (s) => {
      s.explosiveRadius = Math.max(s.explosiveRadius + 14, 24);
    },
  },
  {
    id: 'shadow_step_seal',
    name: '瞬影雷步',
    desc: '影步闪避会留下爆雷并释放 6 枚飞镖',
    icon: './assets/items/ScarfBlue.png',
    rarity: 'rare',
    cost: 18,
    tags: ['dash'],
    apply: (s) => {
      s.dashBombs = true;
      s.dashShurikens += 6;
    },
  },
  {
    id: 'shattered_star',
    name: '碎星遗印',
    desc: '击杀敌人爆出 4 枚碎星镖',
    icon: './assets/items/PendantGold.png',
    rarity: 'rare',
    cost: 18,
    tags: ['kill'],
    apply: (s) => {
      s.killBurst += 4;
    },
  },
  {
    id: 'fate_dice',
    name: '命运二十面骰',
    desc: '伤害 +14%、射速 +14%、暴击 +10%',
    icon: './assets/items/Dice20.png',
    rarity: 'rare',
    cost: 20,
    tags: ['crit', 'all'],
    apply: (s) => {
      s.damage *= 1.14;
      s.fireRate *= 1.14;
      s.critChance += 0.10;
    },
  },

  // === CURSED (S-TIER BLOOD ALTAR) ===
  {
    id: 'blood_pact',
    name: '血月修罗契',
    desc: '伤害 +40%、对首领 +20%、击杀叠狂暴',
    icon: './assets/items/BandageBlood.png',
    rarity: 'cursed',
    cost: 30,
    tags: ['heavy', 'cursed'],
    apply: (s) => {
      s.damage *= 1.40;
      s.bossDmgMult += 0.20;
      s.bloodlust += 0.06;
    },
  },
  {
    id: 'cursed_mirror',
    name: '阿修罗万象',
    desc: '多重射击 +2、穿透 +1、击杀微幅吸血',
    icon: './assets/items/BookDeath.png',
    rarity: 'cursed',
    cost: 32,
    tags: ['multi', 'pierce', 'cursed'],
    apply: (s) => {
      s.multishot += 2;
      s.pierce += 1;
      s.damage *= 0.72;
      s.lifestealChance += 0.06;
      s.spreadAngle = Math.max(s.spreadAngle, 0.18);
    },
  },
  {
    id: 'abyss_eye',
    name: '渊眼魔戒',
    desc: '射速 +32%、自动追踪、附带 2 次连锁雷',
    icon: './assets/items/RingPurple.png',
    rarity: 'cursed',
    cost: 32,
    tags: ['lightning', 'homing', 'cursed'],
    apply: (s) => {
      s.fireRate *= 1.32;
      s.homing += 3.0;
      s.chainLightning += 2;
    },
  },
  {
    id: 'skull_crown',
    name: '骸骨王冠',
    desc: '暴击率 +20%、暴伤 +65%、击杀叠射速',
    icon: './assets/items/Skull.png',
    rarity: 'cursed',
    cost: 30,
    tags: ['crit', 'cursed'],
    apply: (s) => {
      s.critChance += 0.20;
      s.critMult += 0.65;
      s.bloodlust += 0.08;
    },
  },
];

export const RELIC_MAP = Object.fromEntries(RELICS.map((r) => [r.id, r]));

export const SYNERGIES: SynergyDef[] = [
  {
    id: 'thunder_fox',
    name: '雷狐天罚',
    desc: '追踪+落雷：额外 +2 连锁并增伤 20%',
    icon: './assets/items/BookThunder.png',
    requires: ['foxfire_seal', 'raijin_book'],
  },
  {
    id: 'kaleidoscope',
    name: '万花镜刃',
    desc: '弹幕+折镜：额外 +2 反弹并加速 25%',
    icon: './assets/items/Mirror.png',
    requires: ['lotus_burst', 'mirror_jade'],
  },
  {
    id: 'frost_inferno',
    name: '冰爆炼狱',
    desc: '玄冰+爆经：爆炸范围 +18 并冻结爆心',
    icon: './assets/items/BookIce.png',
    requires: ['frost_scroll', 'oni_bomb_book'],
  },
  {
    id: 'star_storm',
    name: '碎星狂岚',
    desc: '碎星+双影：击杀爆发 +4 飞镖并提升射速',
    icon: './assets/items/PendantGold.png',
    requires: ['shattered_star', 'twin_fangs'],
  },
  {
    id: 'blood_reaper',
    name: '修罗收割',
    desc: '血契+骸冠：吸血几率 +8% 且暴击必燃',
    icon: './assets/items/Skull.png',
    requires: ['blood_pact', 'skull_crown'],
  },
  {
    id: 'storm_dancer',
    name: '风暴剑舞',
    desc: '护身灵镖+回旋：额外 +2 灵镖环绕并加伤',
    icon: './assets/items/RingShuriken.png',
    requires: ['spirit_orb', 'boomerang_blade'],
  },
];

export const ENEMIES: Record<string, EnemyDef> = {
  slime: {
    id: 'slime',
    name: '青苔史莱姆',
    sprite: './assets/actors/monsters/Slime.png',
    hp: 42,
    speed: 44,
    radius: 7,
    damage: 1,
    score: 20,
    ai: 'hop',
    color: '#6ec2d4',
    projectileSpeed: 94,
    projectileSprite: './assets/fx/EnergyBall.png',
  },
  slime_green: {
    id: 'slime_green',
    name: '毒液史莱姆',
    sprite: './assets/actors/monsters/Slime2.png',
    hp: 68,
    speed: 46,
    radius: 7,
    damage: 1,
    score: 28,
    ai: 'split',
    color: '#6ee7a8',
    projectileSpeed: 96,
    projectileSprite: './assets/fx/EnergyBall.png',
  },
  bamboo: {
    id: 'bamboo',
    name: '竹妖斥候',
    sprite: './assets/actors/monsters/Bamboo.png',
    hp: 56,
    speed: 50,
    radius: 7,
    damage: 1,
    score: 28,
    ai: 'chase',
    color: '#94c45c',
  },
  eye: {
    id: 'eye',
    name: '独眼游魂',
    sprite: './assets/actors/monsters/Eye.png',
    hp: 52,
    speed: 36,
    radius: 7,
    damage: 1,
    score: 32,
    ai: 'shoot',
    color: '#e66e7b',
    flying: true,
    projectileSpeed: 102,
    projectileSprite: './assets/fx/EnergyBall.png',
  },
  bat_blue: {
    id: 'bat_blue',
    name: '幽翼蝙蝠',
    sprite: './assets/actors/monsters/BlueBat.png',
    hp: 38,
    speed: 64,
    radius: 6,
    damage: 1,
    score: 25,
    ai: 'orbit',
    color: '#68a2ff',
    flying: true,
  },
  lantern_green: {
    id: 'lantern_green',
    name: '鬼火灯笼',
    sprite: './assets/actors/monsters/LanternGreen.png',
    hp: 68,
    speed: 28,
    radius: 7,
    damage: 1,
    score: 38,
    ai: 'turret',
    color: '#7ef2a6',
    flying: true,
    projectileSpeed: 95,
    projectileSprite: './assets/fx/ShurikenMagic.png',
  },
  lantern_red: {
    id: 'lantern_red',
    name: '绯焰灯笼',
    sprite: './assets/actors/monsters/LanternRed.png',
    hp: 96,
    speed: 32,
    radius: 8,
    damage: 1,
    score: 52,
    ai: 'spiral',
    color: '#ff6f4a',
    flying: true,
    projectileSpeed: 96,
    projectileSprite: './assets/fx/Fireball.png',
  },
  skull: {
    id: 'skull',
    name: '白骨游骑',
    sprite: './assets/actors/monsters/Skull.png',
    hp: 84,
    speed: 52,
    radius: 7,
    damage: 1,
    score: 45,
    ai: 'dash',
    color: '#e2dcd0',
    projectileSpeed: 102,
    projectileSprite: './assets/fx/EnergyBall.png',
  },
  skull_blue: {
    id: 'skull_blue',
    name: '寒霜骨魔',
    sprite: './assets/actors/monsters/SkullBlue.png',
    hp: 118,
    speed: 58,
    radius: 8,
    damage: 1,
    score: 62,
    ai: 'dash',
    color: '#6ad9ff',
    projectileSpeed: 112,
    projectileSprite: './assets/fx/IceSpike.png',
  },
  flam: {
    id: 'flam',
    name: '炎灵火种',
    sprite: './assets/actors/monsters/Flam.png',
    hp: 78,
    speed: 44,
    radius: 7,
    damage: 1,
    score: 45,
    ai: 'shoot',
    color: '#ff8a3b',
    flying: true,
    projectileSpeed: 114,
    projectileSprite: './assets/fx/Fireball.png',
  },
  spirit: {
    id: 'spirit',
    name: '苍炎怨灵',
    sprite: './assets/actors/monsters/Spirit.png',
    hp: 112,
    speed: 40,
    radius: 8,
    damage: 1,
    score: 60,
    ai: 'spiral',
    color: '#7fe2ff',
    flying: true,
    projectileSpeed: 104,
    projectileSprite: './assets/fx/IceSpike.png',
  },
  spider: {
    id: 'spider',
    name: '赤足鬼蛛',
    sprite: './assets/actors/monsters/SpiderRed.png',
    hp: 76,
    speed: 62,
    radius: 7,
    damage: 1,
    score: 46,
    ai: 'chase',
    color: '#e05050',
  },
  cyclope: {
    id: 'cyclope',
    name: '石眼力士',
    sprite: './assets/actors/monsters/Cyclope.png',
    hp: 132,
    speed: 40,
    radius: 9,
    damage: 2,
    score: 70,
    ai: 'hop',
    color: '#c48f6e',
    projectileSpeed: 98,
    projectileSprite: './assets/fx/Fireball.png',
  },
  dragon: {
    id: 'dragon',
    name: '幼渊火龙',
    sprite: './assets/actors/monsters/Dragon.png',
    hp: 142,
    speed: 42,
    radius: 9,
    damage: 1,
    score: 82,
    ai: 'shoot',
    color: '#f75842',
    flying: true,
    projectileSpeed: 122,
    projectileSprite: './assets/fx/Fireball.png',
  },
  beast: {
    id: 'beast',
    name: '寒牙巨兽',
    sprite: './assets/actors/monsters/Beast.png',
    hp: 162,
    speed: 54,
    radius: 9,
    damage: 2,
    score: 90,
    ai: 'dash',
    color: '#a3b5ff',
    projectileSpeed: 112,
    projectileSprite: './assets/fx/IceSpike.png',
  },
  mushroom: {
    id: 'mushroom',
    name: '孢子菌妖',
    sprite: './assets/actors/monsters/Mushroom.png',
    hp: 62,
    speed: 24,
    radius: 7,
    damage: 1,
    score: 36,
    ai: 'turret',
    color: '#d97856',
    projectileSpeed: 92,
    projectileSprite: './assets/fx/EnergyBall.png',
  },
};

export const BOSSES: Record<string, BossDef> = {
  bamboo_lord: {
    id: 'bamboo_lord',
    name: '巨竹魔神',
    dir: './assets/actors/bosses/GiantBamboo',
    face: './assets/actors/bosses/GiantBamboo/Faceset.png',
    hp: 760,
    radius: 22,
    frameW: 62,
    frameH: 62,
    idleFrames: 6,
    walkFrames: 12,
    attackFrames: 5,
    hitFrames: 4,
    hasWalk: true,
    hasAttack: true,
    accent: '#82d665',
    style: 'bamboo',
  },
  tengu_red: {
    id: 'tengu_red',
    name: '绯红天狗 · 修罗',
    dir: './assets/actors/bosses/TenguRed',
    face: './assets/actors/bosses/TenguRed/Faceset.png',
    hp: 1350,
    radius: 25,
    frameW: 82,
    frameH: 82,
    idleFrames: 6,
    walkFrames: 10,
    attackFrames: 15,
    hitFrames: 8,
    hasWalk: true,
    hasAttack: true,
    accent: '#ff524a',
    style: 'tengu',
  },
  giant_spirit: {
    id: 'giant_spirit',
    name: '霜渊妖灵 · 极夜',
    dir: './assets/actors/bosses/GiantSpirit',
    face: './assets/actors/bosses/GiantSpirit/Faceset.png',
    hp: 2100,
    radius: 24,
    frameW: 50,
    frameH: 50,
    idleFrames: 5,
    walkFrames: 5,
    attackFrames: 5,
    hitFrames: 3,
    hasWalk: false,
    hasAttack: false,
    accent: '#63e2ff',
    style: 'spirit',
  },
  demon_cyclop: {
    id: 'demon_cyclop',
    name: '独眼修罗王',
    dir: './assets/actors/bosses/DemonCyclop',
    face: './assets/actors/bosses/DemonCyclop/Faceset.png',
    hp: 2900,
    radius: 22,
    frameW: 50,
    frameH: 50,
    idleFrames: 5,
    walkFrames: 6,
    attackFrames: 5,
    hitFrames: 3,
    hasWalk: true,
    hasAttack: false,
    accent: '#d972ff',
    style: 'cyclop',
  },
};

export const BIOMES: BiomeDef[] = [
  {
    id: 'temple',
    floorName: '幽暗古寺',
    wallOrigin: [5, 6], // mossy stone green wall
    floorOrigin: [11, 6], // mossy stone floor 3x3 block (cols 11-13, rows 6-8)
    ambientColor: '#1a2420',
    ambientAlpha: 0.22,
    torchColor: 'rgba(255, 198, 102, 0.52)',
    particleType: 'petal',
    musicKey: 'floor1',
    bossId: 'bamboo_lord',
    enemyPool: ['slime', 'bamboo', 'bat_blue', 'eye', 'mushroom', 'lantern_green'],
  },
  {
    id: 'crimson_keep',
    floorName: '绯红地牢',
    wallOrigin: [0, 6], // warm brown brick wall
    floorOrigin: [11, 0], // warm stone temple floor 3x3 block (cols 11-13, rows 0-2)
    ambientColor: '#2a1216',
    ambientAlpha: 0.28,
    torchColor: 'rgba(255, 128, 68, 0.58)',
    particleType: 'ember',
    musicKey: 'floor2',
    bossId: 'tengu_red',
    enemyPool: ['skull', 'spider', 'flam', 'lantern_red', 'slime_green', 'cyclope'],
  },
  {
    id: 'frost_abyss',
    floorName: '寒霜深渊',
    wallOrigin: [5, 6], // tinted dark slate-blue via lighting
    floorOrigin: [11, 12], // dark obsidian cobble 3x3 block (cols 11-13, rows 12-14)
    ambientColor: '#0e1b30',
    ambientAlpha: 0.34,
    torchColor: 'rgba(92, 225, 255, 0.58)',
    particleType: 'snow',
    musicKey: 'floor3',
    bossId: 'giant_spirit',
    enemyPool: ['skull_blue', 'spirit', 'dragon', 'beast', 'eye', 'lantern_red'],
  },
];

export function computePlayerStats(charDef: CharacterDef, relicIds: string[], roomKills: number): { stats: ComputedStats; synergies: string[] } {
  const stats: ComputedStats = {
    damage: charDef.damage,
    fireRate: charDef.fireRate,
    speed: charDef.speed,
    projectileSpeed: charDef.projectileSpeed,
    projectileScale: 1.0,
    range: 195,
    critChance: charDef.critChance,
    critMult: 1.85,
    multishot: 0,
    spreadAngle: 0.12,
    pierce: charDef.meleeWave ? 1 : 0,
    bounce: 0,
    homing: charDef.homingStart ? 1.85 : 0,
    boomerang: false,
    spectral: false,
    chainLightning: 0,
    explosiveRadius: 0,
    burn: 0,
    freeze: 0,
    poison: 0,
    orbitals: 0,
    killBurst: 0,
    dashBombs: false,
    dashShurikens: 0,
    dashClone: !!charDef.dashClone,
    lifestealChance: 0,
    bloodlust: 0,
    magnetRange: 52,
    shieldRegen: 0,
    bossDmgMult: 1.0,
    coinMult: 1.0,
  };

  const ownedSet = new Set(relicIds);
  for (const id of relicIds) {
    const r = RELIC_MAP[id];
    if (r) r.apply(stats);
  }

  // Named Synergies!
  const synergies: string[] = [];
  for (const syn of SYNERGIES) {
    if (syn.requires.every((req) => ownedSet.has(req))) {
      synergies.push(syn.id);
      if (syn.id === 'thunder_fox') {
        stats.chainLightning += 2;
        stats.damage *= 1.2;
      } else if (syn.id === 'kaleidoscope') {
        stats.bounce += 2;
        stats.projectileSpeed *= 1.25;
      } else if (syn.id === 'frost_inferno') {
        stats.explosiveRadius += 18;
        stats.freeze += 1;
      } else if (syn.id === 'star_storm') {
        stats.killBurst += 4;
        stats.fireRate *= 1.22;
      } else if (syn.id === 'blood_reaper') {
        stats.lifestealChance += 0.08;
        stats.burn += 1;
      } else if (syn.id === 'storm_dancer') {
        stats.orbitals += 2;
        stats.damage *= 1.18;
      }
    }
  }

  // Bloodlust stacks per room kill
  if (stats.bloodlust > 0 && roomKills > 0) {
    stats.fireRate *= 1 + Math.min(0.8, stats.bloodlust * roomKills);
  }

  stats.critChance = Math.min(0.85, stats.critChance);
  stats.fireRate = Math.min(18, stats.fireRate);
  stats.speed = Math.min(195, stats.speed);
  return { stats, synergies };
}

export function getAllAssetPaths(): string[] {
  const paths = new Set<string>([
    './assets/actors/shadow.png',
    './assets/actors/chars/OldMan.png',
    './assets/actors/chars/OldMan_face.png',
    './assets/actors/chars/Master.png',
    './assets/actors/chars/Master_face.png',
    './assets/actors/chars/Statue.png',
    './assets/tiles/TilesetWallSimple.png',
    './assets/tiles/TilesetInteriorFloor.png',
    './assets/tiles/TilesetDungeon.png',
    './assets/tiles/TilesetElement.png',
    './assets/tiles/TilesetTemple.png',
    './assets/tiles/TilesetFloorDetail.png',
    './assets/tiles/TilesetHole.png',
    './assets/tiles/FlagRed.png',
    './assets/tiles/FlagBlue.png',
    './assets/tiles/FlagBlack.png',
    './assets/fx/Shuriken.png',
    './assets/fx/BigShuriken.png',
    './assets/fx/ShurikenMagic.png',
    './assets/fx/Kunai.png',
    './assets/fx/BigKunai.png',
    './assets/fx/Fireball.png',
    './assets/fx/EnergyBall.png',
    './assets/fx/BigEnergyBall.png',
    './assets/fx/IceSpike.png',
    './assets/fx/CanonBall.png',
    './assets/fx/Arrow.png',
    './assets/fx/Explosion.png',
    './assets/fx/Thunder.png',
    './assets/fx/Ice.png',
    './assets/fx/IceFlake.png',
    './assets/fx/Flam.png',
    './assets/fx/SlashCurved.png',
    './assets/fx/CircularSlash.png',
    './assets/fx/Cut.png',
    './assets/fx/ShieldBlue.png',
    './assets/fx/ShieldYellow.png',
    './assets/fx/Aura.png',
    './assets/fx/Spark.png',
    './assets/fx/CircleOrange.png',
    './assets/fx/CircleSpark.png',
    './assets/fx/CircleWhite.png',
    './assets/fx/Smoke.png',
    './assets/fx/SmokeCircular.png',
    './assets/fx/p_vase.png',
    './assets/fx/p_rock.png',
    './assets/fx/p_wood.png',
    './assets/fx/p_petal.png',
    './assets/fx/p_snow.png',
    './assets/fx/p_fire.png',
    './assets/fx/p_spark.png',
    './assets/items/Coin2.png',
    './assets/items/GoldCoin.png',
    './assets/items/Heart.png',
    './assets/items/LifePot.png',
    './assets/items/GoldKey.png',
    './assets/items/ChestSmall.png',
    './assets/items/ChestBig.png',
    './assets/items/Pot.png',
    './assets/items/Crate.png',
    './assets/items/Bomb.png',
    './assets/items/ShieldItem.png',
    './assets/ui/Heart.png',
    './assets/ui/IconHeart.png',
  ]);
  for (const c of CHARACTERS) {
    paths.add(c.sheet);
    paths.add(c.face);
  }
  for (const e of Object.values(ENEMIES)) {
    paths.add(e.sprite);
    if (e.projectileSprite) paths.add(e.projectileSprite);
  }
  for (const b of Object.values(BOSSES)) {
    paths.add(`${b.dir}/Idle.png`);
    paths.add(`${b.dir}/Hit.png`);
    paths.add(b.face);
    if (b.hasWalk) paths.add(`${b.dir}/Walk.png`);
    if (b.hasAttack) paths.add(`${b.dir}/Attack.png`);
  }
  for (const r of RELICS) paths.add(r.icon);
  for (const a of Object.values(ACTIVE_RELICS)) paths.add(a.icon);
  return Array.from(paths);
}
