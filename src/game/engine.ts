import { AssetStore } from './assets';
import { AudioManager } from './audio';
import {
  ACTIVE_RELICS,
  BIOMES,
  BOSSES,
  CHARACTERS,
  computePlayerStats,
  DIFFICULTIES,
  ENEMIES,
  RELIC_MAP,
  ROOM_COLS,
  ROOM_H,
  ROOM_ROWS,
  ROOM_W,
  SYNERGIES,
  TILE_SIZE,
} from './data';
import { generateFloor, roomKey } from './dungeon';
import { GameRenderer } from './renderer';
import {
  AnimFX,
  BiomeDef,
  BombEntity,
  BossEntity,
  CharacterDef,
  ComputedStats,
  DifficultyId,
  Direction,
  EnemyEntity,
  FloatingText,
  GameMode,
  HudSnapshot,
  LightningArc,
  Particle,
  Pedestal,
  Pickup,
  PlayerState,
  Projectile,
  RoomData,
  ShadowClone,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onToast: (icon: string, kicker: string, title: string, desc: string, isSynergy: boolean) => void;
  onModeChange: (mode: GameMode, summary?: RunSummary) => void;
}

export interface RunSummary {
  victory: boolean;
  floor: number;
  kills: number;
  bossesKilled: number;
  score: number;
  timeSec: number;
  relics: string[];
  synergies: string[];
}

export class GameEngine {
  private renderer: GameRenderer;
  private rafId = 0;
  private lastTime = 0;
  private mode: GameMode = 'title';
  private selectedChar: CharacterDef = CHARACTERS[0];
  private difficultyId: DifficultyId = 'normal';
  private tutorialEnabled = true;
  private mentorStage: 0 | 1 | 2 | 3 | 4 = 0; // 0=break pot, 1=dash, 2=deflect practice orb, 3=done/blessed, 4=off
  private mentorOrbTimer = 0;
  private seenRoomTips = new Set<string>();
  private dialogueState: { speaker: string; portrait: string; text: string; hint?: string } | null = null;
  private dialogueTimer = 0;

  private floorNum = 1;
  private biome: BiomeDef = BIOMES[0];
  private rooms = new Map<string, RoomData>();
  private currentKey = '0,0';
  private currentRoom!: RoomData;

  private player!: PlayerState;
  private stats!: ComputedStats;
  private enemies: EnemyEntity[] = [];
  private boss: BossEntity | null = null;
  private projectiles: Projectile[] = [];
  private bombs: BombEntity[] = [];
  private clones: ShadowClone[] = [];
  private fx: AnimFX[] = [];
  private particles: Particle[] = [];
  private ambientParticles: { x: number; y: number; vx: number; vy: number; phase: number; size: number }[] = [];
  private lightning: LightningArc[] = [];
  private floatingTexts: FloatingText[] = [];
  private orbitals: { x: number; y: number; angle: number }[] = [];

  private nextProjId = 1;
  private nextEnemyId = 1;
  private globalTime = 0;
  private runTime = 0;
  private kills = 0;
  private bossesKilled = 0;
  private score = 0;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private timeFreezeTimer = 0;
  private shakeMag = 0;
  private shakeX = 0;
  private shakeY = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private transitionAlpha = 0;
  private pedestalGraceTimer = 0;
  private roomClearPulse = 0;
  private bossSpawnWarning = 0;
  private hudAccum = 0;
  private spikeTimer = 0;
  private spikeActive = false;

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private mouseCanvasX = 0;
  private mouseCanvasY = 0;
  private mouseWorldX = ROOM_W * 0.65;
  private mouseWorldY = ROOM_H * 0.5;
  private canvasW = 1280;
  private canvasH = 720;

  constructor(
    private canvas: HTMLCanvasElement,
    private minimapCanvas: HTMLCanvasElement,
    private assets: AssetStore,
    public audio: AudioManager,
    private cb: EngineCallbacks
  ) {
    this.renderer = new GameRenderer(assets);
    this.bindInputs();
    this.initTitleScene();
  }

  public startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public selectCharacter(id: string): void {
    const found = CHARACTERS.find((c) => c.id === id);
    if (!found) return;
    this.selectedChar = found;
    this.audio.unlock();
    this.audio.play('move', { volume: 0.45 });
    if (this.mode === 'title') {
      this.initTitleScene();
    }
  }

  public selectDifficulty(id: DifficultyId): void {
    if (!DIFFICULTIES[id]) return;
    this.difficultyId = id;
    this.audio.unlock();
    this.audio.play('move', { volume: 0.45 });
  }

  public getDifficultyId(): DifficultyId {
    return this.difficultyId;
  }

  public isTutorialEnabled(): boolean {
    return this.tutorialEnabled;
  }

  public toggleTutorialEnabled(): boolean {
    this.tutorialEnabled = !this.tutorialEnabled;
    this.audio.unlock();
    this.audio.play('move', { volume: 0.4 });
    return this.tutorialEnabled;
  }

  public skipTutorial(): void {
    this.mentorStage = 4;
    this.dialogueState = null;
    this.dialogueTimer = 0;
    this.projectiles = this.projectiles.filter((p) => !p.isPracticeOrb);
    this.audio.play('cancel', { volume: 0.35 });
    this.pushHud();
  }

  private showDialogue(speaker: string, portrait: string, text: string, hint?: string, duration = 0): void {
    this.dialogueState = { speaker, portrait, text, hint };
    this.dialogueTimer = duration;
    this.audio.play('move', { volume: 0.25, pitch: 1.05 });
    this.pushHud();
  }

  private advanceMentorStage(stage: 0 | 1 | 2 | 3): void {
    if (this.mentorStage >= stage) return;
    this.mentorStage = stage;
    const face = './assets/actors/chars/Master_face.png';
    if (stage === 1) {
      this.audio.play('bonus', { volume: 0.5, pitch: 1.08 });
      this.showDialogue(
        '忍宗师父',
        face,
        '身手利落！面对敌人的密集弹幕时，用「影步」穿过去可以触发慢动作与暴击加成。试着闪避一次吧！',
        '按 SPACE 或 鼠标右键 施展影步 · 随时可直接走入发光门开始冒险'
      );
    } else if (stage === 2) {
      this.audio.play('bonus', { volume: 0.5, pitch: 1.15 });
      this.mentorOrbTimer = 0.5;
      this.showDialogue(
        '忍宗师父',
        face,
        '漂亮！最后一招：接好我发出的金色灵弹，趁它靠近时按 F 挥出「居合斩」，将弹幕原路弹反！',
        '瞄准飞来的金球按 F 弹反 · 也可以直接走进发光门跳过演练'
      );
    } else if (stage === 3) {
      this.projectiles = this.projectiles.filter((p) => !p.isPracticeOrb);
      this.player.shields = Math.min(6, this.player.shields + 1);
      this.player.coins += 6;
      this.audio.play('jingle_secret', { volume: 0.6 });
      this.spawnAnimFX('./assets/fx/ShieldBlue.png', this.player.x, this.player.y - 2, 24, 26, 6, 14, 1.4, 0, true);
      this.spawnFloatingText(this.player.x, this.player.y - 18, '+灵能护盾 +6G', '#7eeeff', 9);
      this.showDialogue(
        '忍宗师父',
        face,
        '出师了！记住右上角小地图：★秘宝殿三选一遗物、$行商阁买装备、†血月坛献祭换禁忌神器。这层灵盾送你，出发吧！',
        '穿过金色发光门踏入第一间试炼室',
        8.5
      );
    }
  }

  public startNewRun(): void {
    this.audio.unlock();
    this.audio.play('accept', { volume: 0.6 });
    this.floorNum = 1;
    this.kills = 0;
    this.bossesKilled = 0;
    this.score = 0;
    this.runTime = 0;
    this.timeFreezeTimer = 0;
    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.seenRoomTips.clear();
    this.dialogueState = null;
    this.dialogueTimer = 0;
    this.mentorStage = this.tutorialEnabled ? 0 : 4;
    this.mentorOrbTimer = 0;

    const c = this.selectedChar;
    this.player = {
      charDef: c,
      x: ROOM_W * 0.5,
      y: ROOM_H * 0.5,
      vx: 0,
      vy: 0,
      facing: 'down',
      aimAngle: 0,
      hp: c.maxHp,
      maxHp: c.maxHp,
      shields: c.id === 'samurai' ? 1 : 0,
      coins: 4,
      bombs: 2,
      keys: 1,
      invulnTimer: 0.5,
      hitFlash: 0,
      shootTimer: 0,
      dashCharges: 2,
      maxDashCharges: 2,
      dashRegenTimer: 0,
      dashTimer: 0,
      dashDir: { x: 1, y: 0 },
      dashAfterimages: [],
      parryTimer: 0,
      parryCooldown: 0,
      activeId: c.activeId,
      activeCharge: Math.floor(ACTIVE_RELICS[c.activeId].maxCharge * 0.7),
      activeMaxCharge: ACTIVE_RELICS[c.activeId].maxCharge,
      relics: [...c.startingRelics],
      activeSynergies: [],
      animTime: 0,
      moving: false,
      roomKills: 0,
      comboCount: 0,
      comboTimer: 0,
      critBuffTimer: 0,
    };
    this.recomputeStats(false);
    this.enterFloor(1);
    this.setMode('playing');
  }

  public continueEndless(): void {
    this.audio.unlock();
    this.audio.play('jingle_levelup', { volume: 0.55 });
    this.enterFloor(this.floorNum + 1);
    this.setMode('playing');
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.audio.play('move', { volume: 0.35 });
      this.setMode('paused');
    } else if (this.mode === 'paused') {
      this.audio.play('accept', { volume: 0.35 });
      this.setMode('playing');
    }
  }

  public returnToTitle(): void {
    this.audio.play('cancel', { volume: 0.4 });
    this.initTitleScene();
    this.setMode('title');
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public getStats(): ComputedStats {
    return this.stats;
  }

  public getPlayer(): PlayerState {
    return this.player;
  }

  public getFloorNum(): number {
    return this.floorNum;
  }

  public getSummary(victory: boolean): RunSummary {
    return {
      victory,
      floor: this.floorNum,
      kills: this.kills,
      bossesKilled: this.bossesKilled,
      score: Math.round(this.score),
      timeSec: Math.round(this.runTime),
      relics: [...this.player.relics],
      synergies: [...this.player.activeSynergies],
    };
  }

  private setMode(mode: GameMode, summary?: RunSummary): void {
    this.mode = mode;
    this.cb.onModeChange(mode, summary);
    this.pushHud();
  }

  private initTitleScene(): void {
    this.biome = BIOMES[0];
    this.floorNum = 1;
    this.renderer.clearCache();
    this.rooms = generateFloor(1, this.biome, new Set());
    this.currentKey = '0,0';
    this.currentRoom = this.rooms.get('0,0')!;
    this.enemies = [];
    this.boss = null;
    this.projectiles = [];
    this.bombs = [];
    this.clones = [];
    this.fx = [];
    this.particles = [];
    this.lightning = [];
    this.floatingTexts = [];
    const c = this.selectedChar;
    this.player = {
      charDef: c,
      x: ROOM_W * 0.5,
      y: ROOM_H * 0.52,
      vx: 0,
      vy: 0,
      facing: 'down',
      aimAngle: 0,
      hp: c.maxHp,
      maxHp: c.maxHp,
      shields: 0,
      coins: 0,
      bombs: 3,
      keys: 1,
      invulnTimer: 0,
      hitFlash: 0,
      shootTimer: 0,
      dashCharges: 2,
      maxDashCharges: 2,
      dashRegenTimer: 0,
      dashTimer: 0,
      dashDir: { x: 1, y: 0 },
      dashAfterimages: [],
      parryTimer: 0,
      parryCooldown: 0,
      activeId: c.activeId,
      activeCharge: 10,
      activeMaxCharge: 10,
      relics: [...c.startingRelics],
      activeSynergies: [],
      animTime: 0,
      moving: false,
      roomKills: 0,
      comboCount: 0,
      comboTimer: 0,
      critBuffTimer: 0,
    };
    this.recomputeStats(false);
    this.initAmbientParticles();
    this.audio.playMusic('title', 0.24);
  }

  private enterFloor(num: number): void {
    this.floorNum = num;
    this.biome = BIOMES[(num - 1) % BIOMES.length];
    this.renderer.clearCache();
    this.rooms = generateFloor(num, this.biome, new Set(this.player.relics));
    this.currentKey = '0,0';
    this.player.shields += this.stats.shieldRegen;
    this.enterRoom('0,0', null);
    this.initAmbientParticles();
    this.cb.onToast(
      './assets/items/Scroll.png',
      `第 ${num} 层${num > 3 ? ' · 无尽渊狱' : ''}`,
      this.biome.floorName,
      num > 3 ? '敌人更加狂暴，首领进化！' : '寻找星标秘宝、血坛与首领门',
      false
    );
    this.audio.playMusic(this.biome.musicKey, 0.26);
  }

  private initAmbientParticles(): void {
    this.ambientParticles = [];
    for (let i = 0; i < 16; i++) {
      this.ambientParticles.push({
        x: 16 + Math.random() * (ROOM_W - 32),
        y: 16 + Math.random() * (ROOM_H - 32),
        vx: this.biome.particleType === 'ember' ? (Math.random() - 0.5) * 8 : -5 - Math.random() * 6,
        vy: this.biome.particleType === 'ember' ? -10 - Math.random() * 10 : 8 + Math.random() * 8,
        phase: Math.random() * 10,
        size: this.biome.particleType === 'petal' ? 6 : 5,
      });
    }
  }

  private enterRoom(key: string, fromDir: Direction | null): void {
    const next = this.rooms.get(key);
    if (!next) return;
    this.currentKey = key;
    this.currentRoom = next;
    next.visited = true;

    this.projectiles = [];
    this.bombs = [];
    this.clones = [];
    this.fx = [];
    this.lightning = [];
    this.enemies = [];
    this.boss = null;
    this.player.roomKills = 0;
    this.player.dashAfterimages = [];
    this.transitionAlpha = 0.72;
    this.pedestalGraceTimer = 0.45;
    this.bossSpawnWarning = 0;

    // Position player near opposite doorway
    if (fromDir === 'up') {
      this.player.x = ROOM_W * 0.5;
      this.player.y = ROOM_H - 28;
      this.player.facing = 'up';
    } else if (fromDir === 'down') {
      this.player.x = ROOM_W * 0.5;
      this.player.y = 28;
      this.player.facing = 'down';
    } else if (fromDir === 'left') {
      this.player.x = ROOM_W - 28;
      this.player.y = ROOM_H * 0.5;
      this.player.facing = 'left';
    } else if (fromDir === 'right') {
      this.player.x = 28;
      this.player.y = ROOM_H * 0.5;
      this.player.facing = 'right';
    } else {
      this.player.x = ROOM_W * 0.5;
      this.player.y = ROOM_H * 0.54;
    }

    this.recomputeStats(false);

    // Leaving start room naturally finishes courtyard sparring (zero forced walls!)
    if (next.type !== 'start' && this.mentorStage < 3) {
      this.mentorStage = 4;
      this.dialogueState = null;
    }

    // Real-game RPG NPC Dialogue on first room visit (zero TODO checklists!)
    if (!this.seenRoomTips.has(next.type)) {
      this.seenRoomTips.add(next.type);
      const mFace = './assets/actors/chars/Master_face.png';
      const oldFace = './assets/actors/chars/OldMan_face.png';
      if (next.type === 'start' && this.floorNum === 1 && this.mentorStage === 0) {
        this.showDialogue(
          '忍宗师父',
          mFace,
          '影渊大门已启。先活动下手脚，瞄准并打碎角落的陶罐或木箱吧——地牢里的罐箱常藏着金币与生命补给！',
          'WASD 移动 · 鼠标/方向键 射击 · 随时可直接穿过发光门跳过教学'
        );
      } else if (next.type === 'combat' && this.floorNum === 1 && next.depth === 1) {
        this.showDialogue(
          '忍宗师父',
          mFace,
          '外围的魔物较弱，正好拿来练手。攒满左上角秘宝槽后按 E 释放大招！',
          '越深入地牢敌人越强，稳扎稳打收集遗物',
          5.2
        );
      } else if (next.type === 'treasure') {
        this.showDialogue(
          '忍宗师父',
          mFace,
          '这里是「秘宝殿」！走近石台可查看三件遗物的词条，选定一件拾取后其余两件便会消散，谨慎构筑！',
          '遗物之间组合还能觉醒强力「忍法共鸣」',
          5.8
        );
      } else if (next.type === 'shop') {
        this.showDialogue(
          '古寺行商',
          oldFace,
          '嘿嘿，稀客呀！杀怪掉的金币留着也没用，走近货台挑件趁手的秘宝吧！',
          '走近标价石台自动购买',
          5.0
        );
      } else if (next.type === 'altar') {
        this.showDialogue(
          '血月低语',
          './assets/actors/chars/Statue_face.png',
          '以一颗最大生命上限为代价，换取凌驾众生的禁忌 S 级神力……你敢缔结契约吗？',
          '高风险高回报 · 确认生命足够后再走近血坛',
          5.5
        );
      } else if (next.type === 'boss') {
        this.showDialogue(
          '忍宗师父',
          mFace,
          '强敌现身！留意它脚下的红圈蓄力预警，弹反敌弹或影步穿弹都能扭转战局——半血后它会进入狂暴！',
          '击败首领即可开启下层传送阵并获得稀有遗物',
          5.5
        );
      }
    }

    // Spawn enemies or boss if not yet cleared
    if (!next.cleared) {
      const diff = DIFFICULTIES[this.difficultyId];
      if (next.type === 'combat') {
        this.spawnEnemyWave(next.enemySpawns, 0.35);
        this.audio.playMusic(this.biome.musicKey, 0.26);
      } else if (next.type === 'boss') {
        const bossPool = ['bamboo_lord', 'tengu_red', 'giant_spirit', 'demon_cyclop'];
        const bid = this.floorNum <= 3 ? this.biome.bossId : bossPool[(this.floorNum - 1) % bossPool.length];
        const bdef = BOSSES[bid] ?? BOSSES.bamboo_lord;
        const hpScale =
          (this.floorNum <= 3 ? 1 + (this.floorNum - 1) * 0.15 : 1.3 * Math.pow(1.45, this.floorNum - 3)) *
          diff.bossHpMult;
        const maxHp = Math.round(bdef.hp * hpScale);
        this.boss = {
          def: bdef,
          x: ROOM_W * 0.5,
          y: ROOM_H * 0.38,
          vx: 0,
          vy: 0,
          hp: maxHp,
          maxHp,
          phase: 1,
          state: 'move',
          stateTimer: 0.85,
          attackIndex: 0,
          hitFlash: 0,
          freezeTimer: 0,
          burnTimer: 0,
          poisonTimer: 0,
          dotTick: 0,
          animTime: 0,
          targetPos: { x: ROOM_W * 0.5, y: ROOM_H * 0.38 },
          dir: 1,
          spawnDelay: 0.7,
        };
        this.bossSpawnWarning = 0.7;
        this.audio.play('voice_boss', { volume: 0.65, pitch: 0.88 });
        this.audio.playMusic(this.floorNum >= 3 ? 'boss_final' : 'boss', 0.30);
        this.shakeMag = Math.max(this.shakeMag, 4);
      }
    } else {
      if (next.type === 'treasure' || next.type === 'shop' || next.type === 'altar') {
        this.audio.playMusic('shrine', 0.24);
      } else {
        this.audio.playMusic(this.biome.musicKey, 0.25);
      }
    }

    this.pushHud();
  }

  private getRoomDepthMultipliers(): { hpMult: number; bSpeedMult: number; fRateMult: number; eliteChance: number } {
    const diff = DIFFICULTIES[this.difficultyId];
    const d = Math.max(1, this.currentRoom?.depth ?? 1);
    let floorBaseHp = 1.0;
    let depthHp = 1.0;
    let depthSpd = 1.0;
    let depthRate = 1.0;
    let baseElite = 0.14;

    if (this.floorNum === 1) {
      floorBaseHp = 1.0;
      if (d === 1) { depthHp = 0.78; depthSpd = 0.82; depthRate = 0.78; baseElite = 0; }
      else if (d === 2) { depthHp = 0.92; depthSpd = 0.90; depthRate = 0.88; baseElite = 0.08; }
      else { depthHp = 1.02; depthSpd = 0.96; depthRate = 0.95; baseElite = 0.12; }
    } else if (this.floorNum === 2) {
      floorBaseHp = 1.28;
      depthHp = d === 1 ? 0.94 : d === 2 ? 1.06 : 1.18;
      depthSpd = 1.02 + (d >= 3 ? 0.05 : 0);
      depthRate = 1.00 + (d >= 3 ? 0.05 : 0);
      baseElite = 0.15 + (d >= 3 ? 0.06 : 0);
    } else if (this.floorNum === 3) {
      floorBaseHp = 1.72;
      depthHp = d === 1 ? 0.96 : d === 2 ? 1.10 : 1.22;
      depthSpd = 1.12 + (d >= 3 ? 0.06 : 0);
      depthRate = 1.08 + (d >= 3 ? 0.06 : 0);
      baseElite = 0.22 + (d >= 3 ? 0.06 : 0);
    } else {
      floorBaseHp = 2.15 * Math.pow(1.35, this.floorNum - 3);
      depthHp = 1.0 + Math.min(0.25, (d - 1) * 0.1);
      depthSpd = 1.22;
      depthRate = 1.18;
      baseElite = 0.30;
    }

    const eliteChance = this.floorNum === 1 && d === 1 ? 0 : clamp(baseElite + diff.eliteChanceBonus, 0.0, 0.5);
    return {
      hpMult: floorBaseHp * depthHp * diff.enemyHpMult,
      bSpeedMult: depthSpd * diff.bulletSpeedMult,
      fRateMult: depthRate * diff.fireRateMult,
      eliteChance,
    };
  }

  private spawnEnemyWave(spawns: { enemyId: string; x: number; y: number }[], delay: number): void {
    const m = this.getRoomDepthMultipliers();

    for (const sp of spawns) {
      const def = ENEMIES[sp.enemyId] ?? ENEMIES.slime;
      const isElite = Math.random() < m.eliteChance;
      const hp = Math.round(def.hp * m.hpMult * (isElite ? 1.65 : 1));
      this.enemies.push({
        id: this.nextEnemyId++,
        def,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        hp,
        maxHp: hp,
        radius: def.radius * (isElite ? 1.18 : 1),
        facing: 'down',
        stateTimer: 0.3 + Math.random() * 0.45,
        aiPhase: Math.random() * Math.PI * 2,
        shootTimer: (0.55 + Math.random() * 0.65) / m.fRateMult,
        hitFlash: 0,
        burnTimer: 0,
        freezeTimer: 0,
        poisonTimer: 0,
        dotTick: 0,
        squash: 0,
        animTime: Math.random() * 4,
        isElite,
        spawnDelay: delay,
      });
    }
  }

  private recomputeStats(announceSynergy: boolean): void {
    const prevSyns = new Set(this.player.activeSynergies);
    const { stats, synergies } = computePlayerStats(this.player.charDef, this.player.relics, this.player.roomKills);
    this.stats = stats;
    this.player.activeSynergies = synergies;
    if (announceSynergy) {
      for (const sid of synergies) {
        if (!prevSyns.has(sid)) {
          const syn = SYNERGIES.find((s) => s.id === sid);
          if (syn) {
            this.audio.play('jingle_secret', { volume: 0.62 });
            this.flashColor = '#5ce1e6';
            this.flashAlpha = 0.28;
            this.cb.onToast(syn.icon, '✦ 忍法共鸣觉醒 ✦', syn.name, syn.desc, true);
          }
        }
      }
    }
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
        e.preventDefault();
      }
      this.keys.add(code);
      this.audio.unlock();

      if (code === 'KeyM') {
        this.audio.toggleMute();
        this.pushHud();
      } else if (code === 'Tab' || code === 'Escape') {
        if (this.mode === 'playing' || this.mode === 'paused') {
          this.togglePause();
        }
      } else if (this.mode === 'playing') {
        if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') this.tryDash();
        if (code === 'KeyF') this.tryParry();
        if (code === 'KeyE' || code === 'KeyQ') this.tryActiveRelic();
        if (code === 'KeyB') this.tryPlaceBomb();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseCanvasX = e.clientX - rect.left;
      this.mouseCanvasY = e.clientY - rect.top;
      this.updateMouseWorld();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2 && this.mode === 'playing') this.tryDash();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });
  }

  public resize(w: number, h: number): void {
    this.canvasW = w;
    this.canvasH = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    const ctx = this.canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.updateMouseWorld();
  }

  private updateMouseWorld(): void {
    const { scale, ox, oy } = this.renderer.getRoomViewport(this.canvasW, this.canvasH);
    this.mouseWorldX = (this.mouseCanvasX - ox) / scale;
    this.mouseWorldY = (this.mouseCanvasY - oy) / scale;
  }

  private update(rawDt: number): void {
    this.globalTime += rawDt;
    this.updateAmbientParticles(rawDt);

    if (this.mode === 'title') {
      this.player.animTime += rawDt * 0.5;
      return;
    }
    if (this.mode !== 'playing') return;

    this.transitionAlpha = Math.max(0, this.transitionAlpha - rawDt * 3.0);
    this.pedestalGraceTimer = Math.max(0, this.pedestalGraceTimer - rawDt);
    this.flashAlpha = Math.max(0, this.flashAlpha - rawDt * 2.8);
    this.roomClearPulse = Math.max(0, this.roomClearPulse - rawDt * 1.4);
    this.bossSpawnWarning = Math.max(0, this.bossSpawnWarning - rawDt);
    if (this.dialogueTimer > 0) {
      this.dialogueTimer -= rawDt;
      if (this.dialogueTimer <= 0) this.dialogueState = null;
    }

    // Live Mentor Deflect Sparring: fires a slow, friendly golden training orb in Start Room!
    if (this.floorNum === 1 && this.currentRoom.type === 'start' && this.mentorStage === 2) {
      this.mentorOrbTimer -= rawDt;
      if (this.mentorOrbTimer <= 0) {
        this.mentorOrbTimer = 1.85;
        const mx = this.currentRoom.doors.up ? ROOM_W * 0.5 - 28 : ROOM_W * 0.5;
        const my = 36;
        const a = Math.atan2(this.player.y - my, this.player.x - mx);
        this.projectiles.push({
          id: this.nextProjId++,
          fromPlayer: false,
          x: mx,
          y: my,
          vx: Math.cos(a) * 62,
          vy: Math.sin(a) * 62,
          originX: mx,
          originY: my,
          radius: 5.5,
          damage: 0, // Harmless practice orb!
          sprite: './assets/fx/BigEnergyBall.png',
          angle: a,
          spinSpeed: 4,
          life: 3.6,
          maxLife: 3.6,
          pierce: 0,
          bounce: 0,
          homing: 0,
          boomerang: false,
          spectral: false,
          chainLightning: 0,
          explosiveRadius: 0,
          burn: 0,
          freeze: 0,
          poison: 0,
          crit: false,
          hitIds: new Set(),
          glowColor: 'rgba(255, 224, 110, 0.85)',
          scale: 1.15,
          isPracticeOrb: true,
        });
        this.audio.play('fireball', { volume: 0.35, pitch: 1.1 });
      }
    }

    // Hitstop (punchy impact freeze frames!)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateShake(rawDt);
      return;
    }

    const timeScale = this.slowMoTimer > 0 ? 0.36 : 1.0;
    if (this.slowMoTimer > 0) this.slowMoTimer -= rawDt;
    const dt = rawDt * timeScale;
    this.runTime += rawDt;

    if (this.timeFreezeTimer > 0) this.timeFreezeTimer = Math.max(0, this.timeFreezeTimer - dt);

    // Periodic spike traps in combat rooms
    this.spikeTimer += dt;
    this.spikeActive = Math.sin(this.spikeTimer * 1.65) > 0.35;

    this.updateShake(rawDt);
    this.updatePlayer(dt);
    this.updateOrbitals(dt);
    this.updateClones(dt);
    this.updateBombs(dt);
    this.updateEnemies(this.timeFreezeTimer > 0 ? 0 : dt);
    this.updateBoss(this.timeFreezeTimer > 0 ? 0 : dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updatePedestals();
    this.updateFX(dt);
    this.updateDoorTransitions();

    // Descent portal after clearing boss!
    if (this.currentRoom.portalOpen) {
      const px = ROOM_W * 0.5;
      const py = ROOM_H * 0.42;
      if (dist(this.player.x, this.player.y, px, py) < 16) {
        this.currentRoom.portalOpen = false;
        this.audio.play('jingle_levelup', { volume: 0.62 });
        if (this.floorNum === 3) {
          this.audio.playMusic('victory', 0.28, true);
          this.setMode('victory', this.getSummary(true));
          return;
        } else {
          this.enterFloor(this.floorNum + 1);
          return;
        }
      }
    }

    this.hudAccum += rawDt;
    if (this.hudAccum >= 0.06) {
      this.hudAccum = 0;
      this.pushHud();
    }
  }

  private updateShake(dt: number): void {
    if (this.shakeMag > 0.05) {
      this.shakeX = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeY = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeMag *= Math.pow(0.001, dt);
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  private updateAmbientParticles(dt: number): void {
    for (const ap of this.ambientParticles) {
      ap.x += ap.vx * dt + Math.sin(this.globalTime * 1.5 + ap.phase) * 4 * dt;
      ap.y += ap.vy * dt;
      if (ap.y > ROOM_H - 12) { ap.y = 14; ap.x = 16 + Math.random() * (ROOM_W - 32); }
      if (ap.y < 12) { ap.y = ROOM_H - 14; ap.x = 16 + Math.random() * (ROOM_W - 32); }
      if (ap.x < 12) ap.x = ROOM_W - 14;
      if (ap.x > ROOM_W - 12) ap.x = 14;
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.shootTimer = Math.max(0, p.shootTimer - dt);
    p.parryTimer = Math.max(0, p.parryTimer - dt);
    p.parryCooldown = Math.max(0, p.parryCooldown - dt);
    p.critBuffTimer = Math.max(0, p.critBuffTimer - dt);

    if (p.comboTimer > 0) {
      p.comboTimer -= dt;
      if (p.comboTimer <= 0) p.comboCount = 0;
    }

    // Dash charge regeneration
    if (p.dashCharges < p.maxDashCharges) {
      p.dashRegenTimer += dt;
      if (p.dashRegenTimer >= 1.25) {
        p.dashRegenTimer = 0;
        p.dashCharges++;
      }
    }

    // Fade afterimages
    for (let i = p.dashAfterimages.length - 1; i >= 0; i--) {
      p.dashAfterimages[i].alpha -= dt * 4.2;
      if (p.dashAfterimages[i].alpha <= 0) p.dashAfterimages.splice(i, 1);
    }

    // Movement vector
    let ix = 0;
    let iy = 0;
    if (this.keys.has('KeyW')) iy -= 1;
    if (this.keys.has('KeyS')) iy += 1;
    if (this.keys.has('KeyA')) ix -= 1;
    if (this.keys.has('KeyD')) ix += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 0) { ix /= mag; iy /= mag; }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.x += p.dashDir.x * this.stats.speed * 2.85 * dt;
      p.y += p.dashDir.y * this.stats.speed * 2.85 * dt;
      if (Math.random() < 0.7) {
        p.dashAfterimages.push({ x: p.x, y: p.y, alpha: 0.9, facing: p.facing });
      }
      // Check PERFECT DODGE through enemy bullet!
      for (const proj of this.projectiles) {
        if (!proj.fromPlayer && dist(p.x, p.y, proj.x, proj.y) < proj.radius + 9) {
          if (p.critBuffTimer < 2.2) {
            this.slowMoTimer = 0.24;
            p.critBuffTimer = 2.8;
            p.activeCharge = Math.min(p.activeMaxCharge, p.activeCharge + 1);
            this.audio.play('magic2', { volume: 0.65, pitch: 1.25 });
            this.spawnFloatingText(p.x, p.y - 16, '完美闪避!', '#ffe272', 8);
            this.spawnBurst(p.x, p.y, '#5ce1e6', 10, 68);
          }
        }
      }
    } else {
      p.vx = ix * this.stats.speed;
      p.vy = iy * this.stats.speed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.moving = mag > 0;
      if (p.moving) p.animTime += dt;
    }

    this.resolveEntityWorldCollisions(p, 5.8, false);

    // Spike trap damage
    if (this.spikeActive && p.dashTimer <= 0 && !this.currentRoom.cleared) {
      for (const obs of this.currentRoom.obstacles) {
        if (obs.kind !== 'spike') continue;
        const sx = obs.tx * TILE_SIZE + 8;
        const sy = obs.ty * TILE_SIZE + 8;
        if (dist(p.x, p.y, sx, sy) < 6.5) {
          this.damagePlayer(1);
        }
      }
    }

    // Aiming: Arrow keys override for classic Isaac feel, otherwise Mouse aim!
    let ax = 0;
    let ay = 0;
    if (this.keys.has('ArrowUp')) ay -= 1;
    if (this.keys.has('ArrowDown')) ay += 1;
    if (this.keys.has('ArrowLeft')) ax -= 1;
    if (this.keys.has('ArrowRight')) ax += 1;
    const shootingArrows = ax !== 0 || ay !== 0;

    if (shootingArrows) {
      p.aimAngle = Math.atan2(ay, ax);
    } else {
      p.aimAngle = Math.atan2(this.mouseWorldY - p.y, this.mouseWorldX - p.x);
    }

    // Update facing direction toward aim when firing, else movement
    const deg = (p.aimAngle * 180) / Math.PI;
    if (this.mouseDown || shootingArrows) {
      if (deg >= -45 && deg <= 45) p.facing = 'right';
      else if (deg > 45 && deg < 135) p.facing = 'down';
      else if (deg < -45 && deg > -135) p.facing = 'up';
      else p.facing = 'left';
    } else if (mag > 0) {
      if (Math.abs(ix) > Math.abs(iy)) p.facing = ix > 0 ? 'right' : 'left';
      else p.facing = iy > 0 ? 'down' : 'up';
    }

    // Fire!
    if ((this.mouseDown || shootingArrows) && p.shootTimer <= 0) {
      this.firePlayerVolley(p.x, p.y - 2, p.aimAngle);
      p.shootTimer = 1 / this.stats.fireRate;
    }
  }

  private tryDash(): void {
    const p = this.player;
    if (p.dashCharges <= 0 || p.dashTimer > 0) return;
    p.dashCharges--;
    p.dashTimer = 0.16;
    p.invulnTimer = Math.max(p.invulnTimer, 0.24);

    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyW')) dy -= 1;
    if (this.keys.has('KeyS')) dy += 1;
    if (this.keys.has('KeyA')) dx -= 1;
    if (this.keys.has('KeyD')) dx += 1;
    if (dx === 0 && dy === 0) {
      dx = Math.cos(p.aimAngle);
      dy = Math.sin(p.aimAngle);
    } else {
      const m = Math.hypot(dx, dy);
      dx /= m;
      dy /= m;
    }
    p.dashDir = { x: dx, y: dy };
    this.audio.play('whoosh', { volume: 0.52, pitchJitter: 0.08 });
    this.spawnAnimFX('./assets/fx/Smoke.png', p.x, p.y + 2, 32, 32, 6, 18, 0.55);
    if (this.mentorStage === 1) this.advanceMentorStage(2);

    // Hero / Relic dash synergies!
    if (this.stats.dashClone) {
      this.clones.push({
        x: p.x,
        y: p.y,
        life: 2.5,
        maxLife: 2.5,
        shootTimer: 0.32,
        sheet: p.charDef.sheet,
      });
    }
    if (this.stats.dashBombs) {
      this.bombs.push({
        x: p.x,
        y: p.y,
        timer: 0.85,
        maxTimer: 0.85,
        radius: 34,
        damage: Math.max(28, this.stats.damage * 2.8),
        fromPlayer: true,
      });
    }
    if (this.stats.dashShurikens > 0) {
      for (let i = 0; i < this.stats.dashShurikens; i++) {
        const a = (i / this.stats.dashShurikens) * Math.PI * 2;
        this.spawnPlayerProjectile(p.x, p.y - 2, a, 0.72, './assets/fx/ShurikenMagic.png');
      }
    }
  }

  private tryParry(): void {
    const p = this.player;
    if (p.parryCooldown > 0) return;
    p.parryTimer = 0.22;
    p.parryCooldown = p.charDef.meleeWave ? 0.62 : 0.78;
    this.audio.play('sword', { volume: 0.58, pitchJitter: 0.08 });

    const slashX = p.x + Math.cos(p.aimAngle) * 14;
    const slashY = p.y + Math.sin(p.aimAngle) * 14;
    this.spawnAnimFX(
      p.charDef.meleeWave ? './assets/fx/CircularSlash.png' : './assets/fx/SlashCurved.png',
      slashX,
      slashY,
      32,
      32,
      4,
      20,
      p.charDef.meleeWave ? 1.25 : 1.05,
      p.aimAngle,
      true
    );

    const parryRadius = p.charDef.meleeWave ? 30 : 24;
    let deflected = 0;
    for (const proj of this.projectiles) {
      if (proj.fromPlayer) continue;
      if (dist(slashX, slashY, proj.x, proj.y) < parryRadius || dist(p.x, p.y, proj.x, proj.y) < 18) {
        proj.fromPlayer = true;
        proj.damage = Math.max(26, this.stats.damage * 3.0);
        proj.crit = true;
        const speed = Math.hypot(proj.vx, proj.vy) * 1.75;
        proj.vx = Math.cos(p.aimAngle) * speed;
        proj.vy = Math.sin(p.aimAngle) * speed;
        proj.angle = p.aimAngle;
        proj.life = 1.6;
        proj.glowColor = 'rgba(255, 224, 110, 0.9)';
        proj.sprite = './assets/fx/BigShuriken.png';
        proj.scale = 1.2;
        if (proj.isPracticeOrb && this.mentorStage === 2) {
          this.advanceMentorStage(3);
        }
        deflected++;
      }
    }

    if (deflected > 0) {
      this.hitstopTimer = 0.06;
      this.shakeMag = Math.max(this.shakeMag, 4.5);
      this.flashColor = '#ffe494';
      this.flashAlpha = 0.22;
      p.critBuffTimer = Math.max(p.critBuffTimer, 2.5);
      p.parryCooldown *= 0.45; // Skill reward: deflecting cuts parry cooldown in half!
      p.activeCharge = Math.min(p.activeMaxCharge, p.activeCharge + 1);
      this.audio.play('impact', { volume: 0.72, pitch: 1.3 });
      this.spawnFloatingText(p.x, p.y - 18, `居合弹反 x${deflected}!`, '#ffe272', 9);
      this.spawnBurst(slashX, slashY, '#ffe272', 14, 90);
    }

    // Melee slash damage + pot break!
    for (const obs of this.currentRoom.obstacles) {
      if (obs.destructible && !obs.broken) {
        if (dist(slashX, slashY, obs.tx * 16 + 8, obs.ty * 16 + 8) < parryRadius) {
          this.breakObstacle(obs);
        }
      }
    }
    for (const e of [...this.enemies]) {
      if (e.spawnDelay <= 0 && dist(slashX, slashY, e.x, e.y) < parryRadius + e.radius) {
        this.damageEnemy(e, this.stats.damage * (p.charDef.meleeWave ? 1.55 : 1.15), false, Math.cos(p.aimAngle) * 110, Math.sin(p.aimAngle) * 110);
      }
    }
    if (this.boss && this.boss.spawnDelay <= 0 && dist(slashX, slashY, this.boss.x, this.boss.y) < parryRadius + this.boss.def.radius) {
      this.damageBoss(this.boss, this.stats.damage * (p.charDef.meleeWave ? 1.55 : 1.15), false);
    }
  }

  private tryActiveRelic(): void {
    const p = this.player;
    if (p.activeCharge < p.activeMaxCharge) {
      this.audio.play('cancel', { volume: 0.3 });
      return;
    }
    p.activeCharge = 0;
    const id = p.activeId;
    this.shakeMag = Math.max(this.shakeMag, 5);
    this.audio.play('magic1', { volume: 0.7 });

    if (id === 'thunder_scroll') {
      // Strike up to 4 enemies or boss with jagged lightning!
      const targets: { x: number; y: number; enemy?: EnemyEntity; boss?: BossEntity }[] = [];
      for (const e of this.enemies) {
        if (e.spawnDelay <= 0) targets.push({ x: e.x, y: e.y, enemy: e });
      }
      if (this.boss && this.boss.spawnDelay <= 0) {
        for (let i = 0; i < 2; i++) targets.push({ x: this.boss.x, y: this.boss.y, boss: this.boss });
      }
      const chosen = targets.slice(0, 4);
      for (const t of chosen) {
        this.spawnAnimFX('./assets/fx/Thunder.png', t.x, t.y - 8, 32, 28, 5, 16, 1.3, 0, true);
        this.addLightning(t.x, t.y - 70, t.x, t.y, '#7eeeff');
        if (t.enemy) {
          t.enemy.freezeTimer = Math.max(t.enemy.freezeTimer, 1.8);
          this.damageEnemy(t.enemy, Math.max(38, this.stats.damage * 3.8), true, 0, 0);
        } else if (t.boss) {
          this.damageBoss(t.boss, Math.max(32, this.stats.damage * 2.6), true);
        }
      }
      this.flashColor = '#7eeeff';
      this.flashAlpha = 0.24;
      this.audio.play('impact2', { volume: 0.75, pitch: 0.9 });
    } else if (id === 'time_hourglass') {
      this.timeFreezeTimer = 3.0;
      p.critBuffTimer = 3.6;
      this.flashColor = '#66e2ff';
      this.flashAlpha = 0.25;
      this.spawnFloatingText(p.x, p.y - 18, '时停领域!', '#7ef0ff', 9);
      this.audio.play('spirit', { volume: 0.75 });
    } else if (id === 'nova_seal') {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        this.spawnPlayerProjectile(p.x, p.y - 2, a, 1.25, './assets/fx/Fireball.png');
      }
      // Destroy nearby enemy bullets
      this.projectiles = this.projectiles.filter((pr) => pr.fromPlayer || dist(pr.x, pr.y, p.x, p.y) > 74);
      this.spawnAnimFX('./assets/fx/Explosion.png', p.x, p.y, 40, 40, 9, 20, 1.35, 0, true);
      this.audio.play('explosion', { volume: 0.65 });
    } else if (id === 'heal_gourd') {
      p.hp = Math.min(p.maxHp, p.hp + 2);
      p.shields = Math.min(6, p.shields + 1);
      this.spawnFloatingText(p.x, p.y - 16, '+1 心 / +护盾', '#7effb2', 8);
      this.audio.play('heal', { volume: 0.7 });
    }
    this.pushHud();
  }

  private tryPlaceBomb(): void {
    const p = this.player;
    if (p.bombs <= 0) return;
    p.bombs--;
    this.bombs.push({
      x: p.x,
      y: p.y + 2,
      timer: 1.4,
      maxTimer: 1.4,
      radius: 44,
      damage: Math.max(70, this.stats.damage * 5),
      fromPlayer: true,
    });
    this.audio.play('jump', { volume: 0.5, pitch: 0.8 });
    this.pushHud();
  }

  private firePlayerVolley(x: number, y: number, baseAngle: number): void {
    const count = 1 + this.stats.multishot;
    const spread = this.stats.spreadAngle;
    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : (i - (count - 1) * 0.5) * spread;
      this.spawnPlayerProjectile(x, y, baseAngle + offset, 1.0);
    }
    this.audio.play('shoot', { volume: 0.24, pitch: 1.05, pitchJitter: 0.11, minIntervalMs: 55 });
  }

  private spawnPlayerProjectile(x: number, y: number, angle: number, dmgMult: number, spriteOverride?: string): void {
    const p = this.player;
    const critChance = this.stats.critChance + (p.critBuffTimer > 0 ? 0.35 : 0);
    const crit = Math.random() < critChance;
    const dmg = this.stats.damage * dmgMult * (crit ? this.stats.critMult : 1.0);
    const speed = this.stats.projectileSpeed;
    let sprite = spriteOverride ?? p.charDef.projectileSprite;
    if (this.stats.burn > 0 && !spriteOverride) sprite = './assets/fx/Fireball.png';
    else if (this.stats.chainLightning > 0 && !spriteOverride) sprite = './assets/fx/ShurikenMagic.png';
    else if (this.stats.freeze > 0 && !spriteOverride) sprite = './assets/fx/IceSpike.png';
    else if (this.stats.projectileScale >= 1.25 && !spriteOverride) sprite = './assets/fx/BigShuriken.png';

    const glowColor = crit
      ? 'rgba(255, 224, 108, 0.72)'
      : this.stats.burn > 0
      ? 'rgba(255, 118, 56, 0.65)'
      : this.stats.freeze > 0
      ? 'rgba(92, 228, 255, 0.65)'
      : this.stats.chainLightning > 0
      ? 'rgba(130, 210, 255, 0.7)'
      : 'rgba(110, 240, 255, 0.45)';

    const maxLife = this.stats.range / speed;
    this.projectiles.push({
      id: this.nextProjId++,
      fromPlayer: true,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      originX: x,
      originY: y,
      radius: 4.5 * this.stats.projectileScale,
      damage: dmg,
      sprite,
      angle,
      spinSpeed: sprite.includes('Shuriken') ? 18 : 0,
      life: maxLife,
      maxLife,
      pierce: this.stats.pierce,
      bounce: this.stats.bounce,
      homing: this.stats.homing,
      boomerang: this.stats.boomerang,
      spectral: this.stats.spectral,
      chainLightning: this.stats.chainLightning,
      explosiveRadius: this.stats.explosiveRadius,
      burn: this.stats.burn,
      freeze: this.stats.freeze,
      poison: this.stats.poison,
      crit,
      hitIds: new Set(),
      glowColor,
      scale: this.stats.projectileScale,
    });
  }

  private spawnEnemyProjectile(x: number, y: number, angle: number, speed: number, sprite = './assets/fx/EnergyBall.png', damage = 1, color = 'rgba(255, 86, 102, 0.72)'): void {
    this.projectiles.push({
      id: this.nextProjId++,
      fromPlayer: false,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      originX: x,
      originY: y,
      radius: 4.2,
      damage,
      sprite,
      angle,
      spinSpeed: sprite.includes('Shuriken') ? 11 : 0,
      life: 4.2,
      maxLife: 4.2,
      pierce: 0,
      bounce: 0,
      homing: 0,
      boomerang: false,
      spectral: false,
      chainLightning: 0,
      explosiveRadius: 0,
      burn: 0,
      freeze: 0,
      poison: 0,
      crit: false,
      hitIds: new Set(),
      glowColor: color,
      scale: 0.95,
    });
  }

  private updateOrbitals(dt: number): void {
    const count = this.stats.orbitals;
    this.orbitals = [];
    if (count <= 0) return;
    const rad = 22;
    for (let i = 0; i < count; i++) {
      const a = this.globalTime * 4.4 + (i / count) * Math.PI * 2;
      const ox = this.player.x + Math.cos(a) * rad;
      const oy = this.player.y + Math.sin(a) * rad;
      this.orbitals.push({ x: ox, y: oy, angle: a });

      // Destroy incoming enemy bullets!
      for (let j = this.projectiles.length - 1; j >= 0; j--) {
        const pr = this.projectiles[j];
        if (!pr.fromPlayer && dist(ox, oy, pr.x, pr.y) < 8) {
          this.spawnBurst(pr.x, pr.y, '#7ef0ff', 4, 42);
          this.projectiles.splice(j, 1);
          this.audio.play('bounce', { volume: 0.25, pitch: 1.4, minIntervalMs: 80 });
        }
      }

      // Slice enemies touched by orbital
      for (const e of [...this.enemies]) {
        if (e.spawnDelay <= 0 && dist(ox, oy, e.x, e.y) < 8 + e.radius) {
          this.damageEnemy(e, this.stats.damage * 1.4 * dt * 4, false, 0, 0);
        }
      }
      if (this.boss && this.boss.spawnDelay <= 0 && dist(ox, oy, this.boss.x, this.boss.y) < 8 + this.boss.def.radius) {
        this.damageBoss(this.boss, this.stats.damage * 1.4 * dt * 4, false);
      }
    }
  }

  private updateClones(dt: number): void {
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const cl = this.clones[i];
      cl.life -= dt;
      cl.shootTimer -= dt;
      if (cl.life <= 0) {
        this.spawnAnimFX('./assets/fx/Smoke.png', cl.x, cl.y, 32, 32, 6, 20, 0.5);
        this.clones.splice(i, 1);
        continue;
      }
      if (cl.shootTimer <= 0) {
        const target = this.findNearestTarget(cl.x, cl.y);
        if (target) {
          const a = Math.atan2(target.y - cl.y, target.x - cl.x);
          this.spawnPlayerProjectile(cl.x, cl.y - 2, a, 0.55, './assets/fx/ShurikenMagic.png');
          cl.shootTimer = 0.38;
        } else {
          cl.shootTimer = 0.25;
        }
      }
    }
  }

  private updateBombs(dt: number): void {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.timer -= dt;
      if (b.timer <= 0) {
        this.detonateExplosion(b.x, b.y, b.radius, b.damage, b.fromPlayer);
        this.bombs.splice(i, 1);
      }
    }
  }

  private detonateExplosion(x: number, y: number, radius: number, damage: number, fromPlayer: boolean): void {
    this.spawnAnimFX('./assets/fx/Explosion.png', x, y, 40, 40, 9, 20, Math.max(0.85, radius / 26), 0, true);
    this.audio.playOneOf(['explosion', 'explosion2'], { volume: 0.65, pitchJitter: 0.08 });
    this.shakeMag = Math.max(this.shakeMag, radius > 34 ? 6.5 : 3.2);
    this.currentRoom.decals.push({
      x, y, kind: 'scorch', angle: 0, size: radius * 0.42, color: '#130c14', alpha: 0.42,
    });
    if (this.currentRoom.decals.length > 36) this.currentRoom.decals.shift();

    for (const obs of this.currentRoom.obstacles) {
      if (obs.destructible && !obs.broken && dist(x, y, obs.tx * 16 + 8, obs.ty * 16 + 8) < radius) {
        this.breakObstacle(obs);
      }
    }

    if (fromPlayer) {
      for (const e of [...this.enemies]) {
        if (e.spawnDelay <= 0 && dist(x, y, e.x, e.y) < radius + e.radius) {
          const a = Math.atan2(e.y - y, e.x - x);
          if (this.stats.freeze > 0 && this.player.activeSynergies.includes('frost_inferno')) {
            e.freezeTimer = Math.max(e.freezeTimer, 2.2);
          }
          this.damageEnemy(e, damage, true, Math.cos(a) * 140, Math.sin(a) * 140);
        }
      }
      if (this.boss && this.boss.spawnDelay <= 0 && dist(x, y, this.boss.x, this.boss.y) < radius + this.boss.def.radius) {
        this.damageBoss(this.boss, damage * 0.72, true);
      }
    } else if (dist(x, y, this.player.x, this.player.y) < radius) {
      this.damagePlayer(1);
    }
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.spawnDelay > 0) {
        e.spawnDelay -= dt;
        if (e.spawnDelay <= 0) this.spawnAnimFX('./assets/fx/Smoke.png', e.x, e.y, 32, 32, 6, 20, 0.55);
        continue;
      }

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.squash = Math.max(0, e.squash - dt * 5);
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      e.poisonTimer = Math.max(0, e.poisonTimer - dt);

      // DoT ticks
      if (e.burnTimer > 0 || e.poisonTimer > 0) {
        e.dotTick += dt;
        if (e.dotTick >= 0.45) {
          e.dotTick = 0;
          const dotDmg = (e.burnTimer > 0 ? 5 : 0) + (e.poisonTimer > 0 ? 6 : 0);
          if (dotDmg > 0) this.damageEnemy(e, dotDmg, false, 0, 0, true);
          if (e.hp <= 0) continue;
        }
      }

      const rm = this.getRoomDepthMultipliers();
      const slow = e.freezeTimer > 0 ? 0.5 : 1.0;
      const edt = dt * slow;
      e.animTime += edt;
      e.aiPhase += edt;

      const dx = this.player.x - e.x;
      const dy = this.player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const bSpeedMult = rm.bSpeedMult;
      const fRateMult = rm.fRateMult * (e.isElite ? 1.18 : 1);

      if (Math.abs(dx) > Math.abs(dy)) e.facing = dx > 0 ? 'right' : 'left';
      else e.facing = dy > 0 ? 'down' : 'up';

      // Smart Aggressive AI Archetypes
      if (e.def.ai === 'chase' || e.def.ai === 'split') {
        // Flanking weave + periodic sprint burst so players must kite & dodge!
        const flank = Math.sin(e.aiPhase * 2.8 + e.id) * 0.42;
        const burst = Math.sin(e.aiPhase * 1.9) > 0.65 ? 1.35 : 1.0;
        const tx = nx - ny * flank;
        const ty = ny + nx * flank;
        e.vx = e.vx * 0.8 + tx * e.def.speed * burst * 0.2;
        e.vy = e.vy * 0.8 + ty * e.def.speed * burst * 0.2;
      } else if (e.def.ai === 'hop') {
        e.stateTimer -= edt;
        if (e.stateTimer <= 0) {
          e.stateTimer = (0.85 + Math.random() * 0.35) / fRateMult;
          const leadX = this.player.x + this.player.vx * 0.14 - e.x;
          const leadY = this.player.y + this.player.vy * 0.14 - e.y;
          const ld = Math.hypot(leadX, leadY) || 1;
          e.vx = (leadX / ld) * e.def.speed * 2.15;
          e.vy = (leadY / ld) * e.def.speed * 2.15;
          e.squash = 0.9;
          // Only Cyclope & Elites emit a 4-way shockwave cross!
          if (e.isElite || e.def.id === 'cyclope') {
            const pSpd = (e.def.projectileSpeed ?? 96) * bSpeedMult;
            const pSpr = e.def.projectileSprite ?? './assets/fx/EnergyBall.png';
            const off = e.aiPhase;
            for (let k = 0; k < 4; k++) {
              this.spawnEnemyProjectile(e.x, e.y, off + (k / 4) * Math.PI * 2, pSpd * 0.85, pSpr, e.def.damage);
            }
          }
        } else {
          e.vx *= Math.pow(0.08, edt);
          e.vy *= Math.pow(0.08, edt);
        }
      } else if (e.def.ai === 'orbit') {
        const perpX = -ny;
        const perpY = nx;
        const dive = Math.sin(e.aiPhase * 2.6) > 0.55 ? 1.1 : 0.45;
        const pull = d > 60 ? 0.78 : d < 24 ? -0.35 : dive;
        e.vx = (nx * pull + perpX * 0.95) * e.def.speed;
        e.vy = (ny * pull + perpY * 0.95) * e.def.speed;
      } else if (e.def.ai === 'dash') {
        e.stateTimer -= edt;
        if (e.telegraphTimer && e.telegraphTimer > 0) {
          e.telegraphTimer -= edt;
          e.vx *= 0.8;
          e.vy *= 0.8;
          if (e.telegraphTimer <= 0 && e.dashDir) {
            e.vx = e.dashDir.x * e.def.speed * 3.0;
            e.vy = e.dashDir.y * e.def.speed * 3.0;
            e.stateTimer = 0.52;
            // Only Elites / Floor 3 release flanking shots while dashing!
            if (e.isElite || this.floorNum >= 3) {
              const da = Math.atan2(e.dashDir.y, e.dashDir.x);
              const pSpd = (e.def.projectileSpeed ?? 104) * bSpeedMult;
              const pSpr = e.def.projectileSprite ?? './assets/fx/EnergyBall.png';
              this.spawnEnemyProjectile(e.x, e.y, da + 0.6, pSpd * 0.82, pSpr, 1);
              this.spawnEnemyProjectile(e.x, e.y, da - 0.6, pSpd * 0.82, pSpr, 1);
            }
            this.audio.play('whoosh2', { volume: 0.25, pitch: 1.2, minIntervalMs: 120 });
          }
        } else if (e.stateTimer <= 0) {
          const leadX = this.player.x + this.player.vx * 0.14 - e.x;
          const leadY = this.player.y + this.player.vy * 0.14 - e.y;
          const ld = Math.hypot(leadX, leadY) || 1;
          e.dashDir = { x: leadX / ld, y: leadY / ld };
          e.telegraphTimer = 0.48;
          e.stateTimer = 1.45 / fRateMult;
        } else {
          e.vx *= Math.pow(0.22, edt);
          e.vy *= Math.pow(0.22, edt);
        }
      } else if (e.def.ai === 'shoot' || e.def.ai === 'turret' || e.def.ai === 'spiral') {
        const desiredDist = e.def.ai === 'turret' ? 84 : 70;
        const push = d < desiredDist - 12 ? -0.85 : d > desiredDist + 16 ? 0.78 : 0;
        e.vx = nx * e.def.speed * push + Math.sin(e.aiPhase * 2.2) * 20;
        e.vy = ny * e.def.speed * push + Math.cos(e.aiPhase * 2.2) * 20;

        e.shootTimer -= edt;
        if (e.shootTimer <= 0) {
          const pSpeed = (e.def.projectileSpeed ?? 100) * bSpeedMult;
          const travelT = clamp(d / pSpeed, 0.06, 0.4);
          const leadFactor = this.floorNum === 1 ? 0.25 : 0.5;
          const aimA = Math.atan2(
            this.player.y + this.player.vy * travelT * leadFactor - e.y,
            this.player.x + this.player.vx * travelT * leadFactor - e.x
          );
          const pSprite = e.def.projectileSprite ?? './assets/fx/EnergyBall.png';
          if (e.def.ai === 'spiral') {
            const cnt = e.isElite ? 8 : 6;
            for (let k = 0; k < cnt; k++) {
              this.spawnEnemyProjectile(e.x, e.y, e.aiPhase * 1.2 + (k / cnt) * Math.PI * 2, pSpeed * 0.88, pSprite, e.def.damage);
            }
            e.shootTimer = 1.85 / fRateMult;
          } else if (e.def.ai === 'turret') {
            if (this.floorNum === 1 && !e.isElite) {
              // Floor 1: clean dodgeable 3-way spread
              for (let k = -1; k <= 1; k++) {
                this.spawnEnemyProjectile(e.x, e.y, aimA + k * 0.26, pSpeed, pSprite, e.def.damage);
              }
            } else if (Math.floor(e.aiPhase) % 2 === 0) {
              for (let k = -1; k <= 1; k++) {
                this.spawnEnemyProjectile(e.x, e.y, aimA + k * 0.22, pSpeed, pSprite, e.def.damage);
              }
            } else {
              for (let k = 0; k < 6; k++) {
                this.spawnEnemyProjectile(e.x, e.y, aimA + (k / 6) * Math.PI * 2, pSpeed * 0.82, pSprite, e.def.damage);
              }
            }
            e.shootTimer = 1.75 / fRateMult;
          } else {
            // Floor 1 non-elite fires 1 clean aimed shot; Floor 2+ / Elites fire 2-3 shot spread!
            const spread = e.isElite ? [-0.15, 0, 0.15] : this.floorNum >= 2 ? [-0.1, 0.1] : [0];
            for (const off of spread) {
              this.spawnEnemyProjectile(e.x, e.y, aimA + off, pSpeed, pSprite, e.def.damage);
            }
            e.shootTimer = 1.55 / fRateMult;
          }
          this.audio.play('fireball', { volume: 0.2, pitch: 1.15, minIntervalMs: 120 });
        }
      }

      e.x += e.vx * edt;
      e.y += e.vy * edt;

      // Soft separation between enemies
      for (const other of this.enemies) {
        if (other === e || other.spawnDelay > 0) continue;
        const sdx = e.x - other.x;
        const sdy = e.y - other.y;
        const sd = Math.hypot(sdx, sdy);
        if (sd > 0 && sd < e.radius + other.radius) {
          const push = (e.radius + other.radius - sd) * 0.5;
          e.x += (sdx / sd) * push;
          e.y += (sdy / sd) * push;
        }
      }

      this.resolveEntityWorldCollisions(e, e.radius, !!e.def.flying);

      // Contact damage
      if (dist(e.x, e.y, this.player.x, this.player.y) < e.radius + 5.2) {
        this.damagePlayer(e.def.damage);
      }
    }
  }

  private updateBoss(dt: number): void {
    const b = this.boss;
    if (!b) return;
    if (b.spawnDelay > 0) {
      b.spawnDelay -= dt;
      return;
    }

    b.hitFlash = Math.max(0, b.hitFlash - dt);
    b.freezeTimer = Math.max(0, b.freezeTimer - dt);
    b.burnTimer = Math.max(0, b.burnTimer - dt);
    b.poisonTimer = Math.max(0, b.poisonTimer - dt);

    if (b.burnTimer > 0 || b.poisonTimer > 0) {
      b.dotTick += dt;
      if (b.dotTick >= 0.5) {
        b.dotTick = 0;
        this.damageBoss(b, (b.burnTimer > 0 ? 6 : 0) + (b.poisonTimer > 0 ? 7 : 0), false, true);
        if (!this.boss) return;
      }
    }

    const slow = b.freezeTimer > 0 ? 0.65 : 1.0;
    const bdt = dt * slow;
    b.animTime += bdt;

    // Phase 2 transition at 55% HP!
    if (b.phase === 1 && b.hp <= b.maxHp * 0.55) {
      b.phase = 2;
      this.shakeMag = 7;
      this.flashColor = b.def.accent;
      this.flashAlpha = 0.34;
      this.audio.play('voice_boss', { volume: 0.72, pitch: 1.15 });
      this.spawnFloatingText(b.x, b.y - 26, '第二阶段 · 狂暴!', '#ff8066', 10);
      this.spawnAnimFX('./assets/fx/CircleOrange.png', b.x, b.y, 32, 32, 4, 12, 2.2, 0, true);
    }

    const diff = DIFFICULTIES[this.difficultyId];
    const bSpd = diff.bulletSpeedMult * (1 + Math.min(0.35, (this.floorNum - 1) * 0.1));
    const dx = this.player.x - b.x;
    const dy = this.player.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    b.dir = dx >= 0 ? 1 : -1;
    const speedMult = (b.phase === 2 ? 1.35 : 1.05) * diff.fireRateMult;

    b.stateTimer -= bdt;

    if (b.state === 'move') {
      b.x += (dx / d) * 42 * speedMult * bdt;
      b.y += (dy / d) * 34 * speedMult * bdt;
      if (b.stateTimer <= 0) {
        b.state = 'windup';
        b.stateTimer = (b.phase === 2 ? 0.38 : 0.52) / diff.fireRateMult;
        b.attackIndex = (b.attackIndex + 1) % 4;
      }
    } else if (b.state === 'windup') {
      if (b.stateTimer <= 0) {
        b.state = 'attack';
        const leadA = Math.atan2(this.player.y + this.player.vy * 0.25 - b.y, this.player.x + this.player.vx * 0.25 - b.x);
        const pSprite =
          b.def.style === 'spirit'
            ? './assets/fx/IceSpike.png'
            : b.def.style === 'bamboo'
            ? './assets/fx/ShurikenMagic.png'
            : './assets/fx/Fireball.png';

        if (b.attackIndex === 0) {
          // Clean Readable Bullet Ring (Phase 2 adds gentle inner ring!)
          const count = b.phase === 2 ? 14 : 10;
          for (let i = 0; i < count; i++) {
            const a = leadA + (i / count) * Math.PI * 2;
            this.spawnEnemyProjectile(b.x, b.y, a, (b.phase === 2 ? 98 : 84) * bSpd, pSprite, 1);
          }
          this.audio.play('fireball', { volume: 0.45, pitch: 0.9 });
          b.stateTimer = 0.72;
        } else if (b.attackIndex === 1) {
          // Aimed Fan Volley + Telegraph Dash Charge!
          const waves = b.phase === 2 ? 7 : 5;
          for (let i = 0; i < waves; i++) {
            const off = (i - (waves - 1) * 0.5) * 0.21;
            this.spawnEnemyProjectile(b.x, b.y, leadA + off, 114 * bSpd, pSprite, 1);
          }
          b.targetPos = { x: Math.cos(leadA), y: Math.sin(leadA) };
          b.state = 'charge';
          b.stateTimer = 0.40;
          this.audio.play('whoosh', { volume: 0.55, pitch: 0.75 });
        } else if (b.attackIndex === 2) {
          // Boss Signature Pattern: Alternating Star Burst!
          if (b.def.style === 'spirit') {
            this.spawnAnimFX('./assets/fx/Smoke.png', b.x, b.y, 32, 32, 6, 18, 1.4);
            b.x = 52 + Math.random() * (ROOM_W - 104);
            b.y = 40 + Math.random() * (ROOM_H - 80);
            this.spawnAnimFX('./assets/fx/CircleSpark.png', b.x, b.y, 32, 32, 6, 18, 1.5, 0, true);
          }
          const spikes = b.phase === 2 ? 16 : 10;
          for (let i = 0; i < spikes; i++) {
            const a = (i / spikes) * Math.PI * 2 + this.globalTime;
            this.spawnEnemyProjectile(b.x, b.y, a, (i % 2 === 0 ? 104 : 74) * bSpd, pSprite, 1);
          }
          this.shakeMag = Math.max(this.shakeMag, 4.5);
          this.audio.play('impact2', { volume: 0.55, pitch: 0.8 });
          b.stateTimer = 0.8;
        } else {
          // Pattern 4: 3-way burst + Phase 2 summons 1 add if room has none!
          for (let k = -1; k <= 1; k++) {
            this.spawnEnemyProjectile(b.x, b.y, leadA + k * 0.16, 118 * bSpd, pSprite, 1);
          }
          if (b.phase === 2 && this.enemies.length === 0) {
            const addPool = this.biome.enemyPool.slice(0, 3);
            const addId = addPool[Math.floor(Math.random() * addPool.length)];
            this.spawnEnemyWave(
              [{ enemyId: addId, x: clamp(b.x + (b.x > ROOM_W * 0.5 ? -32 : 32), 32, ROOM_W - 32), y: clamp(b.y + 18, 32, ROOM_H - 32) }],
              0.5
            );
            this.audio.play('alert', { volume: 0.45 });
            this.spawnFloatingText(b.x, b.y - 26, '召唤随从!', '#ffb870', 8);
          }
          b.stateTimer = 0.78;
        }
      }
    } else if (b.state === 'charge') {
      b.x += b.targetPos.x * 135 * speedMult * bdt;
      b.y += b.targetPos.y * 135 * speedMult * bdt;
      if (b.stateTimer <= 0) {
        b.state = 'move';
        b.stateTimer = (b.phase === 2 ? 0.85 : 1.12) / diff.fireRateMult;
        this.shakeMag = Math.max(this.shakeMag, 3);
      }
    } else if (b.state === 'attack') {
      if (b.stateTimer <= 0) {
        b.state = 'move';
        b.stateTimer = (b.phase === 2 ? 0.82 : 1.08) / diff.fireRateMult;
      }
    }

    b.x = clamp(b.x, 34, ROOM_W - 34);
    b.y = clamp(b.y, 34, ROOM_H - 34);

    if (dist(b.x, b.y, this.player.x, this.player.y) < b.def.radius * 0.72 + 5) {
      this.damagePlayer(1);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const pdt = !pr.fromPlayer && this.timeFreezeTimer > 0 ? 0 : dt;
      pr.life -= pdt;
      if (pr.life <= 0) {
        if (pr.explosiveRadius > 0 && pr.fromPlayer) {
          this.detonateExplosion(pr.x, pr.y, pr.explosiveRadius, pr.damage * 0.65, true);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Homing curve (Foxfire Seal!)
      if (pr.fromPlayer && pr.homing > 0) {
        const target = this.findNearestTarget(pr.x, pr.y);
        if (target) {
          const speed = Math.hypot(pr.vx, pr.vy) || 1;
          const curA = Math.atan2(pr.vy, pr.vx);
          const wantA = Math.atan2(target.y - pr.y, target.x - pr.x);
          let diff = wantA - curA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextA = curA + clamp(diff, -pr.homing * pdt, pr.homing * pdt);
          pr.vx = Math.cos(nextA) * speed;
          pr.vy = Math.sin(nextA) * speed;
          if (pr.spinSpeed === 0) pr.angle = nextA;
        }
      }

      // Boomerang return!
      if (pr.fromPlayer && pr.boomerang && pr.life < pr.maxLife * 0.52) {
        const backA = Math.atan2(this.player.y - pr.y, this.player.x - pr.x);
        const speed = Math.hypot(pr.vx, pr.vy) || 1;
        pr.vx = pr.vx * 0.86 + Math.cos(backA) * speed * 0.14;
        pr.vy = pr.vy * 0.86 + Math.sin(backA) * speed * 0.14;
        if (!pr.returning) {
          pr.returning = true;
          pr.hitIds.clear();
        }
      }

      pr.x += pr.vx * pdt;
      pr.y += pr.vy * pdt;
      if (pr.spinSpeed !== 0) pr.angle += pr.spinSpeed * pdt;

      // Wall bounce / destroy
      let hitWall = false;
      if (pr.x < 16 || pr.x > ROOM_W - 16) {
        hitWall = true;
        if (pr.bounce > 0) {
          pr.vx *= -1;
          pr.x = clamp(pr.x, 17, ROOM_W - 17);
          pr.bounce--;
          this.audio.play('bounce', { volume: 0.2, pitch: 1.25, minIntervalMs: 80 });
        }
      }
      if (pr.y < 16 || pr.y > ROOM_H - 16) {
        hitWall = true;
        if (pr.bounce > 0) {
          pr.vy *= -1;
          pr.y = clamp(pr.y, 17, ROOM_H - 17);
          pr.bounce--;
          this.audio.play('bounce', { volume: 0.2, pitch: 1.25, minIntervalMs: 80 });
        }
      }
      if (hitWall && pr.bounce <= 0) {
        if (pr.explosiveRadius > 0 && pr.fromPlayer) {
          this.detonateExplosion(pr.x, pr.y, pr.explosiveRadius, pr.damage * 0.65, true);
        } else {
          this.spawnBurst(pr.x, pr.y, pr.fromPlayer ? '#9eeeff' : '#ff7a7a', 3, 35);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Obstacle hit (pots/crates break, pillars block unless spectral!)
      let consumed = false;
      for (const obs of this.currentRoom.obstacles) {
        if (!obs.solid || obs.broken) continue;
        const ox = obs.tx * TILE_SIZE + 8;
        const oy = obs.ty * TILE_SIZE + 8;
        if (dist(pr.x, pr.y, ox, oy) < 8 + pr.radius * 0.5) {
          if (obs.destructible) {
            this.breakObstacle(obs);
            if (!pr.spectral && pr.pierce <= 0) { consumed = true; break; }
          } else if (!pr.spectral) {
            if (pr.bounce > 0) {
              if (Math.abs(pr.x - ox) > Math.abs(pr.y - oy)) pr.vx *= -1;
              else pr.vy *= -1;
              pr.bounce--;
            } else {
              consumed = true;
              this.spawnBurst(pr.x, pr.y, '#d6c8b2', 3, 32);
              break;
            }
          }
        }
      }
      if (consumed) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.fromPlayer) {
        // Enemy hit
        for (const e of [...this.enemies]) {
          if (e.spawnDelay > 0 || pr.hitIds.has(e.id)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) < e.radius + pr.radius) {
            pr.hitIds.add(e.id);
            if (pr.burn > 0) e.burnTimer = Math.max(e.burnTimer, 2.6);
            if (pr.freeze > 0) e.freezeTimer = Math.max(e.freezeTimer, 2.2);
            if (pr.poison > 0) e.poisonTimer = Math.max(e.poisonTimer, 3.4);
            this.damageEnemy(e, pr.damage, pr.crit, pr.vx * 0.25, pr.vy * 0.25);
            if (pr.chainLightning > 0) this.triggerChainLightning(e.x, e.y, e.id, pr.damage * 0.65, pr.chainLightning);
            if (pr.explosiveRadius > 0) this.detonateExplosion(pr.x, pr.y, pr.explosiveRadius, pr.damage * 0.65, true);
            if (pr.pierce > 0) {
              pr.pierce--;
            } else {
              this.projectiles.splice(i, 1);
              break;
            }
          }
        }
        // Boss hit
        if (this.projectiles[i] === pr && this.boss && this.boss.spawnDelay <= 0 && !pr.hitIds.has(-999)) {
          if (dist(pr.x, pr.y, this.boss.x, this.boss.y) < this.boss.def.radius * 0.8 + pr.radius) {
            pr.hitIds.add(-999);
            if (pr.burn > 0) this.boss.burnTimer = Math.max(this.boss.burnTimer, 2.4);
            if (pr.freeze > 0) this.boss.freezeTimer = Math.max(this.boss.freezeTimer, 1.5);
            if (pr.poison > 0) this.boss.poisonTimer = Math.max(this.boss.poisonTimer, 3.0);
            this.damageBoss(this.boss, pr.damage * this.stats.bossDmgMult, pr.crit);
            if (pr.explosiveRadius > 0) this.detonateExplosion(pr.x, pr.y, pr.explosiveRadius, pr.damage * 0.5, true);
            if (pr.pierce > 0) pr.pierce--;
            else this.projectiles.splice(i, 1);
          }
        }
      } else {
        // Enemy bullet hits Player (practice orb doesn't hurt HP!)
        if (dist(pr.x, pr.y, this.player.x, this.player.y) < pr.radius + 4.4) {
          if (pr.isPracticeOrb) {
            this.spawnFloatingText(this.player.x, this.player.y - 14, '趁靠近按 F 弹反!', '#ffe272', 7.5);
            this.spawnBurst(pr.x, pr.y, '#ffe272', 6, 45);
          } else {
            this.damagePlayer(Math.max(1, Math.round(pr.damage)));
          }
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private triggerChainLightning(sx: number, sy: number, excludeId: number, dmg: number, bounces: number): void {
    const visited = new Set<number>([excludeId]);
    let cx = sx;
    let cy = sy;
    for (let k = 0; k < bounces; k++) {
      let best: EnemyEntity | null = null;
      let bestD = 76;
      for (const e of this.enemies) {
        if (e.spawnDelay > 0 || visited.has(e.id) || e.hp <= 0) continue;
        const d = dist(cx, cy, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (!best) break;
      visited.add(best.id);
      this.addLightning(cx, cy, best.x, best.y, '#72e8ff');
      this.damageEnemy(best, dmg, false, 0, 0, true);
      cx = best.x;
      cy = best.y;
    }
    this.audio.play('magic3', { volume: 0.25, pitch: 1.45, minIntervalMs: 110 });
  }

  private damageEnemy(e: EnemyEntity, dmg: number, crit: boolean, kx: number, ky: number, quiet = false): void {
    if (e.hp <= 0) return;
    e.hp -= dmg;
    e.hitFlash = 0.09;
    e.squash = 0.7;
    e.x += kx * 0.04;
    e.y += ky * 0.04;

    if (!quiet) {
      this.audio.playOneOf(['hit1', 'hit2', 'hit3'], { volume: crit ? 0.5 : 0.34, pitch: crit ? 1.25 : 1.0, minIntervalMs: 45 });
      this.spawnFloatingText(
        e.x + (Math.random() - 0.5) * 6,
        e.y - 12,
        Math.round(dmg) + (crit ? '!' : ''),
        crit ? '#ffe272' : '#fff7e8',
        crit ? 8.5 : 6.8
      );
      this.spawnBurst(e.x, e.y, crit ? '#ffe272' : e.def.color, crit ? 6 : 3, 52);
    }

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) this.enemies.splice(idx, 1);
      this.onEnemyKilled(e);
    }
  }

  private onEnemyKilled(e: EnemyEntity): void {
    this.kills++;
    this.player.roomKills++;
    this.player.comboCount++;
    this.player.comboTimer = 4.2;
    this.score += e.def.score * DIFFICULTIES[this.difficultyId].scoreMult * (1 + Math.min(2, this.player.comboCount * 0.1));
    this.player.activeCharge = Math.min(this.player.activeMaxCharge, this.player.activeCharge + 1);
    if (this.stats.bloodlust > 0) this.recomputeStats(false);

    this.hitstopTimer = Math.max(this.hitstopTimer, 0.025);
    this.shakeMag = Math.max(this.shakeMag, e.isElite ? 3.5 : 1.8);
    this.spawnAnimFX('./assets/fx/Smoke.png', e.x, e.y, 32, 32, 6, 18, e.isElite ? 0.9 : 0.68);
    this.spawnBurst(e.x, e.y, e.def.color, 10, 75);
    this.currentRoom.decals.push({
      x: e.x, y: e.y + 3, kind: 'blood', angle: Math.random() * 6, size: 5, color: e.def.color, alpha: 0.28,
    });
    if (this.currentRoom.decals.length > 36) this.currentRoom.decals.shift();
    this.audio.play('hit_heavy', { volume: 0.42, pitchJitter: 0.14, minIntervalMs: 55 });

    // Elite death cross (4 readable shots)
    if (e.isElite) {
      for (let k = 0; k < 4; k++) {
        this.spawnEnemyProjectile(e.x, e.y, (k / 4) * Math.PI * 2 + 0.4, 88 * DIFFICULTIES[this.difficultyId].bulletSpeedMult, './assets/fx/Fireball.png', 1);
      }
    }

    // Split slime mechanic!
    if (e.def.ai === 'split' && !e.isElite && this.enemies.length < 10) {
      for (let k = 0; k < 4; k++) {
        this.spawnEnemyProjectile(e.x, e.y, (k / 4) * Math.PI * 2 + 0.4, 96, './assets/fx/EnergyBall.png', 1);
      }
      for (let k = -1; k <= 1; k += 2) {
        this.enemies.push({
          id: this.nextEnemyId++,
          def: ENEMIES.slime,
          x: e.x + k * 7,
          y: e.y,
          vx: k * 45,
          vy: 0,
          hp: 36,
          maxHp: 36,
          radius: 6,
          facing: 'down',
          stateTimer: 0.4,
          aiPhase: 0,
          shootTimer: 2,
          hitFlash: 0,
          burnTimer: 0,
          freezeTimer: 0,
          poisonTimer: 0,
          dotTick: 0,
          squash: 0.8,
          animTime: 0,
          spawnDelay: 0.12,
        });
      }
    }

    // Kill Burst relic synergy!
    if (this.stats.killBurst > 0) {
      for (let i = 0; i < this.stats.killBurst; i++) {
        const a = (i / this.stats.killBurst) * Math.PI * 2;
        this.spawnPlayerProjectile(e.x, e.y, a, 0.58, './assets/fx/ShurikenMagic.png');
      }
    }

    // Lifesteal chance
    if (this.stats.lifestealChance > 0 && Math.random() < this.stats.lifestealChance) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
      this.spawnFloatingText(this.player.x, this.player.y - 16, '+❤', '#7effa8', 8);
    }

    // Fair Isaac-style sustain drops (subtle comeback mercy when player is low HP!)
    const lowHp = this.player.hp <= 4;
    const coinDrop = Math.random() < (e.isElite ? 0.95 : 0.55);
    if (coinDrop) {
      this.spawnPickup(e.x, e.y, 'coin', Math.round((e.isElite ? 4 : 1 + Math.floor(Math.random() * 2)) * this.stats.coinMult));
    }
    if (Math.random() < (e.isElite ? 0.40 : lowHp ? 0.18 : 0.09)) {
      this.spawnPickup(e.x + 5, e.y, 'half_heart', 1);
    }
    if (Math.random() < 0.06) {
      this.spawnPickup(e.x - 5, e.y, 'bomb', 1);
    }

    // Trigger Wave 2 reinforcements in ambush combat rooms!
    if (
      this.currentRoom.type === 'combat' &&
      this.currentRoom.wave2Spawns &&
      !this.currentRoom.wave2Triggered &&
      this.enemies.length <= 1
    ) {
      this.currentRoom.wave2Triggered = true;
      this.spawnEnemyWave(this.currentRoom.wave2Spawns, 0.55);
      this.audio.play('alert', { volume: 0.52 });
      this.spawnFloatingText(this.player.x, this.player.y - 22, '增援来袭!', '#ff9666', 9);
      return;
    }

    this.checkRoomCleared();
  }

  private damageBoss(b: BossEntity, dmg: number, crit: boolean, quiet = false): void {
    if (b.hp <= 0) return;
    // Soft boss burst armor prevents instant one-shot cheese while still rewarding big builds
    const cap = b.maxHp * 0.038;
    const effective = dmg > cap ? cap + (dmg - cap) * 0.35 : dmg;
    b.hp -= effective;
    b.hitFlash = 0.08;
    if (!quiet) {
      this.audio.playOneOf(['hit1', 'hit2'], { volume: 0.38, pitch: crit ? 1.2 : 0.95, minIntervalMs: 55 });
      this.spawnFloatingText(
        b.x + (Math.random() - 0.5) * 18,
        b.y - b.def.radius * 0.7,
        Math.round(effective) + (crit ? '!' : ''),
        crit ? '#ffe272' : '#fff7e8',
        crit ? 9 : 7
      );
      this.spawnBurst(b.x, b.y, b.def.accent, crit ? 5 : 2, 60);
    }

    if (b.hp <= 0) {
      this.bossKilled(b);
    }
  }

  private bossKilled(b: BossEntity): void {
    this.bossesKilled++;
    this.kills++;
    this.score += 500 * this.floorNum;
    this.boss = null;
    this.projectiles = this.projectiles.filter((p) => p.fromPlayer);
    this.hitstopTimer = 0.14;
    this.shakeMag = 10;
    this.flashColor = '#fff0c4';
    this.flashAlpha = 0.5;
    this.spawnAnimFX('./assets/fx/Explosion.png', b.x, b.y, 40, 40, 9, 14, 2.5, 0, true);
    this.spawnBurst(b.x, b.y, b.def.accent, 34, 130);
    this.audio.play('explosion', { volume: 0.8, pitch: 0.78 });
    this.audio.play('jingle_success', { volume: 0.65 });

    // Rich Boss Reward: Coins + Heart + Free Boss Relic Pedestal + Descent Portal!
    for (let i = 0; i < 6; i++) {
      this.spawnPickup(b.x, b.y, 'coin', 3);
    }
    this.spawnPickup(b.x - 16, b.y + 12, 'heart', 2);
    this.spawnPickup(b.x + 16, b.y + 12, 'shield', 1);

    const owned = new Set(this.player.relics);
    const pool = Object.keys(RELIC_MAP).filter((id) => !owned.has(id) && RELIC_MAP[id].rarity !== 'common');
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? 'fate_dice';
    this.currentRoom.pedestals.push({
      id: `boss_relic_${this.floorNum}`,
      x: ROOM_W * 0.5,
      y: ROOM_H * 0.64,
      relicId: chosen,
      taken: false,
      price: 0,
      hpCost: 0,
    });
    this.currentRoom.portalOpen = true;
    this.checkRoomCleared();
  }

  private damagePlayer(amount: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || p.dashTimer > 0 || this.mode !== 'playing') return;
    p.invulnTimer = 0.95;
    p.hitFlash = 0.22;
    this.shakeMag = Math.max(this.shakeMag, 6.2);
    this.flashColor = '#ff3644';
    this.flashAlpha = 0.3;
    this.hitstopTimer = 0.05;
    p.comboCount = 0;
    this.audio.play('voice_hurt', { volume: 0.68, pitchJitter: 0.06 });

    if (p.shields > 0) {
      p.shields--;
      this.spawnFloatingText(p.x, p.y - 16, '护盾抵挡', '#6ee8ff', 8);
      this.spawnAnimFX('./assets/fx/ShieldBlue.png', p.x, p.y - 2, 24, 26, 6, 16, 1.3, 0, true);
    } else {
      p.hp = Math.max(0, p.hp - amount);
      this.spawnFloatingText(p.x, p.y - 16, `-${amount / 2}❤`, '#ff6b7a', 8);
    }
    this.pushHud();

    if (p.hp <= 0) {
      this.audio.stopMusic();
      this.audio.play('jingle_gameover', { volume: 0.65 });
      this.setMode('gameover', this.getSummary(false));
    }
  }

  private checkRoomCleared(): void {
    if (!this.currentRoom.cleared && this.enemies.length === 0 && !this.boss) {
      this.currentRoom.cleared = true;
      this.roomClearPulse = 1.0;
      this.audio.play('bonus', { volume: 0.6 });
      if (this.currentRoom.type === 'combat') {
        const hurt = this.player.hp < this.player.maxHp;
        const roll = Math.random();
        if (roll < (hurt ? 0.36 : 0.18)) this.spawnPickup(ROOM_W * 0.5, ROOM_H * 0.5, 'heart', 2);
        else if (roll < 0.48) this.spawnPickup(ROOM_W * 0.5, ROOM_H * 0.5, 'bomb', 1);
        else this.spawnPickup(ROOM_W * 0.5, ROOM_H * 0.5, 'coin', 2);
      }
      this.pushHud();
    }
  }

  private breakObstacle(obs: RoomData['obstacles'][number]): void {
    obs.broken = true;
    const x = obs.tx * TILE_SIZE + 8;
    const y = obs.ty * TILE_SIZE + 8;
    this.audio.play('impact3', { volume: 0.48, pitch: 1.05, pitchJitter: 0.14 });
    this.spawnBurst(x, y, obs.kind === 'crate' ? '#c88e55' : '#cf7852', 7, 55);
    this.currentRoom.decals.push({
      x, y, kind: obs.kind === 'crate' ? 'wood' : 'pot', angle: Math.random() * 6, size: 6,
      color: obs.kind === 'crate' ? '#8c5d32' : '#9c5238', alpha: 0.5,
    });
    if (Math.random() < 0.30) this.spawnPickup(x, y, 'coin', 1);
    else if (Math.random() < 0.08) this.spawnPickup(x, y, 'half_heart', 1);
    if (this.mentorStage === 0) this.advanceMentorStage(1);
  }

  private spawnPickup(x: number, y: number, kind: Pickup['kind'], value: number): void {
    const a = Math.random() * Math.PI * 2;
    const sp = 28 + Math.random() * 34;
    this.currentRoom.pickups.push({
      id: `pk_${Math.random()}`,
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      kind,
      value,
      life: 9999,
      bobPhase: Math.random() * 6,
    });
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    for (let i = this.currentRoom.pickups.length - 1; i >= 0; i--) {
      const pk = this.currentRoom.pickups[i];
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
      pk.vx *= Math.pow(0.04, dt);
      pk.vy *= Math.pow(0.04, dt);
      pk.x = clamp(pk.x, 22, ROOM_W - 22);
      pk.y = clamp(pk.y, 22, ROOM_H - 22);

      const d = dist(pk.x, pk.y, p.x, p.y);
      if (pk.kind === 'coin' && d < this.stats.magnetRange) {
        const a = Math.atan2(p.y - pk.y, p.x - pk.x);
        pk.x += Math.cos(a) * 145 * dt;
        pk.y += Math.sin(a) * 145 * dt;
      }

      if (d < 12) {
        if (pk.kind === 'coin') {
          p.coins += pk.value;
          this.score += pk.value * 5;
          this.audio.play('coin', { volume: 0.45, pitchJitter: 0.08, minIntervalMs: 40 });
          this.spawnFloatingText(pk.x, pk.y - 8, `+${pk.value}G`, '#ffd96e', 6.5);
        } else if (pk.kind === 'heart' || pk.kind === 'half_heart') {
          if (p.hp >= p.maxHp) continue;
          p.hp = Math.min(p.maxHp, p.hp + pk.value);
          this.audio.play('heal', { volume: 0.55 });
          this.spawnFloatingText(pk.x, pk.y - 8, '+生命', '#7effb2', 7);
        } else if (pk.kind === 'shield') {
          p.shields = Math.min(6, p.shields + 1);
          this.audio.play('powerup', { volume: 0.58 });
          this.spawnFloatingText(pk.x, pk.y - 8, '+护盾', '#7eeeff', 7);
        } else if (pk.kind === 'bomb') {
          p.bombs += pk.value;
          this.audio.play('gold', { volume: 0.45 });
          this.spawnFloatingText(pk.x, pk.y - 8, '+爆弹', '#ffc180', 7);
        }
        this.currentRoom.pickups.splice(i, 1);
        this.pushHud();
      }
    }
  }

  private getNearestPedestal(): Pedestal | null {
    let best: Pedestal | null = null;
    let bestD = 30;
    for (const ped of this.currentRoom.pedestals) {
      if (ped.taken) continue;
      const d = dist(this.player.x, this.player.y, ped.x, ped.y);
      if (d < bestD) { bestD = d; best = ped; }
    }
    return best;
  }

  private updatePedestals(): void {
    if (this.pedestalGraceTimer > 0) return;
    const p = this.player;
    for (const ped of this.currentRoom.pedestals) {
      if (ped.taken) continue;
      if (dist(p.x, p.y, ped.x, ped.y) < 13) {
        if (ped.price > 0 && p.coins < ped.price) continue;
        if (ped.hpCost > 0 && p.maxHp <= ped.hpCost) continue;

        if (ped.price > 0) p.coins -= ped.price;
        if (ped.hpCost > 0) {
          p.maxHp -= ped.hpCost;
          p.hp = Math.min(p.hp, p.maxHp);
          this.shakeMag = 5;
          this.flashColor = '#ff3644';
          this.flashAlpha = 0.25;
        }

        ped.taken = true;
        // If Treasure choice group, vanish the other unchosen pedestals!
        if (ped.isChoiceGroup) {
          for (const other of this.currentRoom.pedestals) {
            if (other.isChoiceGroup === ped.isChoiceGroup && other !== ped) {
              other.taken = true;
              this.spawnAnimFX('./assets/fx/Smoke.png', other.x, other.y - 6, 32, 32, 6, 18, 0.7);
            }
          }
        }

        const relic = RELIC_MAP[ped.relicId];
        if (relic) {
          p.relics.push(relic.id);
          this.score += 120;
          this.audio.play(relic.rarity === 'cursed' ? 'strange' : 'powerup2', { volume: 0.65 });
          this.spawnAnimFX('./assets/fx/CircleOrange.png', ped.x, ped.y - 4, 32, 32, 4, 14, 1.3, 0, true);
          this.cb.onToast(
            relic.icon,
            relic.rarity === 'cursed' ? '禁忌血契获得' : relic.rarity === 'rare' ? '稀有秘宝获得' : '遗物获得',
            relic.name,
            relic.desc,
            false
          );
          this.recomputeStats(true);
          this.pushHud();
        }
      }
    }
  }

  private updateDoorTransitions(): void {
    if (!this.currentRoom.cleared) return;
    const p = this.player;
    const cx = ROOM_W * 0.5;
    const cy = ROOM_H * 0.5;
    if (this.currentRoom.doors.up && Math.abs(p.x - cx) < 11 && p.y <= 18) {
      this.enterRoom(roomKey(this.currentRoom.gx, this.currentRoom.gy - 1), 'up');
    } else if (this.currentRoom.doors.down && Math.abs(p.x - cx) < 11 && p.y >= ROOM_H - 18) {
      this.enterRoom(roomKey(this.currentRoom.gx, this.currentRoom.gy + 1), 'down');
    } else if (this.currentRoom.doors.left && Math.abs(p.y - cy) < 11 && p.x <= 18) {
      this.enterRoom(roomKey(this.currentRoom.gx - 1, this.currentRoom.gy), 'left');
    } else if (this.currentRoom.doors.right && Math.abs(p.y - cy) < 11 && p.x >= ROOM_W - 18) {
      this.enterRoom(roomKey(this.currentRoom.gx + 1, this.currentRoom.gy), 'right');
    }
  }

  private resolveEntityWorldCollisions(ent: { x: number; y: number }, r: number, flying: boolean): void {
    const cx = ROOM_W * 0.5;
    const cy = ROOM_H * 0.5;
    // Allow stepping slightly into open doors when room cleared
    const openUp = this.currentRoom.cleared && this.currentRoom.doors.up && Math.abs(ent.x - cx) < 9;
    const openDown = this.currentRoom.cleared && this.currentRoom.doors.down && Math.abs(ent.x - cx) < 9;
    const openLeft = this.currentRoom.cleared && this.currentRoom.doors.left && Math.abs(ent.y - cy) < 9;
    const openRight = this.currentRoom.cleared && this.currentRoom.doors.right && Math.abs(ent.y - cy) < 9;

    ent.x = clamp(ent.x, openLeft ? 10 : 16 + r, openRight ? ROOM_W - 10 : ROOM_W - 16 - r);
    ent.y = clamp(ent.y, openUp ? 10 : 16 + r, openDown ? ROOM_H - 10 : ROOM_H - 16 - r);

    if (flying) return;
    for (const obs of this.currentRoom.obstacles) {
      if (!obs.solid || obs.broken) continue;
      const ox = obs.tx * TILE_SIZE + 8;
      const oy = obs.ty * TILE_SIZE + 8;
      const dx = ent.x - ox;
      const dy = ent.y - oy;
      const minD = r + 7;
      if (Math.abs(dx) < minD && Math.abs(dy) < minD) {
        if (Math.abs(dx) > Math.abs(dy)) ent.x = ox + Math.sign(dx || 1) * minD;
        else ent.y = oy + Math.sign(dy || 1) * minD;
      }
    }
  }

  private findNearestTarget(x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestD = 220;
    for (const e of this.enemies) {
      if (e.spawnDelay > 0 || e.hp <= 0) continue;
      const d = dist(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (this.boss && this.boss.spawnDelay <= 0) {
      const d = dist(x, y, this.boss.x, this.boss.y);
      if (d < bestD) best = this.boss;
    }
    return best;
  }

  private addLightning(x1: number, y1: number, x2: number, y2: number, color: string): void {
    const pts = [{ x: x1, y: y1 }];
    const steps = 5;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      pts.push({
        x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 14,
        y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 14,
      });
    }
    pts.push({ x: x2, y: y2 });
    this.lightning.push({ points: pts, life: 0.16, maxLife: 0.16, color });
  }

  private spawnAnimFX(sheet: string, x: number, y: number, frameW: number, frameH: number, frames: number, fps: number, scale = 1, angle = 0, additive = false): void {
    this.fx.push({ sheet, x, y, frameW, frameH, frames, fps, time: 0, scale, angle, alpha: 1, additive });
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        size: 1.5 + Math.random() * 2,
        color,
        life: 0.25 + Math.random() * 0.3,
        maxLife: 0.55,
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, size = 7): void {
    this.floatingTexts.push({ x, y, vy: -24, text, color, size, life: 0.65, maxLife: 0.65 });
  }

  private updateFX(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.time += dt;
      if (f.time >= f.frames / f.fps) this.fx.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.15, dt);
      p.vy *= Math.pow(0.15, dt);
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.lightning.length - 1; i >= 0; i--) {
      this.lightning[i].life -= dt;
      if (this.lightning[i].life <= 0) this.lightning.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.92;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private getWorldPrompt(): { x: number; y: number; key: string; label: string; accent?: string } | null {
    if (this.mode !== 'playing') return null;
    if (this.floorNum === 1 && this.currentRoom.type === 'start') {
      if (this.mentorStage === 0) {
        // Point right above the nearest intact pot/crate!
        const intact = this.currentRoom.obstacles.find((o) => o.destructible && !o.broken);
        if (intact) {
          return { x: intact.tx * TILE_SIZE + 8, y: intact.ty * TILE_SIZE + 4, key: '左键 / 方向键', label: '瞄准打碎罐箱', accent: '#f6c25b' };
        }
        return { x: this.player.x, y: this.player.y - 4, key: 'WASD', label: '移动热身', accent: '#f6c25b' };
      }
      if (this.mentorStage === 1) {
        return { x: this.player.x, y: this.player.y - 4, key: 'SPACE / 右键', label: '影步闪避', accent: '#5ce1e6' };
      }
      if (this.mentorStage === 2) {
        const orb = this.projectiles.find((p) => p.isPracticeOrb && !p.fromPlayer);
        if (orb) {
          return { x: orb.x, y: orb.y - 2, key: 'F', label: '居合弹反!', accent: '#ffe272' };
        }
        return { x: this.player.x, y: this.player.y - 4, key: 'F', label: '准备居合弹反', accent: '#ffe272' };
      }
    }
    return null;
  }

  private render(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.renderer.render(ctx, this.canvasW, this.canvasH, {
      biome: this.biome,
      floorNum: this.floorNum,
      room: this.currentRoom,
      player: this.player,
      enemies: this.enemies,
      boss: this.boss,
      projectiles: this.projectiles,
      bombs: this.bombs,
      clones: this.clones,
      fx: this.fx,
      particles: this.particles,
      ambientParticles: this.ambientParticles,
      lightning: this.lightning,
      floatingTexts: this.floatingTexts,
      orbitals: this.orbitals,
      time: this.globalTime,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      flashAlpha: this.flashAlpha,
      flashColor: this.flashColor,
      timeFreezeTimer: this.timeFreezeTimer,
      transitionAlpha: this.transitionAlpha,
      roomClearPulse: this.roomClearPulse,
      isTitle: this.mode === 'title',
      mouseWorldX: this.mouseWorldX,
      mouseWorldY: this.mouseWorldY,
      spikeActive: this.spikeActive,
      bossSpawnWarning: this.bossSpawnWarning,
      showMasterNpc: this.floorNum === 1 && this.currentRoom.type === 'start',
      worldPrompt: this.getWorldPrompt(),
    });
    if (this.mode === 'playing' || this.mode === 'paused') {
      this.renderer.renderMinimap(this.minimapCanvas, this.rooms, this.currentKey);
    }
  }

  private pushHud(): void {
    const p = this.player;
    const activeDef = ACTIVE_RELICS[p.activeId];
    const nearPed = this.mode === 'playing' ? this.getNearestPedestal() : null;
    let tooltip: HudSnapshot['tooltip'] = null;
    if (nearPed) {
      const rel = RELIC_MAP[nearPed.relicId];
      if (rel) {
        tooltip = {
          rarity: rel.rarity === 'cursed' ? '禁忌 S 级' : rel.rarity === 'rare' ? '稀有秘宝' : '普通遗物',
          rarityColor: rel.rarity === 'cursed' ? '#ff6b7a' : rel.rarity === 'rare' ? '#5ce1e6' : '#f6c25b',
          name: rel.name,
          desc: rel.desc,
          cost:
            nearPed.price > 0
              ? `需要 ${nearPed.price} 金币${p.coins < nearPed.price ? '（金币不足）' : ' · 走近购买'}`
              : nearPed.hpCost > 0
              ? `献祭 ${nearPed.hpCost / 2} 颗生命上限${p.maxHp <= nearPed.hpCost ? '（生命不足）' : ' · 走近缔契'}`
              : nearPed.isChoiceGroup
              ? '三选一 · 走近拾取'
              : '走近拾取',
        };
      }
    }

    const threatStars = this.currentRoom.depth <= 1 ? '★☆☆' : this.currentRoom.depth === 2 ? '★★☆' : '★★★';
    const roomTags: Record<string, string> = {
      start: '起点',
      combat: this.currentRoom.cleared ? '已净化' : `激战 ${threatStars}`,
      treasure: '秘宝殿',
      shop: '行商阁',
      altar: '血月坛',
      secret: '隐秘库',
      boss: '首领殿',
    };

    this.cb.onHudUpdate({
      hp: p.hp,
      maxHp: p.maxHp,
      shields: p.shields,
      coins: p.coins,
      bombs: p.bombs,
      combo: 1 + Math.min(2, p.comboCount * 0.1),
      floorText: `第 ${this.floorNum} 层 · ${this.biome.floorName} · ${DIFFICULTIES[this.difficultyId].name}`,
      roomTag: roomTags[this.currentRoom.type] ?? '',
      activeIcon: activeDef.icon,
      activeName: activeDef.name,
      activeCharge: p.activeCharge,
      activeMaxCharge: p.activeMaxCharge,
      dashCharges: p.dashCharges,
      maxDashCharges: p.maxDashCharges,
      parryReady: p.parryCooldown <= 0,
      boss: this.boss
        ? {
            name: this.boss.def.name,
            face: this.boss.def.face,
            hp: Math.max(0, this.boss.hp),
            maxHp: this.boss.maxHp,
            phase: this.boss.phase,
          }
        : null,
      relics: [...p.relics],
      synergies: [...p.activeSynergies],
      muted: this.audio.isMuted(),
      tooltip,
      dialogue: this.dialogueState,
    });
  }
}
