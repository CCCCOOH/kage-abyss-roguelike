import './style.css';
import { AssetStore } from './game/assets';
import { AudioManager } from './game/audio';
import { CHARACTERS, DIFFICULTIES, getAllAssetPaths, RELIC_MAP, SYNERGIES } from './game/data';
import { GameEngine, RunSummary } from './game/engine';
import { DifficultyId, GameMode, HudSnapshot } from './game/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const titleScreen = document.getElementById('title-screen')!;
const hudEl = document.getElementById('hud')!;
const pauseOverlay = document.getElementById('pause-overlay')!;
const endOverlay = document.getElementById('end-overlay')!;

const charSelectEl = document.getElementById('char-select')!;
const diffSelectEl = document.getElementById('diff-select')!;
const btnStart = document.getElementById('btn-start')!;
const btnTutTitle = document.getElementById('btn-tut-title')!;
const btnSoundTitle = document.getElementById('btn-sound-title')!;
const btnSkipTut = document.getElementById('btn-skip-tut')!;
const rpgDialogue = document.getElementById('rpg-dialogue')!;
const dlgPortrait = document.getElementById('dlg-portrait') as HTMLImageElement;
const dlgSpeaker = document.getElementById('dlg-speaker')!;
const dlgText = document.getElementById('dlg-text')!;
const dlgHint = document.getElementById('dlg-hint')!;
const btnMute = document.getElementById('btn-mute')!;
const btnPause = document.getElementById('btn-pause')!;
const btnResume = document.getElementById('btn-resume')!;
const btnRestartPause = document.getElementById('btn-restart-pause')!;
const btnQuitPause = document.getElementById('btn-quit-pause')!;
const btnRetry = document.getElementById('btn-retry')!;
const btnEndless = document.getElementById('btn-endless')!;
const btnEndTitle = document.getElementById('btn-end-title')!;

const hudHearts = document.getElementById('hud-hearts')!;
const hudCoins = document.getElementById('hud-coins')!;
const hudBombs = document.getElementById('hud-bombs')!;
const hudCombo = document.getElementById('hud-combo')!;
const hudActive = document.getElementById('hud-active')!;
const hudActiveIcon = document.getElementById('hud-active-icon') as HTMLImageElement;
const hudActiveFill = document.getElementById('hud-active-fill')!;
const hudActiveName = document.getElementById('hud-active-name')!;
const hudActiveCharge = document.getElementById('hud-active-charge')!;
const hudDash = document.getElementById('hud-dash')!;
const hudParry = document.getElementById('hud-parry')!;
const hudFloor = document.getElementById('hud-floor')!;
const hudRoomTag = document.getElementById('hud-room-tag')!;
const hudRelics = document.getElementById('hud-relics')!;
const bossBarWrap = document.getElementById('boss-bar-wrap')!;
const bossFace = document.getElementById('boss-face') as HTMLImageElement;
const bossName = document.getElementById('boss-name')!;
const bossPhase = document.getElementById('boss-phase')!;
const bossBarFill = document.getElementById('boss-bar-fill')!;
const bossBarTrail = document.getElementById('boss-bar-trail')!;
const worldTooltip = document.getElementById('world-tooltip')!;
const toastBanner = document.getElementById('toast-banner')!;
const toastIcon = document.getElementById('toast-icon') as HTMLImageElement;
const toastKicker = document.getElementById('toast-kicker')!;
const toastTitle = document.getElementById('toast-title')!;
const toastDesc = document.getElementById('toast-desc')!;

let toastTimer: number | null = null;
let selectedCharId = CHARACTERS[0].id;
let selectedDiffId: DifficultyId = 'normal';

function showToast(icon: string, kicker: string, title: string, desc: string, isSynergy: boolean): void {
  toastIcon.src = icon;
  toastKicker.textContent = kicker;
  toastTitle.textContent = title;
  toastDesc.textContent = desc;
  toastBanner.classList.toggle('synergy', isSynergy);
  toastBanner.classList.remove('hidden');
  toastBanner.style.animation = 'none';
  void toastBanner.offsetWidth;
  toastBanner.style.animation = '';
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastBanner.classList.add('hidden');
  }, isSynergy ? 3400 : 2500);
}

function updateHud(h: HudSnapshot): void {
  // Hearts using exact Ninja Adventure Heart.png (5 frames: empty, 1/4, 1/2, 3/4, full)
  const totalHearts = Math.ceil(h.maxHp / 2);
  let heartsHtml = '';
  for (let i = 0; i < totalHearts; i++) {
    const rem = h.hp - i * 2;
    const frame = rem >= 2 ? 4 : rem === 1 ? 2 : 0;
    const bgX = -frame * 26;
    heartsHtml += `<div class="heart-slot" style="background-image:url('./assets/ui/Heart.png');background-position:${bgX}px 0;"></div>`;
  }
  for (let i = 0; i < h.shields; i++) {
    heartsHtml += `<img class="shield-pip pixel-img" src="./assets/items/ShieldItem.png" alt="shield" />`;
  }
  hudHearts.innerHTML = heartsHtml;

  hudCoins.textContent = String(h.coins);
  hudBombs.textContent = String(h.bombs);
  hudCombo.textContent = `x${h.combo.toFixed(1)}`;
  hudFloor.textContent = h.floorText;
  hudRoomTag.textContent = h.roomTag;

  hudActiveIcon.src = h.activeIcon;
  hudActiveName.textContent = h.activeName;
  hudActiveCharge.textContent = `${h.activeCharge}/${h.activeMaxCharge}`;
  const pct = Math.min(100, (h.activeCharge / Math.max(1, h.activeMaxCharge)) * 100);
  hudActiveFill.style.height = `${pct}%`;
  hudActive.classList.toggle('ready', h.activeCharge >= h.activeMaxCharge);

  let dashHtml = '';
  for (let i = 0; i < h.maxDashCharges; i++) {
    dashHtml += `<div class="dash-pip ${i < h.dashCharges ? 'ready' : ''}"></div>`;
  }
  hudDash.innerHTML = dashHtml;
  hudParry.classList.toggle('ready', h.parryReady);

  btnMute.textContent = h.muted ? '✕' : '♪';
  btnSoundTitle.textContent = h.muted ? '音效：关' : '音效：开';

  if (h.boss) {
    bossBarWrap.classList.remove('hidden');
    bossFace.src = h.boss.face;
    bossName.textContent = h.boss.name;
    bossPhase.textContent = h.boss.phase === 2 ? '二阶段 · 狂暴' : '首领';
    const bpct = Math.max(0, Math.min(100, (h.boss.hp / Math.max(1, h.boss.maxHp)) * 100));
    bossBarFill.style.width = `${bpct}%`;
    bossBarTrail.style.width = `${bpct}%`;
  } else {
    bossBarWrap.classList.add('hidden');
  }

  // Bottom relic strip
  hudRelics.innerHTML = h.relics
    .map((id) => {
      const r = RELIC_MAP[id];
      if (!r) return '';
      return `<div class="relic-chip ${r.rarity}" title="${r.name}：${r.desc}"><img class="pixel-img" src="${r.icon}" alt="${r.name}" /></div>`;
    })
    .join('');

  // Pedestal tooltip
  if (h.tooltip) {
    worldTooltip.classList.remove('hidden');
    worldTooltip.style.borderColor = h.tooltip.rarityColor;
    worldTooltip.innerHTML = `
      <div class="wt-rarity" style="color:${h.tooltip.rarityColor}">${h.tooltip.rarity}</div>
      <div class="wt-name">${h.tooltip.name}</div>
      <div class="wt-desc">${h.tooltip.desc}</div>
      <div class="wt-cost">${h.tooltip.cost}</div>
    `;
  } else {
    worldTooltip.classList.add('hidden');
  }

  // Classic RPG NPC Dialogue Box (hidden while inspecting a pedestal tooltip)
  if (h.dialogue && !h.tooltip) {
    rpgDialogue.classList.remove('hidden');
    dlgPortrait.src = h.dialogue.portrait;
    dlgSpeaker.textContent = h.dialogue.speaker;
    dlgText.textContent = h.dialogue.text;
    dlgHint.textContent = h.dialogue.hint ?? '';
  } else {
    rpgDialogue.classList.add('hidden');
  }
}

function renderRelicCards(ids: string[]): string {
  if (ids.length === 0) return '<div style="color:#8f8270;font-size:12px;">尚未拾取遗物</div>';
  return ids
    .map((id) => {
      const r = RELIC_MAP[id];
      if (!r) return '';
      return `<div class="relic-item-card">
        <img class="pixel-img" src="${r.icon}" alt="${r.name}" />
        <div>
          <div class="ric-name">${r.name}</div>
          <div class="ric-desc">${r.desc}</div>
        </div>
      </div>`;
    })
    .join('');
}

function populatePauseModal(engine: GameEngine): void {
  const st = engine.getStats();
  const p = engine.getPlayer();
  document.getElementById('pause-stats')!.innerHTML = [
    ['攻击力', st.damage.toFixed(1)],
    ['射速', `${st.fireRate.toFixed(1)}/秒`],
    ['暴击率', `${Math.round(st.critChance * 100)}%`],
    ['弹道数', `${1 + st.multishot}`],
    ['穿透', `${st.pierce}`],
    ['反弹', `${st.bounce}`],
    ['连锁雷', `${st.chainLightning}`],
    ['楼层', `第 ${engine.getFloorNum()} 层`],
  ]
    .map(([l, v]) => `<div class="stat-cell"><div class="stat-label">${l}</div><div class="stat-val">${v}</div></div>`)
    .join('');

  document.getElementById('pause-synergies')!.innerHTML = p.activeSynergies
    .map((sid) => {
      const s = SYNERGIES.find((x) => x.id === sid);
      return s ? `<span class="syn-badge">✦ ${s.name}：${s.desc}</span>` : '';
    })
    .join('');

  document.getElementById('pause-relics')!.innerHTML = renderRelicCards(p.relics);
}

function populateEndModal(summary: RunSummary): void {
  document.getElementById('end-kicker')!.textContent = summary.victory ? 'ABYSS CONQUERED · 影渊净化' : 'FALLEN IN THE ABYSS · 试炼终止';
  document.getElementById('end-title')!.textContent = summary.victory ? '凯旋 · 破晓' : '影灭 · 再战';
  btnEndless.classList.toggle('hidden', !summary.victory);
  const mm = Math.floor(summary.timeSec / 60);
  const ss = String(summary.timeSec % 60).padStart(2, '0');
  document.getElementById('end-stats')!.innerHTML = [
    ['抵达楼层', `第 ${summary.floor} 层`],
    ['击杀魔物', `${summary.kills}`],
    ['讨伐首领', `${summary.bossesKilled}`],
    ['耗时 / 总分', `${mm}:${ss} · ${summary.score}`],
  ]
    .map(([l, v]) => `<div class="stat-cell"><div class="stat-label">${l}</div><div class="stat-val">${v}</div></div>`)
    .join('');
  document.getElementById('end-relics')!.innerHTML = renderRelicCards(summary.relics);
}

async function boot(): Promise<void> {
  const assets = new AssetStore();
  const audio = new AudioManager();

  // Render character cards immediately
  const renderChars = () => {
    charSelectEl.innerHTML = CHARACTERS.map(
      (c) => `
      <div class="char-card ${c.id === selectedCharId ? 'selected' : ''}" data-id="${c.id}">
        <div class="char-portrait"><img src="${c.face}" alt="${c.name}" /></div>
        <div class="char-name">${c.name}</div>
        <div class="char-role">${c.role}</div>
        <div class="char-desc">${c.desc}</div>
        <div class="char-stats">${c.statsLabel.map((s) => `<span>${s}</span>`).join('')}</div>
      </div>`
    ).join('');
    charSelectEl.querySelectorAll('.char-card').forEach((el) => {
      el.addEventListener('click', () => {
        selectedCharId = (el as HTMLElement).dataset.id!;
        engine.selectCharacter(selectedCharId);
        const renderDiffs = () => {
    const order: DifficultyId[] = ['chill', 'normal', 'shura'];
    diffSelectEl.innerHTML = order
      .map((id) => {
        const d = DIFFICULTIES[id];
        return `<button class="diff-pill ${id} ${id === selectedDiffId ? 'selected' : ''}" data-diff="${id}"><strong>${d.name}</strong>${d.desc}</button>`;
      })
      .join('');
    diffSelectEl.querySelectorAll('.diff-pill').forEach((el) => {
      el.addEventListener('click', () => {
        selectedDiffId = (el as HTMLElement).dataset.diff as DifficultyId;
        engine.selectDifficulty(selectedDiffId);
        renderDiffs();
      });
    });
  };

  renderChars();
  renderDiffs();
      });
    });
  };

  await assets.loadAll(getAllAssetPaths());

  const engine = new GameEngine(canvas, minimapCanvas, assets, audio, {
    onHudUpdate: updateHud,
    onToast: showToast,
    onModeChange: (mode: GameMode, summary?: RunSummary) => {
      titleScreen.classList.toggle('hidden', mode !== 'title');
      hudEl.classList.toggle('hidden', mode !== 'playing' && mode !== 'paused');
      pauseOverlay.classList.toggle('hidden', mode !== 'paused');
      endOverlay.classList.toggle('hidden', mode !== 'victory' && mode !== 'gameover');
      if (mode === 'paused') populatePauseModal(engine);
      if ((mode === 'victory' || mode === 'gameover') && summary) populateEndModal(summary);
    },
  });

  const renderDiffs = () => {
    const order: DifficultyId[] = ['chill', 'normal', 'shura'];
    diffSelectEl.innerHTML = order
      .map((id) => {
        const d = DIFFICULTIES[id];
        return `<button class="diff-pill ${id} ${id === selectedDiffId ? 'selected' : ''}" data-diff="${id}"><strong>${d.name}</strong>${d.desc}</button>`;
      })
      .join('');
    diffSelectEl.querySelectorAll('.diff-pill').forEach((el) => {
      el.addEventListener('click', () => {
        selectedDiffId = (el as HTMLElement).dataset.diff as DifficultyId;
        engine.selectDifficulty(selectedDiffId);
        renderDiffs();
      });
    });
  };

  renderChars();
  renderDiffs();

  const handleResize = () => engine.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', handleResize);
  handleResize();

  btnStart.addEventListener('click', () => engine.startNewRun());
  btnTutTitle.addEventListener('click', () => {
    const on = engine.toggleTutorialEnabled();
    btnTutTitle.textContent = on ? '新手引导：开' : '新手引导：关';
  });
  btnSkipTut.addEventListener('click', () => engine.skipTutorial());
  btnSoundTitle.addEventListener('click', () => {
    audio.unlock();
    const m = audio.toggleMute();
    btnSoundTitle.textContent = m ? '音效：关' : '音效：开';
    btnMute.textContent = m ? '✕' : '♪';
  });
  btnMute.addEventListener('click', () => {
    audio.unlock();
    const m = audio.toggleMute();
    btnMute.textContent = m ? '✕' : '♪';
    btnSoundTitle.textContent = m ? '音效：关' : '音效：开';
  });
  btnPause.addEventListener('click', () => engine.togglePause());
  btnResume.addEventListener('click', () => engine.togglePause());
  btnRestartPause.addEventListener('click', () => engine.startNewRun());
  btnQuitPause.addEventListener('click', () => engine.returnToTitle());
  btnRetry.addEventListener('click', () => engine.startNewRun());
  btnEndless.addEventListener('click', () => engine.continueEndless());
  btnEndTitle.addEventListener('click', () => engine.returnToTitle());

  engine.startLoop();
}

boot();
