// Real-file Web Audio manager: 100% loaded from itch.io Ninja Adventure CC0 .wav/.ogg assets.
// ZERO oscillators, ZERO noise synthesis, ZERO code-generated waveforms.

const SFX_FILES: Record<string, string> = {
  shoot: './assets/audio/sfx/shoot.wav',
  whoosh: './assets/audio/sfx/whoosh.wav',
  whoosh2: './assets/audio/sfx/whoosh2.wav',
  slash: './assets/audio/sfx/slash.wav',
  slash2: './assets/audio/sfx/slash2.wav',
  slash3: './assets/audio/sfx/slash3.wav',
  sword: './assets/audio/sfx/sword.wav',
  hit1: './assets/audio/sfx/hit1.wav',
  hit2: './assets/audio/sfx/hit2.wav',
  hit3: './assets/audio/sfx/hit3.wav',
  hit_heavy: './assets/audio/sfx/hit_heavy.wav',
  impact: './assets/audio/sfx/impact.wav',
  impact2: './assets/audio/sfx/impact2.wav',
  impact3: './assets/audio/sfx/impact3.wav',
  explosion: './assets/audio/sfx/explosion.wav',
  explosion2: './assets/audio/sfx/explosion2.wav',
  fireball: './assets/audio/sfx/fireball.wav',
  fire: './assets/audio/sfx/fire.wav',
  coin: './assets/audio/sfx/coin.wav',
  gold: './assets/audio/sfx/gold.wav',
  powerup: './assets/audio/sfx/powerup.wav',
  powerup2: './assets/audio/sfx/powerup2.wav',
  bonus: './assets/audio/sfx/bonus.wav',
  heal: './assets/audio/sfx/heal.wav',
  magic1: './assets/audio/sfx/magic1.wav',
  magic2: './assets/audio/sfx/magic2.wav',
  magic3: './assets/audio/sfx/magic3.wav',
  spirit: './assets/audio/sfx/spirit.wav',
  strange: './assets/audio/sfx/strange.wav',
  alert: './assets/audio/sfx/alert.wav',
  alert2: './assets/audio/sfx/alert2.wav',
  bounce: './assets/audio/sfx/bounce.wav',
  jump: './assets/audio/sfx/jump.wav',
  accept: './assets/audio/sfx/accept.wav',
  cancel: './assets/audio/sfx/cancel.wav',
  move: './assets/audio/sfx/move.wav',
  voice_boss: './assets/audio/sfx/voice_boss.wav',
  voice_hurt: './assets/audio/sfx/voice_hurt.wav',
  jingle_levelup: './assets/audio/jingles/levelup.wav',
  jingle_success: './assets/audio/jingles/success.wav',
  jingle_secret: './assets/audio/jingles/secret.wav',
  jingle_gameover: './assets/audio/jingles/gameover.wav',
};

const MUSIC_FILES: Record<string, string> = {
  title: './assets/audio/music/title.ogg',
  floor1: './assets/audio/music/floor1.ogg',
  floor2: './assets/audio/music/floor2.ogg',
  floor3: './assets/audio/music/floor3.ogg',
  boss: './assets/audio/music/boss.ogg',
  boss_final: './assets/audio/music/boss_final.ogg',
  shrine: './assets/audio/music/shrine.ogg',
  victory: './assets/audio/music/victory.ogg',
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxBuffers = new Map<string, AudioBuffer>();
  private lastPlayed = new Map<string, number>();
  private sfxGain: GainNode | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private currentMusicKey: string | null = null;
  private muted = false;
  private loadingPromise: Promise<void> | null = null;
  private unlocked = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.muted ? 0 : 0.72;
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      this.unlocked = true;
      this.preloadSfx();
      if (this.currentMusicKey && !this.muted && this.musicEl && this.musicEl.paused) {
        this.musicEl.play().catch(() => {});
      }
    }
  }

  public preloadSfx(): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = (async () => {
      if (!this.ctx) return;
      const entries = Object.entries(SFX_FILES);
      await Promise.allSettled(
        entries.map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            const buf = await res.arrayBuffer();
            const decoded = await this.ctx!.decodeAudioData(buf);
            this.sfxBuffers.set(key, decoded);
          } catch {
            // Skip if decoding failed in browser environment
          }
        })
      );
    })();
    return this.loadingPromise;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
    if (this.musicEl) {
      this.musicEl.muted = m;
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public play(
    key: string,
    opts?: { volume?: number; pitch?: number; pitchJitter?: number; minIntervalMs?: number }
  ): void {
    if (this.muted || !this.ctx || !this.sfxGain) return;
    const buffer = this.sfxBuffers.get(key);
    if (!buffer) return;

    const nowMs = performance.now();
    const minInterval = opts?.minIntervalMs ?? 35;
    const prev = this.lastPlayed.get(key) ?? 0;
    if (nowMs - prev < minInterval) return;
    this.lastPlayed.set(key, nowMs);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const jitter = opts?.pitchJitter ?? 0.06;
    const basePitch = opts?.pitch ?? 1.0;
    src.playbackRate.value = Math.max(0.5, Math.min(1.9, basePitch + (Math.random() * 2 - 1) * jitter));

    const gain = this.ctx.createGain();
    gain.gain.value = opts?.volume ?? 0.55;

    src.connect(gain);
    gain.connect(this.sfxGain);
    src.start(0);
  }

  public playOneOf(keys: string[], opts?: { volume?: number; pitch?: number; pitchJitter?: number; minIntervalMs?: number }): void {
    const k = keys[Math.floor(Math.random() * keys.length)];
    this.play(k, opts);
  }

  public playMusic(key: string, volume = 0.28, loop = true): void {
    const url = MUSIC_FILES[key];
    if (!url) return;
    if (this.currentMusicKey === key && this.musicEl) {
      this.musicEl.volume = volume;
      this.musicEl.loop = loop;
      if (!this.muted && this.musicEl.paused && this.unlocked) {
        this.musicEl.play().catch(() => {});
      }
      return;
    }
    this.currentMusicKey = key;
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl.src = '';
    }
    const el = new Audio(url);
    el.loop = loop;
    el.volume = volume;
    el.muted = this.muted;
    el.preload = 'auto';
    this.musicEl = el;
    if (this.unlocked && !this.muted) {
      el.play().catch(() => {});
    }
  }

  public stopMusic(): void {
    if (this.musicEl) {
      this.musicEl.pause();
    }
    this.currentMusicKey = null;
  }
}
