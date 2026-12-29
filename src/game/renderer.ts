import { AssetStore } from './assets';
import { BOSSES, RELIC_MAP, ROOM_COLS, ROOM_H, ROOM_ROWS, ROOM_W, TILE_SIZE } from './data';
import {
  AnimFX,
  BiomeDef,
  BombEntity,
  BossEntity,
  Direction,
  EnemyEntity,
  FloatingText,
  LightningArc,
  Particle,
  Pedestal,
  Pickup,
  PlayerState,
  Projectile,
  RoomData,
  ShadowClone,
} from './types';

function dirToCol(dir: Direction): number {
  switch (dir) {
    case 'down': return 0;
    case 'up': return 1;
    case 'left': return 2;
    case 'right': return 3;
  }
}

function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface RenderContextState {
  biome: BiomeDef;
  floorNum: number;
  room: RoomData;
  player: PlayerState;
  enemies: EnemyEntity[];
  boss: BossEntity | null;
  projectiles: Projectile[];
  bombs: BombEntity[];
  clones: ShadowClone[];
  fx: AnimFX[];
  particles: Particle[];
  ambientParticles: { x: number; y: number; vx: number; vy: number; phase: number; size: number }[];
  lightning: LightningArc[];
  floatingTexts: FloatingText[];
  orbitals: { x: number; y: number; angle: number }[];
  time: number;
  shakeX: number;
  shakeY: number;
  flashAlpha: number;
  flashColor: string;
  timeFreezeTimer: number;
  transitionAlpha: number;
  roomClearPulse: number;
  isTitle: boolean;
  mouseWorldX: number;
  mouseWorldY: number;
  spikeActive: boolean;
  bossSpawnWarning: number;
  showMasterNpc: boolean;
  worldPrompt: { x: number; y: number; key: string; label: string; accent?: string } | null;
}

export class GameRenderer {
  private roomCache = new Map<string, HTMLCanvasElement>();
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;

  constructor(private assets: AssetStore) {
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = ROOM_W;
    this.lightCanvas.height = ROOM_H;
    this.lightCtx = this.lightCanvas.getContext('2d')!;
  }

  public clearCache(): void {
    this.roomCache.clear();
  }

  public invalidateRoom(roomKey: string): void {
    this.roomCache.delete(roomKey);
  }

  public getRoomViewport(canvasW: number, canvasH: number): { scale: number; ox: number; oy: number } {
    // Frame the room nicely with breathing space for HUD while maximizing pixel clarity
    const padX = Math.max(24, canvasW * 0.04);
    const padTop = Math.max(58, canvasH * 0.085);
    const padBottom = Math.max(46, canvasH * 0.075);
    const availW = Math.max(240, canvasW - padX * 2);
    const availH = Math.max(144, canvasH - padTop - padBottom);
    const scale = Math.max(1, Math.min(availW / ROOM_W, availH / ROOM_H));
    const ox = Math.floor((canvasW - ROOM_W * scale) * 0.5);
    const oy = Math.floor(padTop + (availH - ROOM_H * scale) * 0.5);
    return { scale, ox, oy };
  }

  private buildRoomBase(room: RoomData, biome: BiomeDef, floorNum: number): HTMLCanvasElement {
    const cacheId = `${floorNum}_${room.key}`;
    const cached = this.roomCache.get(cacheId);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = ROOM_W;
    c.height = ROOM_H;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const floorImg = this.assets.get('./assets/tiles/TilesetInteriorFloor.png');
    const wallImg = this.assets.get('./assets/tiles/TilesetWallSimple.png');
    const rng = seeded(room.floorSeed);

    const [fx0, fy0] = biome.floorOrigin;
    const [wx0, wy0] = biome.wallOrigin;

    // 1. Dark base fill
    ctx.fillStyle = biome.ambientColor;
    ctx.fillRect(0, 0, ROOM_W, ROOM_H);

    // 2. Floor tiles using exact Ninja Adventure Interior Floor 3x3 blocks
    const isCobble = biome.id === 'frost_abyss';
    for (let ty = 1; ty < ROOM_ROWS - 1; ty++) {
      for (let tx = 1; tx < ROOM_COLS - 1; tx++) {
        if (floorImg) {
          let sx = fx0 + 1;
          let sy = fy0 + 1;
          if (tx === 1 && ty === 1) { sx = fx0; sy = fy0; }
          else if (tx === ROOM_COLS - 2 && ty === 1) { sx = fx0 + 2; sy = fy0; }
          else if (tx === 1 && ty === ROOM_ROWS - 2) { sx = fx0; sy = fy0 + 2; }
          else if (tx === ROOM_COLS - 2 && ty === ROOM_ROWS - 2) { sx = fx0 + 2; sy = fy0 + 2; }
          else if (ty === 1) { sx = fx0 + 1; sy = fy0; }
          else if (ty === ROOM_ROWS - 2) { sx = fx0 + 1; sy = fy0 + 2; }
          else if (tx === 1) { sx = fx0; sy = fy0 + 1; }
          else if (tx === ROOM_COLS - 2) { sx = fx0 + 2; sy = fy0 + 1; }
          else if (!isCobble && rng() < 0.09) {
            // Subtle cracked stone slab tile (exact coordinate below the 3x3 block!)
            sx = fx0;
            sy = fy0 + 4;
          }
          ctx.drawImage(floorImg, sx * 16, sy * 16, 16, 16, tx * 16, ty * 16, 16, 16);

          // Subtle checkerboard variation for instant spatial depth
          if ((tx + ty) % 2 === 0) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
            ctx.fillRect(tx * 16, ty * 16, 16, 16);
          }
        }
      }
    }

    // Center ornate stone floor medallion from TilesetInteriorFloor (real asset!)
    if (floorImg && (room.type === 'start' || room.type === 'boss' || room.type === 'treasure' || room.type === 'altar')) {
      const mx = 15 * 16;
      const my = fy0 * 16;
      ctx.globalAlpha = room.type === 'boss' ? 0.85 : 0.72;
      ctx.drawImage(floorImg, mx, my, 64, 64, ROOM_W * 0.5 - 32, ROOM_H * 0.5 - 32, 64, 64);
      ctx.globalAlpha = 1;
    }

    // 3. Floor-specific subtle tint harmony for Frost Abyss so everything is 100% cohesive
    if (biome.id === 'frost_abyss') {
      ctx.fillStyle = 'rgba(46, 86, 140, 0.20)';
      ctx.fillRect(16, 16, ROOM_W - 32, ROOM_H - 32);
    } else if (biome.id === 'crimson_keep') {
      ctx.fillStyle = 'rgba(120, 32, 36, 0.16)';
      ctx.fillRect(16, 16, ROOM_W - 32, ROOM_H - 32);
    } else {
      ctx.fillStyle = 'rgba(20, 36, 30, 0.10)';
      ctx.fillRect(16, 16, ROOM_W - 32, ROOM_H - 32);
    }

    // 4. Special room subtle floor highlights (keeps 100% unified Ninja Adventure pixel art!)
    const cx = ROOM_W * 0.5;
    const cy = ROOM_H * 0.5;
    if (room.type === 'start') {
      ctx.fillStyle = 'rgba(246, 198, 92, 0.08)';
      ctx.fillRect(cx - 32, cy - 32, 64, 64);
    } else if (room.type === 'treasure') {
      ctx.fillStyle = 'rgba(246, 194, 91, 0.11)';
      ctx.fillRect(46, 46, ROOM_W - 92, ROOM_H - 86);
      ctx.strokeStyle = 'rgba(255, 212, 118, 0.42)';
      ctx.lineWidth = 1;
      ctx.strokeRect(48, 48, ROOM_W - 96, ROOM_H - 90);
    } else if (room.type === 'altar') {
      ctx.fillStyle = 'rgba(185, 28, 44, 0.22)';
      ctx.fillRect(cx - 42, cy - 34, 84, 72);
      ctx.strokeStyle = 'rgba(235, 75, 85, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 42, cy - 34, 84, 72);
    } else if (room.type === 'shop') {
      ctx.fillStyle = 'rgba(54, 128, 138, 0.18)';
      ctx.fillRect(46, 62, ROOM_W - 92, 46);
      ctx.strokeStyle = 'rgba(148, 228, 232, 0.42)';
      ctx.lineWidth = 1;
      ctx.strokeRect(48, 64, ROOM_W - 96, 42);
    } else if (room.type === 'boss') {
      ctx.fillStyle = 'rgba(160, 28, 38, 0.14)';
      ctx.fillRect(cx - 34, cy - 34, 68, 68);
    }

    // 5. Wall-to-floor ambient contact shadow (adds huge pixel-art depth!)
    const topGrad = ctx.createLinearGradient(0, 16, 0, 28);
    topGrad.addColorStop(0, 'rgba(0,0,0,0.45)');
    topGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(16, 16, ROOM_W - 32, 12);

    const leftGrad = ctx.createLinearGradient(16, 0, 26, 0);
    leftGrad.addColorStop(0, 'rgba(0,0,0,0.28)');
    leftGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(16, 16, 10, ROOM_H - 32);

    // 6. Perimeter Walls from TilesetWallSimple.png
    const doorCX = Math.floor(ROOM_COLS / 2); // 7
    const doorCY = Math.floor(ROOM_ROWS / 2); // 4
    for (let tx = 0; tx < ROOM_COLS; tx++) {
      for (let ty = 0; ty < ROOM_ROWS; ty++) {
        const isEdge = tx === 0 || tx === ROOM_COLS - 1 || ty === 0 || ty === ROOM_ROWS - 1;
        if (!isEdge) continue;

        // Leave crisp recessed openings for active doors
        const isDoorUp = ty === 0 && tx === doorCX && room.doors.up;
        const isDoorDown = ty === ROOM_ROWS - 1 && tx === doorCX && room.doors.down;
        const isDoorLeft = tx === 0 && ty === doorCY && room.doors.left;
        const isDoorRight = tx === ROOM_COLS - 1 && ty === doorCY && room.doors.right;

        if (isDoorUp || isDoorDown || isDoorLeft || isDoorRight) {
          ctx.fillStyle = '#0f0c14';
          ctx.fillRect(tx * 16, ty * 16, 16, 16);
          if (floorImg) {
            ctx.globalAlpha = 0.55;
            ctx.drawImage(floorImg, (fx0 + 1) * 16, (fy0 + 1) * 16, 16, 16, tx * 16, ty * 16, 16, 16);
            ctx.globalAlpha = 1;
          }
          continue;
        }

        if (wallImg) {
          // Pick exact corner / edge cell inside the 5x5 wall quadrant
          let sx = wx0 + 1;
          let sy = wy0;
          if (tx === 0 && ty === 0) { sx = wx0; sy = wy0; }
          else if (tx === ROOM_COLS - 1 && ty === 0) { sx = wx0 + 4; sy = wy0; }
          else if (tx === 0 && ty === ROOM_ROWS - 1) { sx = wx0; sy = wy0 + 4; }
          else if (tx === ROOM_COLS - 1 && ty === ROOM_ROWS - 1) { sx = wx0 + 4; sy = wy0 + 4; }
          else if (ty === 0) { sx = wx0 + 1; sy = wy0; }
          else if (ty === ROOM_ROWS - 1) { sx = wx0 + 1; sy = wy0 + 4; }
          else if (tx === 0) { sx = wx0; sy = wy0 + 2; }
          else if (tx === ROOM_COLS - 1) { sx = wx0 + 4; sy = wy0 + 2; }

          ctx.drawImage(wallImg, sx * 16, sy * 16, 16, 16, tx * 16, ty * 16, 16, 16);
          // Match biome tint on walls
          if (biome.id === 'frost_abyss') {
            ctx.fillStyle = 'rgba(30, 62, 120, 0.34)';
            ctx.fillRect(tx * 16, ty * 16, 16, 16);
          } else if (biome.id === 'crimson_keep') {
            ctx.fillStyle = 'rgba(90, 20, 28, 0.25)';
            ctx.fillRect(tx * 16, ty * 16, 16, 16);
          }
        }
      }
    }

    this.roomCache.set(cacheId, c);
    return c;
  }

  public render(ctx: CanvasRenderingContext2D, canvasW: number, canvasH: number, st: RenderContextState): void {
    ctx.imageSmoothingEnabled = false;

    // 1. Deep void atmospheric backdrop with subtle radial warmth
    const bgGrad = ctx.createRadialGradient(
      canvasW * 0.5, canvasH * 0.5, canvasH * 0.1,
      canvasW * 0.5, canvasH * 0.5, Math.max(canvasW, canvasH) * 0.72
    );
    if (st.biome.id === 'crimson_keep') {
      bgGrad.addColorStop(0, '#2a1118');
      bgGrad.addColorStop(1, '#09050a');
    } else if (st.biome.id === 'frost_abyss') {
      bgGrad.addColorStop(0, '#0f1f36');
      bgGrad.addColorStop(1, '#050810');
    } else {
      bgGrad.addColorStop(0, '#182422');
      bgGrad.addColorStop(1, '#080b0e');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    const { scale, ox, oy } = this.getRoomViewport(canvasW, canvasH);

    ctx.save();
    ctx.translate(ox + st.shakeX * scale, oy + st.shakeY * scale);
    ctx.scale(scale, scale);

    // Outer ornate frame shadow
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(-3, -2, ROOM_W + 6, ROOM_H + 6);
    ctx.strokeStyle = st.biome.id === 'frost_abyss'
      ? 'rgba(110, 210, 255, 0.35)'
      : st.biome.id === 'crimson_keep'
      ? 'rgba(255, 118, 92, 0.35)'
      : 'rgba(246, 194, 91, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-1, -1, ROOM_W + 2, ROOM_H + 2);

    // 2. Baked Room Floor & Walls
    const base = this.buildRoomBase(st.room, st.biome, st.floorNum);
    ctx.drawImage(base, 0, 0);

    // 3. Persistent decals (scorch marks, broken pot shards, blood/ice marks)
    for (const d of st.room.decals) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = d.color;
      if (d.kind === 'scorch') {
        ctx.beginPath();
        ctx.arc(0, 0, d.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'slash') {
        ctx.fillRect(-d.size, -1, d.size * 2, 2);
      } else {
        ctx.fillRect(-d.size * 0.5, -d.size * 0.5, d.size, d.size * 0.8);
      }
      ctx.restore();
    }

    // 4. Doors (locked iron portcullis vs open golden passage)
    this.drawDoors(ctx, st.room, st.biome, st.time, st.roomClearPulse);

    // 5. Floor traps (spikes)
    const dungeonImg = this.assets.get('./assets/tiles/TilesetDungeon.png');
    for (const obs of st.room.obstacles) {
      if (obs.kind !== 'spike') continue;
      if (dungeonImg) {
        const col = st.spikeActive ? 4 : 5;
        ctx.drawImage(dungeonImg, col * 16, 16, 16, 16, obs.tx * 16, obs.ty * 16, 16, 16);
      }
    }

    // 6. Boss-cleared descent portal!
    if (st.room.portalOpen) {
      const px = ROOM_W * 0.5;
      const py = ROOM_H * 0.42;
      const circleImg = this.assets.get('./assets/fx/CircleSpark.png');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(px, py, 2, px, py, 24 + Math.sin(st.time * 5) * 3);
      glow.addColorStop(0, 'rgba(120, 238, 255, 0.92)');
      glow.addColorStop(0.5, 'rgba(155, 92, 255, 0.55)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, 28, 0, Math.PI * 2);
      ctx.fill();
      if (circleImg) {
        const f = Math.floor(st.time * 10) % 6;
        ctx.drawImage(circleImg, f * 32, 0, 32, 32, px - 18, py - 18, 36, 36);
      }
      ctx.restore();

      ctx.fillStyle = '#e8fbff';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('下层传送阵', px, py + 24);
    }

    // 7. Y-sorted entities (obstacles, pedestals, NPCs, pickups, clones, enemies, boss, player, bombs)
    const drawList: { y: number; draw: () => void }[] = [];

    // Ninja Master NPC in Floor 1 Start Room (live interactive mentor!)
    if (st.showMasterNpc) {
      const masterImg = this.assets.get('./assets/actors/chars/Master.png');
      const mx = st.room.doors.up ? ROOM_W * 0.5 - 28 : ROOM_W * 0.5;
      const my = 34;
      drawList.push({
        y: my,
        draw: () => {
          this.drawShadow(ctx, mx, my + 3, 6.5);
          if (masterImg) {
            const frame = Math.floor(st.time * 2.2) % 2;
            ctx.drawImage(masterImg, 0, frame * 16, 16, 16, mx - 8, my - 12, 16, 16);
          }
          // Subtle warm meditation halo
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(mx, my - 3, 2, mx, my - 3, 14);
          g.addColorStop(0, 'rgba(255, 214, 120, 0.25)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(mx, my - 3, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    }

    // Shopkeeper OldMan
    if (st.room.type === 'shop') {
      const oldImg = this.assets.get('./assets/actors/chars/OldMan.png');
      drawList.push({
        y: ROOM_H * 0.27,
        draw: () => {
          this.drawShadow(ctx, ROOM_W * 0.5, ROOM_H * 0.29, 7);
          if (oldImg) {
            const frame = Math.floor(st.time * 2) % 2;
            ctx.drawImage(oldImg, 0, frame * 16, 16, 16, ROOM_W * 0.5 - 8, ROOM_H * 0.27 - 11, 16, 16);
          }
        },
      });
    }

    // Obstacles
    for (const obs of st.room.obstacles) {
      if (obs.kind === 'spike' || obs.broken) continue;
      drawList.push({
        y: (obs.ty + 1) * TILE_SIZE - 2,
        draw: () => this.drawObstacle(ctx, obs, st.biome, st.time),
      });
    }

    // Pedestals
    for (const ped of st.room.pedestals) {
      drawList.push({
        y: ped.y + 4,
        draw: () => this.drawPedestal(ctx, ped, st.time),
      });
    }

    // Pickups
    for (const pk of st.room.pickups) {
      drawList.push({
        y: pk.y,
        draw: () => this.drawPickup(ctx, pk, st.time),
      });
    }

    // Bombs
    for (const b of st.bombs) {
      drawList.push({
        y: b.y,
        draw: () => this.drawBomb(ctx, b, st.time),
      });
    }

    // Shadow Clones
    for (const cl of st.clones) {
      drawList.push({
        y: cl.y,
        draw: () => {
          const img = this.assets.get(cl.sheet);
          if (!img) return;
          ctx.save();
          ctx.globalAlpha = Math.min(0.65, cl.life / 0.4) * 0.7;
          ctx.filter = 'brightness(0.4) sepia(1) hue-rotate(155deg) saturate(4)';
          ctx.drawImage(img, 0, 0, 16, 16, cl.x - 8, cl.y - 12, 16, 16);
          ctx.restore();
        },
      });
    }

    // Enemies
    for (const e of st.enemies) {
      drawList.push({
        y: e.y,
        draw: () => this.drawEnemy(ctx, e, st.time),
      });
    }

    // Boss
    if (st.boss) {
      const boss = st.boss;
      drawList.push({
        y: boss.y + 12,
        draw: () => this.drawBoss(ctx, boss, st.time),
      });
    }

    // Player
    drawList.push({
      y: st.player.y,
      draw: () => this.drawPlayer(ctx, st.player, st.orbitals, st.time),
    });

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 8. Projectiles (above entities for ultra-crisp bullet readability!)
    for (const p of st.projectiles) {
      this.drawProjectile(ctx, p);
    }

    // 9. Animated FX Sprite Sheets
    for (const fx of st.fx) {
      const img = this.assets.get(fx.sheet);
      if (!img) continue;
      const idx = Math.min(fx.frames - 1, Math.floor(fx.time * fx.fps));
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.angle);
      ctx.globalAlpha = fx.alpha;
      if (fx.additive) ctx.globalCompositeOperation = 'lighter';
      const dw = fx.frameW * fx.scale;
      const dh = fx.frameH * fx.scale;
      ctx.drawImage(img, idx * fx.frameW, 0, fx.frameW, fx.frameH, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.restore();
    }

    // 10. Jagged Chain Lightning Arcs
    for (const l of st.lightning) {
      const a = Math.max(0, l.life / l.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      l.points.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // 11. World & Ambient Particles
    for (const p of st.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = p.fade === false ? 1 : a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }
    this.drawAmbientParticles(ctx, st);

    // 12. Unified Atmospheric Lighting Veil (soft warm light pools over cool shadow)
    this.drawLighting(ctx, st);

    // 13. Floating Damage Numbers (crisp, never dimmed by lighting!)
    for (const ft of st.floatingTexts) {
      const a = Math.min(1, (ft.life / ft.maxLife) * 2.2);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${ft.size}px 'PingFang SC', sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(10, 6, 14, 0.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // 14. Time Freeze crystalline overlay
    if (st.timeFreezeTimer > 0) {
      ctx.fillStyle = `rgba(92, 225, 255, ${0.14 + Math.sin(st.time * 8) * 0.04})`;
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }

    // 15. Crosshair reticle (only while playing)
    if (!st.isTitle) {
      const mx = st.mouseWorldX;
      const my = st.mouseWorldY;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 168, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
      ctx.moveTo(mx - 7, my); ctx.lineTo(mx - 3, my);
      ctx.moveTo(mx + 3, my); ctx.lineTo(mx + 7, my);
      ctx.moveTo(mx, my - 7); ctx.lineTo(mx, my - 3);
      ctx.moveTo(mx, my + 3); ctx.lineTo(mx, my + 7);
      ctx.stroke();
      ctx.restore();
    }

    // 16. Boss spawn warning ring
    if (st.bossSpawnWarning > 0 && st.boss) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 92, 82, ${Math.min(1, st.bossSpawnWarning)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(st.boss.x, st.boss.y, 18 + (1 - st.bossSpawnWarning) * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 17. Impact / damage screen flash
    if (st.flashAlpha > 0.01) {
      ctx.fillStyle = st.flashColor;
      ctx.globalAlpha = st.flashAlpha;
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
      ctx.globalAlpha = 1;
    }

    // 18. Smooth room transition fade
    if (st.transitionAlpha > 0.01) {
      ctx.fillStyle = `rgba(9, 6, 13, ${st.transitionAlpha})`;
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }

    ctx.restore();

    // 19. Crisp High-DPI Screen-Space Floating Action Prompt (ZERO blurry pixel text!)
    if (!st.isTitle && st.worldPrompt) {
      const wp = st.worldPrompt;
      const sx = ox + (wp.x + st.shakeX) * scale;
      const sy = oy + (wp.y + st.shakeY) * scale - 24 + Math.sin(st.time * 5) * 3;
      const accent = wp.accent ?? '#f6c25b';

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      const keyW = ctx.measureText(wp.key).width + 16;
      const lblW = ctx.measureText(wp.label).width;
      const totalW = keyW + lblW + 24;
      const boxH = 30;
      const bx = sx - totalW * 0.5;
      const by = sy - boxH * 0.5;

      // Pill backdrop
      ctx.fillStyle = 'rgba(14, 10, 22, 0.90)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, totalW, boxH, 8);
      ctx.fill();
      ctx.stroke();

      // Keycap badge
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(bx + 6, by + 5, keyW - 4, boxH - 10, 5);
      ctx.fill();

      ctx.fillStyle = '#181016';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(wp.key, bx + 6 + (keyW - 4) * 0.5, sy + 0.5);

      // Action label
      ctx.fillStyle = '#fff5e0';
      ctx.textAlign = 'left';
      ctx.fillText(wp.label, bx + keyW + 10, sy + 0.5);
      ctx.restore();
    }
  }

  private drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawDoors(ctx: CanvasRenderingContext2D, room: RoomData, biome: BiomeDef, time: number, clearPulse: number): void {
    const cx = Math.floor(ROOM_COLS / 2) * TILE_SIZE;
    const cy = Math.floor(ROOM_ROWS / 2) * TILE_SIZE;
    const dungeonImg = this.assets.get('./assets/tiles/TilesetDungeon.png');
    const wallImg = this.assets.get('./assets/tiles/TilesetWallSimple.png');
    const [wx0, wy0] = biome.wallOrigin;

    const list: { dir: Direction; x: number; y: number }[] = [
      { dir: 'up', x: cx, y: 0 },
      { dir: 'down', x: cx, y: ROOM_H - 16 },
      { dir: 'left', x: 0, y: cy },
      { dir: 'right', x: ROOM_W - 16, y: cy },
    ];

    for (const d of list) {
      if (!room.doors[d.dir]) continue;
      if (!room.cleared) {
        // Locked real iron portcullis gate from TilesetWallSimple (wx0+1, wy0+1)
        if (wallImg) {
          ctx.drawImage(wallImg, (wx0 + 1) * 16, (wy0 + 1) * 16, 16, 16, d.x, d.y, 16, 16);
        }
        ctx.fillStyle = 'rgba(232, 68, 68, 0.22)';
        ctx.fillRect(d.x + 1, d.y + 1, 14, 14);
      } else {
        // Glowing open passage indicator
        const pulse = 0.25 + 0.18 * Math.sin(time * 4) + clearPulse * 0.5;
        ctx.save();
        ctx.fillStyle = `rgba(246, 200, 102, ${Math.min(0.85, pulse)})`;
        ctx.fillRect(d.x + 2, d.y + 2, 12, 12);
        // Subtle directional chevron
        ctx.fillStyle = '#fff5d6';
        ctx.beginPath();
        const mx = d.x + 8;
        const my = d.y + 8;
        if (d.dir === 'up') { ctx.moveTo(mx, my - 4); ctx.lineTo(mx - 4, my + 2); ctx.lineTo(mx + 4, my + 2); }
        else if (d.dir === 'down') { ctx.moveTo(mx, my + 4); ctx.lineTo(mx - 4, my - 2); ctx.lineTo(mx + 4, my - 2); }
        else if (d.dir === 'left') { ctx.moveTo(mx - 4, my); ctx.lineTo(mx + 2, my - 4); ctx.lineTo(mx + 2, my + 4); }
        else { ctx.moveTo(mx + 4, my); ctx.lineTo(mx - 2, my - 4); ctx.lineTo(mx - 2, my + 4); }
        ctx.fill();
        ctx.restore();
      }
      if (dungeonImg && room.type === 'boss' && !room.cleared) {
        ctx.fillStyle = 'rgba(255, 60, 60, 0.25)';
        ctx.fillRect(d.x, d.y, 16, 16);
      }
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: RoomData['obstacles'][number], biome: BiomeDef, time: number): void {
    const x = obs.tx * TILE_SIZE;
    const y = obs.ty * TILE_SIZE;
    const dungeonImg = this.assets.get('./assets/tiles/TilesetDungeon.png');
    const elemImg = this.assets.get('./assets/tiles/TilesetElement.png');

    if (obs.kind === 'pillar') {
      this.drawShadow(ctx, x + 8, y + 14, 7);
      if (dungeonImg) {
        const col = biome.id === 'frost_abyss' ? 4 : biome.id === 'crimson_keep' ? 6 : 3;
        ctx.drawImage(dungeonImg, col * 16, 32, 16, 16, x, y, 16, 16);
      }
    } else if (obs.kind === 'brazier') {
      this.drawShadow(ctx, x + 8, y + 14, 6);
      if (dungeonImg) {
        const col = biome.id === 'frost_abyss' ? 5 : 7;
        ctx.drawImage(dungeonImg, col * 16, 32, 16, 16, x, y, 16, 16);
      }
      // Subtle twinkling aura spark above glowing brazier orb (clean, unified!)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flicker = 0.78 + Math.sin(time * 12 + obs.tx * 3 + obs.ty) * 0.22;
      const g = ctx.createRadialGradient(x + 8, y + 5, 1, x + 8, y + 5, 9 * flicker);
      g.addColorStop(0, biome.id === 'frost_abyss' ? 'rgba(180, 248, 255, 0.85)' : 'rgba(255, 224, 140, 0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x + 8, y + 5, 9 * flicker, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (obs.kind === 'pot') {
      this.drawShadow(ctx, x + 8, y + 14, 5.5);
      if (elemImg) {
        // Real crisp clay temple vase at (1, 0) in TilesetElement.png
        ctx.drawImage(elemImg, 16, 0, 16, 16, x, y, 16, 16);
      }
    } else if (obs.kind === 'crate') {
      this.drawShadow(ctx, x + 8, y + 14, 6);
      if (elemImg) {
        // Real crisp closed wooden dungeon crate at (0, 0) in TilesetElement.png
        ctx.drawImage(elemImg, 0, 0, 16, 16, x, y, 16, 16);
      }
    } else if (obs.kind === 'statue') {
      this.drawShadow(ctx, x + 8, y + 14, 7);
      const stImg = this.assets.get('./assets/actors/chars/Statue.png');
      if (stImg) {
        ctx.drawImage(stImg, 0, 0, 16, 16, x, y - 2, 16, 16);
      } else if (elemImg) {
        ctx.drawImage(elemImg, 32, 32, 16, 16, x, y, 16, 16);
      }
    }
  }

  private drawPedestal(ctx: CanvasRenderingContext2D, ped: Pedestal, time: number): void {
    const relic = RELIC_MAP[ped.relicId];
    const dungeonImg = this.assets.get('./assets/tiles/TilesetDungeon.png');
    // Real stone pedestal base from TilesetDungeon row 1 (col 2 = raised gold-lit plinth, col 0 = blood altar!)
    this.drawShadow(ctx, ped.x, ped.y + 7, 9);
    if (dungeonImg) {
      const pCol = ped.hpCost > 0 ? 0 : ped.price > 0 ? 3 : 2;
      ctx.drawImage(dungeonImg, pCol * 16, 16, 16, 16, ped.x - 8, ped.y - 4, 16, 16);
    } else {
      ctx.fillStyle = '#6c6375';
      ctx.fillRect(ped.x - 7, ped.y, 14, 8);
    }
    if (ped.taken || !relic) return;

    const bob = Math.sin(time * 3.8 + ped.x * 0.1) * 2.6;
    const glowColor =
      relic.rarity === 'cursed'
        ? 'rgba(235, 65, 85, 0.55)'
        : relic.rarity === 'rare'
        ? 'rgba(92, 225, 255, 0.5)'
        : 'rgba(246, 198, 92, 0.45)';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(ped.x, ped.y - 9 + bob, 1, ped.x, ped.y - 9 + bob, 14);
    g.addColorStop(0, glowColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ped.x, ped.y - 9 + bob, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const icon = this.assets.get(relic.icon);
    if (icon) {
      ctx.drawImage(icon, ped.x - 8, ped.y - 17 + bob, 16, 16);
    }

    // Price / Blood cost tag
    ctx.font = 'bold 6.5px sans-serif';
    ctx.textAlign = 'center';
    if (ped.price > 0) {
      ctx.fillStyle = '#ffd56e';
      ctx.fillText(`${ped.price}G`, ped.x, ped.y + 15);
    } else if (ped.hpCost > 0) {
      ctx.fillStyle = '#ff6b7a';
      ctx.fillText(`-❤${ped.hpCost / 2}`, ped.x, ped.y + 15);
    }
  }

  private drawPickup(ctx: CanvasRenderingContext2D, pk: Pickup, time: number): void {
    const bob = Math.sin(time * 4.5 + pk.bobPhase) * 1.6;
    this.drawShadow(ctx, pk.x, pk.y + 4, 4);
    if (pk.kind === 'coin') {
      const coinImg = this.assets.get('./assets/items/Coin2.png');
      if (coinImg) {
        const f = Math.floor(time * 8 + pk.bobPhase) % 4;
        ctx.drawImage(coinImg, f * 10, 0, 10, 10, pk.x - 5, pk.y - 6 + bob, 10, 10);
      }
    } else if (pk.kind === 'heart' || pk.kind === 'half_heart') {
      const hImg = this.assets.get('./assets/items/Heart.png');
      if (hImg) ctx.drawImage(hImg, pk.x - 4.5, pk.y - 5 + bob, 9, 8);
    } else if (pk.kind === 'shield') {
      const sImg = this.assets.get('./assets/items/ShieldItem.png');
      if (sImg) ctx.drawImage(sImg, pk.x - 6, pk.y - 7 + bob, 12, 12);
    } else if (pk.kind === 'bomb') {
      const bImg = this.assets.get('./assets/items/Bomb.png');
      if (bImg) ctx.drawImage(bImg, 0, 0, 16, 16, pk.x - 5, pk.y - 6 + bob, 10, 10);
    } else if (pk.kind === 'key') {
      const kImg = this.assets.get('./assets/items/GoldKey.png');
      if (kImg) ctx.drawImage(kImg, pk.x - 6, pk.y - 5 + bob, 12, 8);
    }
  }

  private drawBomb(ctx: CanvasRenderingContext2D, b: BombEntity, time: number): void {
    const ratio = b.timer / b.maxTimer;
    const pulse = 1 + (1 - ratio) * 0.25 * (Math.sin(time * (18 + (1 - ratio) * 28)) > 0 ? 1 : 0);
    // Telegraph blast ring
    ctx.save();
    ctx.strokeStyle = `rgba(255, 110, 72, ${0.25 + (1 - ratio) * 0.5})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    this.drawShadow(ctx, b.x, b.y + 4, 5);
    const img = this.assets.get('./assets/items/Bomb.png');
    if (img) {
      const f = Math.floor(time * 12) % 5;
      const s = 12 * pulse;
      ctx.save();
      if (ratio < 0.35 && Math.sin(time * 36) > 0) ctx.filter = 'brightness(2.2)';
      ctx.drawImage(img, f * 16, 0, 16, 16, b.x - s * 0.5, b.y - s * 0.65, s, s);
      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, orbitals: { x: number; y: number; angle: number }[], time: number): void {
    const img = this.assets.get(p.charDef.sheet);

    // Dash afterimages
    for (const ghost of p.dashAfterimages) {
      if (!img) break;
      ctx.save();
      ctx.globalAlpha = ghost.alpha * 0.5;
      ctx.filter = 'brightness(1.4) hue-rotate(150deg)';
      const gc = dirToCol(ghost.facing);
      ctx.drawImage(img, gc * 16, 0, 16, 16, ghost.x - 8, ghost.y - 12, 16, 16);
      ctx.restore();
    }

    // Orbitals (spinning protective shurikens!)
    const shuriken = this.assets.get('./assets/fx/ShurikenMagic.png');
    for (const orb of orbitals) {
      ctx.save();
      ctx.translate(orb.x, orb.y);
      ctx.rotate(time * 12 + orb.angle);
      if (shuriken) {
        ctx.drawImage(shuriken, 0, 0, 16, 16, -6, -6, 12, 12);
      }
      ctx.restore();
    }

    this.drawShadow(ctx, p.x, p.y + 3, 6);

    // Player body
    if (img) {
      const col = dirToCol(p.facing);
      const row = p.dashTimer > 0 ? 5 : p.moving ? Math.floor(p.animTime * 10) % 4 : 0;
      const blink = p.invulnTimer > 0 && Math.floor(time * 22) % 2 === 0;
      ctx.save();
      if (blink) ctx.globalAlpha = 0.45;
      if (p.hitFlash > 0) ctx.filter = 'brightness(3)';
      ctx.drawImage(img, col * 16, row * 16, 16, 16, p.x - 8, p.y - 12, 16, 16);
      ctx.restore();
    }

    // Active blue energy shield aura
    if (p.shields > 0) {
      const shImg = this.assets.get('./assets/fx/ShieldBlue.png');
      if (shImg) {
        const fw = Math.floor(shImg.width / 6);
        const f = Math.floor(time * 8) % 6;
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(shImg, f * fw, 0, fw, shImg.height, p.x - 11, p.y - 14, 22, 22);
        ctx.restore();
      }
    }

    // Crit buff golden halo (after Perfect Dodge / Deflect!)
    if (p.critBuffTimer > 0) {
      const aura = this.assets.get('./assets/fx/Aura.png');
      if (aura) {
        const f = Math.floor(time * 12) % 5;
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(aura, f * 25, 0, 25, 24, p.x - 12, p.y - 14, 24, 22);
        ctx.restore();
      }
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyEntity, time: number): void {
    // Spawn telegraph circle
    if (e.spawnDelay > 0) {
      ctx.save();
      ctx.strokeStyle = e.def.color;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 6 + e.spawnDelay * 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Dash telegraph
    if (e.telegraphTimer && e.telegraphTimer > 0 && e.dashDir) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 86, 86, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + e.dashDir.x * 58, e.y + e.dashDir.y * 58);
      ctx.stroke();
      ctx.restore();
    }

    const bob = e.def.flying ? Math.sin(time * 6 + e.id) * 2.2 : 0;
    this.drawShadow(ctx, e.x, e.y + 4, e.def.radius * 0.85);

    const img = this.assets.get(e.def.sprite);
    if (img) {
      const col = dirToCol(e.facing);
      const row = Math.floor(e.animTime * 7) % 4;
      const sx = 1 + e.squash * 0.28;
      const sy = 1 - e.squash * 0.24;
      const eliteScale = e.isElite ? 1.24 : 1;
      ctx.save();
      ctx.translate(e.x, e.y + bob);
      ctx.scale(sx * eliteScale, sy * eliteScale);
      if (e.hitFlash > 0) ctx.filter = 'brightness(4)';
      else if (e.freezeTimer > 0) ctx.filter = 'hue-rotate(150deg) saturate(1.8) brightness(1.15)';
      else if (e.burnTimer > 0) ctx.filter = 'sepia(0.6) hue-rotate(-30deg) saturate(2.5)';
      else if (e.poisonTimer > 0) ctx.filter = 'hue-rotate(60deg) saturate(1.7)';
      ctx.drawImage(img, col * 16, row * 16, 16, 16, -8, -11, 16, 16);
      ctx.restore();
    }

    // Mini elite ring
    if (e.isElite) {
      ctx.strokeStyle = 'rgba(255, 198, 72, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y + 2, e.radius + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Compact enemy HP bar (only after taking damage)
    if (e.hp < e.maxHp) {
      const w = 14;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(e.x - w * 0.5, e.y - 16, w, 2.5);
      ctx.fillStyle = e.isElite ? '#f6c25b' : '#f04e4e';
      ctx.fillRect(e.x - w * 0.5 + 0.5, e.y - 15.5, (w - 1) * ratio, 1.5);
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, b: BossEntity, time: number): void {
    const def = b.def;
    let sheet = `${def.dir}/Idle.png`;
    let frames = def.idleFrames;
    if (b.hitFlash > 0) {
      sheet = `${def.dir}/Hit.png`;
      frames = def.hitFrames;
    } else if ((b.state === 'attack' || b.state === 'windup') && def.hasAttack) {
      sheet = `${def.dir}/Attack.png`;
      frames = def.attackFrames;
    } else if ((b.state === 'move' || b.state === 'charge') && def.hasWalk) {
      sheet = `${def.dir}/Walk.png`;
      frames = def.walkFrames;
    }

    const img = this.assets.get(sheet) ?? this.assets.get(`${def.dir}/Idle.png`);
    const scale = def.style === 'tengu' ? 0.78 : def.style === 'bamboo' ? 0.88 : 1.0;
    const dw = def.frameW * scale;
    const dh = def.frameH * scale;
    const f = Math.floor(b.animTime * 8) % Math.max(1, frames);

    this.drawShadow(ctx, b.x, b.y + def.radius * 0.65, def.radius * 0.95);

    // Phase 2 crimson aura
    if (b.phase === 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, def.radius * 1.9);
      g.addColorStop(0, 'rgba(255, 72, 62, 0.35)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, def.radius * 1.9 + Math.sin(time * 8) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Telegraph ring during windup
    if (b.state === 'windup') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 86, 86, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, def.radius + 8 + Math.sin(time * 24) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (img) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.dir < 0 ? -1 : 1, 1);
      if (b.hitFlash > 0) ctx.filter = 'brightness(3.2)';
      else if (b.freezeTimer > 0) ctx.filter = 'hue-rotate(155deg) saturate(1.7)';
      ctx.drawImage(img, f * def.frameW, 0, def.frameW, def.frameH, -dw * 0.5, -dh * 0.6, dw, dh);
      ctx.restore();
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile): void {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Subtle crisp readability glow
    ctx.globalCompositeOperation = 'lighter';
    const gr = p.radius * 2.1;
    const glow = ctx.createRadialGradient(0, 0, 0.5, 0, 0, gr);
    glow.addColorStop(0, p.glowColor);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, gr, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const img = this.assets.get(p.sprite);
    if (img) {
      // Slice square first frame if multi-frame horizontal strip
      const fw = img.width > img.height * 1.5 && !p.sprite.includes('Kunai') && !p.sprite.includes('Arrow') && !p.sprite.includes('IceSpike')
        ? img.height
        : img.width;
      const fh = img.height;
      if (p.sprite.includes('IceSpike')) {
        ctx.drawImage(img, 0, 0, 16, fh, -7 * p.scale, -5 * p.scale, 14 * p.scale, 10 * p.scale);
      } else {
        const aspect = fw / fh;
        const dh = 9 * p.scale;
        const dw = dh * Math.min(2.6, Math.max(0.8, aspect));
        ctx.drawImage(img, 0, 0, fw, fh, -dw * 0.5, -dh * 0.5, dw, dh);
      }
    } else {
      ctx.fillStyle = p.fromPlayer ? '#8ef6ff' : '#ff5f6d';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAmbientParticles(ctx: CanvasRenderingContext2D, st: RenderContextState): void {
    const type = st.biome.particleType;
    for (const ap of st.ambientParticles) {
      ctx.save();
      ctx.globalAlpha = type === 'ember' ? 0.55 : 0.42;
      if (type === 'petal') {
        ctx.fillStyle = '#f6b8c6';
        ctx.fillRect(Math.round(ap.x), Math.round(ap.y), 2.5, 2);
      } else if (type === 'snow') {
        ctx.fillStyle = '#d8f4ff';
        ctx.fillRect(Math.round(ap.x), Math.round(ap.y), 2, 2);
      } else {
        ctx.fillStyle = Math.sin(st.time * 8 + ap.phase) > 0 ? '#ffd070' : '#ff7b45';
        ctx.fillRect(Math.round(ap.x), Math.round(ap.y), 2, 2);
      }
      ctx.restore();
    }
  }

  private drawLighting(ctx: CanvasRenderingContext2D, st: RenderContextState): void {
    const lctx = this.lightCtx;
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, ROOM_W, ROOM_H);

    // Subtle biome darkness veil — keeps game stylized AND razor readable!
    lctx.fillStyle = st.biome.ambientColor;
    lctx.globalAlpha = st.biome.ambientAlpha;
    lctx.fillRect(0, 0, ROOM_W, ROOM_H);

    // Soft punch-out light pools around player, braziers, boss, shrines
    lctx.globalCompositeOperation = 'destination-out';
    lctx.globalAlpha = 1;
    const punch = (x: number, y: number, r: number) => {
      const g = lctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(x, y, r, 0, Math.PI * 2);
      lctx.fill();
    };

    punch(st.player.x, st.player.y, 78);
    for (const obs of st.room.obstacles) {
      if (obs.kind === 'brazier') {
        punch(obs.tx * 16 + 8, obs.ty * 16 + 4, 48 + Math.sin(st.time * 9 + obs.tx) * 3);
      }
    }
    for (const ped of st.room.pedestals) {
      if (!ped.taken) punch(ped.x, ped.y - 4, 34);
    }
    if (st.boss) punch(st.boss.x, st.boss.y, 68);
    if (st.room.portalOpen) punch(ROOM_W * 0.5, ROOM_H * 0.42, 58);

    ctx.drawImage(this.lightCanvas, 0, 0);

    // Additive warm lantern halos
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const obs of st.room.obstacles) {
      if (obs.kind !== 'brazier') continue;
      const lx = obs.tx * 16 + 8;
      const ly = obs.ty * 16 + 2;
      const r = 24 + Math.sin(st.time * 10 + obs.ty) * 2;
      const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, r);
      g.addColorStop(0, st.biome.torchColor);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  public renderMinimap(canvas: HTMLCanvasElement, rooms: Map<string, RoomData>, currentKey: string): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10, 7, 15, 0.9)';
    ctx.fillRect(0, 0, w, h);

    const cellW = 18;
    const cellH = 13;
    const gap = 3;
    const cx = w * 0.5;
    const cy = h * 0.5;

    const cur = rooms.get(currentKey);
    const ox = cur ? cur.gx : 0;
    const oy = cur ? cur.gy : 0;

    for (const r of rooms.values()) {
      // Show visited rooms + adjacent neighbors (so player sees where special rooms & boss are!)
      const isAdj =
        (cur && Math.abs(r.gx - cur.gx) + Math.abs(r.gy - cur.gy) === 1) ||
        Array.from(rooms.values()).some((v) => v.visited && Math.abs(v.gx - r.gx) + Math.abs(v.gy - r.gy) === 1);
      if (!r.visited && !isAdj && r.type !== 'boss') continue;

      const x = cx + (r.gx - ox) * (cellW + gap) - cellW * 0.5;
      const y = cy + (r.gy - oy) * (cellH + gap) - cellH * 0.5;

      // Connectors
      ctx.fillStyle = 'rgba(235, 190, 112, 0.35)';
      if (r.doors.right) ctx.fillRect(x + cellW, y + cellH * 0.5 - 1, gap, 2);
      if (r.doors.down) ctx.fillRect(x + cellW * 0.5 - 1, y + cellH, 2, gap);

      const isCurrent = r.key === currentKey;
      let fill = r.visited ? '#574863' : '#2d2536';
      if (r.type === 'boss') fill = r.cleared ? '#4a3538' : '#a82c34';
      else if (r.type === 'treasure') fill = '#9c782c';
      else if (r.type === 'shop') fill = '#2e7280';
      else if (r.type === 'altar') fill = '#75243c';
      else if (r.type === 'secret') fill = '#4c6648';

      ctx.fillStyle = fill;
      ctx.fillRect(x, y, cellW, cellH);

      ctx.strokeStyle = isCurrent ? '#ffe28f' : r.visited ? 'rgba(255, 224, 160, 0.45)' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = isCurrent ? 2 : 1;
      ctx.strokeRect(x, y, cellW, cellH);

      // Tiny icon glyph
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff5dc';
      let glyph = '';
      if (r.type === 'boss') glyph = '☠';
      else if (r.type === 'treasure') glyph = '★';
      else if (r.type === 'shop') glyph = '$';
      else if (r.type === 'altar') glyph = '†';
      else if (r.type === 'secret') glyph = '?';
      if (glyph) ctx.fillText(glyph, x + cellW * 0.5, y + cellH * 0.55);
    }
  }
}

// Re-export for unused check clarity
export { BOSSES };
