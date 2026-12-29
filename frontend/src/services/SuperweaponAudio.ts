/**
 * services/SuperweaponAudio.ts — 银英三大战略级超级武器电影级全流程 WebAudio 合成音效引擎
 *
 * 严格按帧/按秒同步三大地标超级武器的全流程演出（零外部 mp3 依赖、实时立体声空间混响、防削波母带压缩）：
 *  1. 伊谢尔伦要塞「雷神之锤（Thor Hammer · 22.8s）」：
 *     液态水银深层低频觉醒 → 8 座巨塔冲破液面粘稠奔涌与液压锁止 → 环塔高压电弧 → 八路电磁旋流汇聚 →
 *     0.55s 窒息向心真空坍缩停顿 → ⚡ 60km 级粒子炮地震轰鸣 + 电光缭绕劈裂 → 蒸汽排热与液面沉降回收！
 *  2. 秃鹰之城「秃鹰之钩（Geierklaue · 100埃 740兆瓦超X光炮 · 20.0s）」：
 *     6 瓣重甲光圈机械棘轮旋开 → 陀螺旋转磁约束环嗡鸣 → 740MW 高压电弧密集劈裂汇聚 →
 *     100 埃超 X 光先导针束锐利晶体穿刺 → ⚡ 超 X 光主炮爆裂尖啸 + 深重炮鸣 + 电光缭绕 → 涡轮降速与装甲光圈闭合！
 *  3. 海尼森「女神的首饰（Artemis Necklace · 12 联迎击卫星 · 22.8s）」：
 *     敌方激光齐射撞击镜面护盾玻璃谐波偏折 → 三轴浑天仪伺服转向 + 同盟火控三音锁定 →
 *     6 道猩红螺旋引导束水晶谐波编织 → 蓝色等离子前导浪涌加速 → ⚡ 冲击环爆裂 + 12 联荷电粒子和声齐射 + 氢爆导弹尾焰呼啸 → 优雅归位！
 *
 *  自动读取并响应 settingsStore（localStorage `logh_settings` 的 `sfxEnabled` / `sfxVolume`），
 *  切出轨道视口、切换星系或销毁场景时通过 stopAll() 零残留淡出清理全部节点与定时器。
 */

export type SuperweaponId = 'thor' | 'geierklaue' | 'artemis' | 'yang_ice';

interface ActiveSession {
  id: number;
  weapon: SuperweaponId;
  gain: GainNode;
  nodes: AudioNode[];
  timers: number[];
}

class SuperweaponAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;

  private sfxEnabled = true;
  private sfxVolume = 1.0; // 0..1
  private sessionSeq = 0;
  private activeSession: ActiveSession | null = null;

  /** 读取 settingsStore 持久化的音效开关与音量 */
  public syncSettings(enabled?: boolean, volumePercent?: number): void {
    if (typeof enabled === 'boolean') this.sfxEnabled = enabled;
    if (typeof volumePercent === 'number' && Number.isFinite(volumePercent)) {
      this.sfxVolume = Math.max(0, Math.min(1, volumePercent / 100));
    } else if (enabled === undefined) {
      try {
        const raw = localStorage.getItem('logh_settings');
        if (raw) {
          const data = JSON.parse(raw);
          if (typeof data.sfxEnabled === 'boolean') this.sfxEnabled = data.sfxEnabled;
          if (typeof data.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, data.sfxVolume / 100));
        }
      } catch { /* ignore */ }
    }
    if (this.masterGain && this.ctx) {
      const target = this.sfxEnabled ? this.sfxVolume * 0.86 : 0.0001;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.syncSettings();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      // 电影母带防削波动态压缩器（保住 60km 级超级主炮极低频冲击力而不爆音！）
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -13;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4.8;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.20;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.sfxEnabled ? this.sfxVolume * 0.86 : 0.0001;

      // 2.6 秒巨构太空金属大厅卷积混响（赋予机械锁止、高压电弧与水晶偏折震撼空间纵深！）
      this.reverbConvolver = this.ctx.createConvolver();
      this.reverbConvolver.buffer = this.buildSpaceReverbIR(this.ctx, 2.5, 2.8);
      this.reverbReturn = this.ctx.createGain();
      this.reverbReturn.gain.value = 0.28;

      this.reverbConvolver.connect(this.reverbReturn);
      this.reverbReturn.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.whiteBuf = this.buildNoiseBuffer(this.ctx, 3.0, false);
      this.pinkBuf = this.buildNoiseBuffer(this.ctx, 3.0, true);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildSpaceReverbIR(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const raw = (Math.random() * 2 - 1) * env;
        lp = lp * 0.62 + raw * 0.38;
        data[i] = lp * 0.65;
      }
    }
    return buf;
  }

  private buildNoiseBuffer(ctx: AudioContext, durationSec: number, pink: boolean): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      if (!pink) {
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } else {
        // Paul Kellet 精炼粉噪滤波器（厚重深沉，专为巨炮轰鸣与液态金属奔涌而生！）
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.12;
          b6 = w * 0.115926;
        }
      }
    }
    return buf;
  }

  private createSession(weapon: SuperweaponId): { ctx: AudioContext; session: ActiveSession; t0: number } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return null;
    this.stopAll(0.08);

    const gain = ctx.createGain();
    gain.gain.value = 1.0;
    gain.connect(this.compressor);
    if (this.reverbConvolver) gain.connect(this.reverbConvolver);

    const session: ActiveSession = {
      id: ++this.sessionSeq,
      weapon,
      gain,
      nodes: [gain],
      timers: [],
    };
    this.activeSession = session;
    return { ctx, session, t0: ctx.currentTime + 0.03 };
  }

  /** 立即平滑停止当前播放的全部超级武器音效，零僵尸振荡器残留 */
  public stopAll(fadeSec = 0.16): void {
    const s = this.activeSession;
    if (!s) return;
    this.activeSession = null;
    for (const tid of s.timers) window.clearTimeout(tid);
    s.timers = [];

    if (this.ctx) {
      const now = this.ctx.currentTime;
      try {
        s.gain.gain.cancelScheduledValues(now);
        s.gain.gain.setValueAtTime(Math.max(0.0001, s.gain.gain.value), now);
        s.gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      } catch { /* ignore */ }
      const nodesToStop = [...s.nodes];
      window.setTimeout(() => {
        for (const n of nodesToStop) {
          try {
            if ('stop' in n && typeof (n as AudioScheduledSourceNode).stop === 'function') {
              (n as AudioScheduledSourceNode).stop();
            }
          } catch { /* ignore */ }
          try { n.disconnect(); } catch { /* ignore */ }
        }
      }, Math.ceil((fadeSec + 0.08) * 1000));
    }
  }

  public getActiveWeapon(): SuperweaponId | null {
    return this.activeSession?.weapon ?? null;
  }

  // ── 通用基础声学原语（全部支持立体声声像与平滑包络） ──

  private connectWithPan(ctx: AudioContext, s: ActiveSession, src: AudioNode, panVal: number): void {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, panVal));
      src.connect(p);
      p.connect(s.gain);
      s.nodes.push(p);
    } else {
      src.connect(s.gain);
    }
  }

  /** 高压电弧劈裂声（「电光缭绕」核心声学原语：尖锐瞬态 + 高通高频嘶裂 + 轻微随机电浆谐波） */
  private scheduleElectricCrack(
    ctx: AudioContext,
    s: ActiveSession,
    when: number,
    dur: number,
    vol: number,
    pan: number,
    pitchMul = 1.0,
  ): void {
    if (!this.whiteBuf) return;
    const ns = ctx.createBufferSource();
    ns.buffer = this.whiteBuf;
    ns.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((2400 + Math.random() * 2600) * pitchMul, when);
    bp.frequency.exponentialRampToValueAtTime((950 + Math.random() * 900) * pitchMul, when + dur);
    bp.Q.value = 3.2;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.006);
    g.gain.exponentialRampToValueAtTime(vol * 0.22, when + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    ns.connect(bp);
    bp.connect(hp);
    hp.connect(g);
    this.connectWithPan(ctx, s, g, pan);

    // 叠一抹尖锐锯齿高压火花声
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime((620 + Math.random() * 640) * pitchMul, when);
    osc.frequency.exponentialRampToValueAtTime((160 + Math.random() * 140) * pitchMul, when + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, when);
    og.gain.linearRampToValueAtTime(vol * 0.24, when + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(og);
    this.connectWithPan(ctx, s, og, pan);

    ns.start(when, Math.random() * 2.0, dur + 0.02);
    osc.start(when);
    osc.stop(when + dur + 0.02);
    s.nodes.push(ns, bp, hp, g, osc, og);
  }

  /** 重型装甲机械锁止/棘轮金属撞击声 */
  private scheduleMechClunk(
    ctx: AudioContext,
    s: ActiveSession,
    when: number,
    baseHz: number,
    vol: number,
    pan: number,
  ): void {
    // 1) 低频液压实心撞击
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(baseHz * 1.45, when);
    sub.frequency.exponentialRampToValueAtTime(Math.max(26, baseHz * 0.48), when + 0.22);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, when);
    sg.gain.linearRampToValueAtTime(vol * 0.9, when + 0.008);
    sg.gain.exponentialRampToValueAtTime(0.0001, when + 0.28);
    sub.connect(sg);
    this.connectWithPan(ctx, s, sg, pan);
    sub.start(when);
    sub.stop(when + 0.30);

    // 2) 非谐波重钢共鸣（1.0 : 2.76 : 4.18 真实重金属板敲击泛音！）
    for (const ratio of [2.76, 4.18]) {
      const m = ctx.createOscillator();
      m.type = 'square';
      m.frequency.setValueAtTime(baseHz * ratio, when);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = baseHz * ratio;
      bp.Q.value = 6.5;
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(0.0001, when);
      mg.gain.linearRampToValueAtTime(vol * 0.24, when + 0.004);
      mg.gain.exponentialRampToValueAtTime(0.0001, when + 0.16);
      m.connect(bp);
      bp.connect(mg);
      this.connectWithPan(ctx, s, mg, pan);
      m.start(when);
      m.stop(when + 0.18);
      s.nodes.push(m, bp, mg);
    }
    s.nodes.push(sub, sg);
  }

  /** 地震级主炮开火瞬间低频爆裂冲量 */
  private scheduleSeismicBoom(ctx: AudioContext, s: ActiveSession, when: number, startHz: number, endHz: number, dur: number, vol: number): void {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(startHz, when);
    sub.frequency.exponentialRampToValueAtTime(endHz, when + dur * 0.72);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.42, when + dur * 0.38);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    sub.connect(g);
    g.connect(s.gain);
    sub.start(when);
    sub.stop(when + dur + 0.04);
    s.nodes.push(sub, g);

    // 瞬态宽频冲击爆音
    if (this.pinkBuf) {
      const ns = ctx.createBufferSource();
      ns.buffer = this.pinkBuf;
      ns.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, when);
      lp.frequency.exponentialRampToValueAtTime(180, when + dur);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, when);
      ng.gain.linearRampToValueAtTime(vol * 0.85, when + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      ns.connect(lp);
      lp.connect(ng);
      ng.connect(s.gain);
      ns.start(when, 0.2, dur + 0.04);
      s.nodes.push(ns, lp, ng);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. 伊谢尔伦要塞「雷神之锤（Thor Hammer · 22.8 秒完整电影级全流程音效）」
  // ═══════════════════════════════════════════════════════════════════════════
  public playThorHammerSequence(): void {
    const created = this.createSession('thor');
    if (!created) return;
    const { ctx, session: s, t0 } = created;

    // ── [0.0..15.1s] 深渊黑曜液态水银主反应炉底层巨构低鸣（34Hz -> 108Hz 逐段攀升！） ──
    const subA = ctx.createOscillator();
    const subB = ctx.createOscillator();
    subA.type = 'sawtooth';
    subB.type = 'triangle';
    subA.frequency.setValueAtTime(34, t0);
    subA.frequency.linearRampToValueAtTime(48, t0 + 4.6);
    subA.frequency.linearRampToValueAtTime(72, t0 + 8.6);
    subA.frequency.exponentialRampToValueAtTime(118, t0 + 14.65);
    subA.frequency.exponentialRampToValueAtTime(32, t0 + 15.16); // 0.55s 窒息坍缩骤降！

    subB.frequency.setValueAtTime(51, t0);
    subB.frequency.linearRampToValueAtTime(72, t0 + 4.6);
    subB.frequency.linearRampToValueAtTime(108, t0 + 8.6);
    subB.frequency.exponentialRampToValueAtTime(176, t0 + 14.65);
    subB.frequency.exponentialRampToValueAtTime(44, t0 + 15.16);

    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(95, t0);
    subLp.frequency.linearRampToValueAtTime(220, t0 + 4.6);
    subLp.frequency.linearRampToValueAtTime(520, t0 + 13.0);
    subLp.frequency.exponentialRampToValueAtTime(1400, t0 + 14.65);
    subLp.frequency.exponentialRampToValueAtTime(85, t0 + 15.16);
    subLp.Q.value = 3.5;

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, t0);
    subGain.gain.linearRampToValueAtTime(0.24, t0 + 1.4);
    subGain.gain.linearRampToValueAtTime(0.32, t0 + 8.6);
    subGain.gain.linearRampToValueAtTime(0.42, t0 + 14.60);
    subGain.gain.exponentialRampToValueAtTime(0.015, t0 + 15.16); // 发射前瞬间寂静屏息！
    subGain.gain.linearRampToValueAtTime(0.0001, t0 + 15.22);

    subA.connect(subLp);
    subB.connect(subLp);
    subLp.connect(subGain);
    subGain.connect(s.gain);
    subA.start(t0); subA.stop(t0 + 15.25);
    subB.start(t0); subB.stop(t0 + 15.25);
    s.nodes.push(subA, subB, subLp, subGain);

    // ── [1.4..4.6s] 阶段 1：液态水银粘稠翻涌 + 8 座收敛塔错落冲破液面并重甲锁止！ ──
    if (this.pinkBuf) {
      const liq = ctx.createBufferSource();
      liq.buffer = this.pinkBuf;
      liq.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(160, t0 + 1.4);
      bp.frequency.exponentialRampToValueAtTime(580, t0 + 3.0);
      bp.frequency.exponentialRampToValueAtTime(220, t0 + 4.6);
      bp.Q.value = 2.4;
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0.0001, t0 + 1.35);
      lg.gain.linearRampToValueAtTime(0.26, t0 + 2.4);
      lg.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.8);
      liq.connect(bp); bp.connect(lg); lg.connect(s.gain);
      liq.start(t0 + 1.35, 0.1, 3.5);
      s.nodes.push(liq, bp, lg);
    }
    for (let i = 0; i < 8; i++) {
      const when = t0 + 1.65 + i * 0.34;
      const pan = Math.sin((i / 8) * Math.PI * 2) * 0.65;
      this.scheduleMechClunk(ctx, s, when, 84 + (i % 3) * 14, 0.22, pan);
    }

    // ── [4.6..8.6s] 阶段 2：环塔高压电弧试燃 -> 共振锁定（密集跳动高压电弧） ──
    for (let i = 0; i < 20; i++) {
      const u = i / 20;
      const when = t0 + 4.65 + u * 3.85 + Math.random() * 0.08;
      const pan = Math.cos(u * Math.PI * 5) * 0.72;
      this.scheduleElectricCrack(ctx, s, when, 0.11 + Math.random() * 0.14, 0.12 + u * 0.16, pan, 0.9 + u * 0.35);
    }

    // ── [8.6..15.15s] 阶段 3~4：8 路电磁粒子流向心收敛旋涡啸叫 + 0.55s 窒息坍缩 ──
    const swirlA = ctx.createOscillator();
    const swirlB = ctx.createOscillator();
    swirlA.type = 'sine';
    swirlB.type = 'triangle';
    swirlA.frequency.setValueAtTime(175, t0 + 8.6);
    swirlA.frequency.exponentialRampToValueAtTime(640, t0 + 14.65);
    swirlA.frequency.exponentialRampToValueAtTime(92, t0 + 15.15);
    swirlB.frequency.setValueAtTime(263, t0 + 8.6);
    swirlB.frequency.exponentialRampToValueAtTime(965, t0 + 14.65);
    swirlB.frequency.exponentialRampToValueAtTime(140, t0 + 15.15);

    const swGain = ctx.createGain();
    swGain.gain.setValueAtTime(0.0001, t0 + 8.55);
    swGain.gain.linearRampToValueAtTime(0.18, t0 + 10.6);
    swGain.gain.linearRampToValueAtTime(0.32, t0 + 14.62);
    swGain.gain.exponentialRampToValueAtTime(0.008, t0 + 15.15);

    swirlA.connect(swGain);
    swirlB.connect(swGain);
    swGain.connect(s.gain);
    swirlA.start(t0 + 8.55); swirlA.stop(t0 + 15.20);
    swirlB.start(t0 + 8.55); swirlB.stop(t0 + 15.20);
    s.nodes.push(swirlA, swirlB, swGain);

    // 阶段 3~4 持续加密的高压电弧汇聚声
    for (let i = 0; i < 24; i++) {
      const u = i / 24;
      const when = t0 + 8.8 + u * 5.7;
      const pan = Math.sin(i * 1.9) * (0.65 * (1 - u * 0.7));
      this.scheduleElectricCrack(ctx, s, when, 0.09 + Math.random() * 0.12, 0.16 + u * 0.18, pan, 1.0 + u * 0.55);
    }

    // ── [15.20..19.40s] 阶段 5：⚡ 雷神之锤主炮全功率轰击（地震级爆响 + 粒子洪流 + 狂暴电光缭绕！） ──
    const fireT = t0 + 15.20;
    const fireDur = 4.20;
    this.scheduleSeismicBoom(ctx, s, fireT, 145, 25, 1.35, 0.82);

    // 洪流主体：双饱和低频嘶吼 + 宏阔粉噪等离子激流 + 谐波冷蓝金属共振
    const beamOsc1 = ctx.createOscillator();
    const beamOsc2 = ctx.createOscillator();
    beamOsc1.type = 'sawtooth';
    beamOsc2.type = 'sawtooth';
    beamOsc1.frequency.setValueAtTime(52, fireT);
    beamOsc1.frequency.linearRampToValueAtTime(44, fireT + fireDur);
    beamOsc2.frequency.setValueAtTime(78.5, fireT);
    beamOsc2.frequency.linearRampToValueAtTime(66.0, fireT + fireDur);

    const beamLp = ctx.createBiquadFilter();
    beamLp.type = 'lowpass';
    beamLp.frequency.setValueAtTime(980, fireT);
    beamLp.frequency.exponentialRampToValueAtTime(340, fireT + fireDur);

    const beamGain = ctx.createGain();
    beamGain.gain.setValueAtTime(0.0001, fireT);
    beamGain.gain.linearRampToValueAtTime(0.38, fireT + 0.06);
    beamGain.gain.setValueAtTime(0.35, fireT + fireDur * 0.78);
    beamGain.gain.exponentialRampToValueAtTime(0.0001, fireT + fireDur + 0.15);

    beamOsc1.connect(beamLp);
    beamOsc2.connect(beamLp);
    beamLp.connect(beamGain);
    beamGain.connect(s.gain);
    beamOsc1.start(fireT); beamOsc1.stop(fireT + fireDur + 0.2);
    beamOsc2.start(fireT); beamOsc2.stop(fireT + fireDur + 0.2);
    s.nodes.push(beamOsc1, beamOsc2, beamLp, beamGain);

    if (this.pinkBuf) {
      const roar = ctx.createBufferSource();
      roar.buffer = this.pinkBuf;
      roar.loop = true;
      const rBp = ctx.createBiquadFilter();
      rBp.type = 'bandpass';
      rBp.frequency.setValueAtTime(640, fireT);
      rBp.frequency.exponentialRampToValueAtTime(260, fireT + fireDur);
      rBp.Q.value = 0.85;
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.0001, fireT);
      rGain.gain.linearRampToValueAtTime(0.54, fireT + 0.05);
      rGain.gain.setValueAtTime(0.46, fireT + fireDur * 0.76);
      rGain.gain.exponentialRampToValueAtTime(0.0001, fireT + fireDur + 0.2);
      roar.connect(rBp); rBp.connect(rGain); rGain.connect(s.gain);
      roar.start(fireT, 0.4, fireDur + 0.25);
      s.nodes.push(roar, rBp, rGain);
    }

    // 沿 60km 光柱全长狂暴跃动的「电光缭绕」高压闪电鞭声！
    for (let i = 0; i < 28; i++) {
      const u = i / 28;
      const when = fireT + 0.04 + u * (fireDur - 0.35) + Math.random() * 0.08;
      const pan = -0.85 + Math.random() * 1.1; // 偏向左侧光柱射界！
      this.scheduleElectricCrack(ctx, s, when, 0.10 + Math.random() * 0.16, 0.28 * (1 - u * 0.35), pan, 1.15);
    }

    // ── [19.40..22.80s] 阶段 6：热能蒸汽排热嘶鸣 + 8 座收敛塔重沉入液态水银 ──
    const coolT = t0 + 19.40;
    if (this.whiteBuf) {
      const steam = ctx.createBufferSource();
      steam.buffer = this.whiteBuf;
      steam.loop = true;
      const sBp = ctx.createBiquadFilter();
      sBp.type = 'bandpass';
      sBp.frequency.setValueAtTime(1150, coolT);
      sBp.frequency.exponentialRampToValueAtTime(280, coolT + 3.0);
      sBp.Q.value = 1.6;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, coolT);
      sg.gain.linearRampToValueAtTime(0.20, coolT + 0.25);
      sg.gain.exponentialRampToValueAtTime(0.0001, coolT + 3.2);
      steam.connect(sBp); sBp.connect(sg); sg.connect(s.gain);
      steam.start(coolT, 0.7, 3.3);
      s.nodes.push(steam, sBp, sg);
    }
    const downOsc = ctx.createOscillator();
    downOsc.type = 'triangle';
    downOsc.frequency.setValueAtTime(240, coolT);
    downOsc.frequency.exponentialRampToValueAtTime(34, coolT + 2.8);
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.18, coolT);
    dg.gain.exponentialRampToValueAtTime(0.0001, coolT + 3.0);
    downOsc.connect(dg); dg.connect(s.gain);
    downOsc.start(coolT); downOsc.stop(coolT + 3.1);
    s.nodes.push(downOsc, dg);

    for (let i = 0; i < 4; i++) {
      this.scheduleMechClunk(ctx, s, coolT + 1.1 + i * 0.45, 68 - i * 5, 0.14, (i - 1.5) * 0.35);
    }

    s.timers.push(window.setTimeout(() => {
      if (this.activeSession?.id === s.id) this.stopAll(0.15);
    }, 23300));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. 秃鹰之城「秃鹰之钩（Geierklaue · 100埃 740兆瓦超X光炮 · 20.0 秒全流程）」
  // ═══════════════════════════════════════════════════════════════════════════
  public playGeierklaueSequence(): void {
    const created = this.createSession('geierklaue');
    if (!created) return;
    const { ctx, session: s, t0 } = created;

    // ── [0.0..3.2s] 阶段 1：6 瓣重装炮膛光圈齿轮棘轮旋开 + 100 埃晶体预热 ──
    const gearOsc = ctx.createOscillator();
    gearOsc.type = 'sawtooth';
    gearOsc.frequency.setValueAtTime(62, t0);
    gearOsc.frequency.linearRampToValueAtTime(98, t0 + 2.7);
    gearOsc.frequency.linearRampToValueAtTime(54, t0 + 3.1);
    const gearLp = ctx.createBiquadFilter();
    gearLp.type = 'lowpass';
    gearLp.frequency.value = 260;
    const gearG = ctx.createGain();
    gearG.gain.setValueAtTime(0.0001, t0);
    gearG.gain.linearRampToValueAtTime(0.22, t0 + 0.35);
    gearG.gain.setValueAtTime(0.20, t0 + 2.65);
    gearG.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.15);
    gearOsc.connect(gearLp); gearLp.connect(gearG); gearG.connect(s.gain);
    gearOsc.start(t0); gearOsc.stop(t0 + 3.2);
    s.nodes.push(gearOsc, gearLp, gearG);

    // 6 声利落重装光圈叶片解锁棘轮咔哒 + 终点重锁音！
    for (let i = 0; i < 6; i++) {
      this.scheduleMechClunk(ctx, s, t0 + 0.32 + i * 0.44, 130 + i * 16, 0.22, (i - 2.5) * 0.22);
    }
    this.scheduleMechClunk(ctx, s, t0 + 2.98, 76, 0.34, 0);

    // ── [3.2..10.2s] 阶段 2~3：陀螺磁约束旋转环嗡鸣（带加速脉冲调制）+ 740MW 电弧密集劈裂汇聚 ──
    const ringCar = ctx.createOscillator();
    const ringHarm = ctx.createOscillator();
    ringCar.type = 'triangle';
    ringHarm.type = 'sine';
    ringCar.frequency.setValueAtTime(190, t0 + 3.0);
    ringCar.frequency.exponentialRampToValueAtTime(520, t0 + 10.2);
    ringHarm.frequency.setValueAtTime(382, t0 + 3.0);
    ringHarm.frequency.exponentialRampToValueAtTime(1048, t0 + 10.2);

    // 模拟炮口磁约束环高速旋转的脉冲颤音（LFO 频率从 2.4Hz 加速至 9.5Hz！）
    const spinLfo = ctx.createOscillator();
    spinLfo.type = 'sine';
    spinLfo.frequency.setValueAtTime(2.4, t0 + 3.2);
    spinLfo.frequency.exponentialRampToValueAtTime(9.5, t0 + 10.2);
    const spinDepth = ctx.createGain();
    spinDepth.gain.value = 0.085;

    const ringGain = ctx.createGain();
    ringGain.gain.setValueAtTime(0.0001, t0 + 3.0);
    ringGain.gain.linearRampToValueAtTime(0.20, t0 + 4.4);
    ringGain.gain.linearRampToValueAtTime(0.32, t0 + 10.1);
    ringGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 10.45);

    spinLfo.connect(spinDepth);
    spinDepth.connect(ringGain.gain);
    ringCar.connect(ringGain);
    ringHarm.connect(ringGain);
    ringGain.connect(s.gain);
    ringCar.start(t0 + 3.0); ringCar.stop(t0 + 10.5);
    ringHarm.start(t0 + 3.0); ringHarm.stop(t0 + 10.5);
    spinLfo.start(t0 + 3.2); spinLfo.stop(t0 + 10.5);
    s.nodes.push(ringCar, ringHarm, spinLfo, spinDepth, ringGain);

    // 740MW 高压电弧加速劈裂（阶段 2 零星激发 -> 阶段 3 狂暴向心汇聚！）
    for (let i = 0; i < 32; i++) {
      const u = i / 32;
      const when = t0 + 3.9 + Math.pow(u, 0.85) * 6.2;
      const pan = Math.sin(i * 2.3) * 0.55;
      this.scheduleElectricCrack(ctx, s, when, 0.08 + Math.random() * 0.11, 0.10 + u * 0.24, pan, 1.1 + u * 0.45);
    }

    // ── [10.2..12.6s] 阶段 4：100 埃超 X 光先导细束瞬间穿刺锁定（高频晶体激光啸鸣！） ──
    const needleT = t0 + 10.20;
    this.scheduleElectricCrack(ctx, s, needleT, 0.18, 0.38, -0.35, 1.65);

    const nCar = ctx.createOscillator();
    const nMod = ctx.createOscillator();
    const nModG = ctx.createGain();
    nCar.type = 'sine';
    nCar.frequency.setValueAtTime(1420, needleT);
    nCar.frequency.exponentialRampToValueAtTime(2180, needleT + 2.35);
    nMod.type = 'sine';
    nMod.frequency.setValueAtTime(340, needleT);
    nMod.frequency.linearRampToValueAtTime(620, needleT + 2.35);
    nModG.gain.value = 180;
    nMod.connect(nModG);
    nModG.connect(nCar.frequency);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, needleT);
    nGain.gain.linearRampToValueAtTime(0.24, needleT + 0.06);
    nGain.gain.setValueAtTime(0.26, needleT + 2.15);
    nGain.gain.exponentialRampToValueAtTime(0.0001, needleT + 2.42);
    nCar.connect(nGain);
    this.connectWithPan(ctx, s, nGain, -0.25);
    nCar.start(needleT); nCar.stop(needleT + 2.45);
    nMod.start(needleT); nMod.stop(needleT + 2.45);
    s.nodes.push(nCar, nMod, nModG, nGain);

    for (let i = 0; i < 8; i++) {
      this.scheduleElectricCrack(ctx, s, needleT + 0.15 + i * 0.28, 0.10, 0.16, -0.45, 1.45);
    }

    // ── [12.6..17.6s] 阶段 5：⚡ 秃鹰之钩 · 740 兆瓦超 X 光全功率轰击 + 电光缭绕！ ──
    const fireT = t0 + 12.60;
    const fireDur = 5.0;
    this.scheduleSeismicBoom(ctx, s, fireT, 165, 29, 1.15, 0.78);
    // 尖锐超 X 光高频爆裂穿刺音头
    this.scheduleElectricCrack(ctx, s, fireT, 0.26, 0.52, -0.25, 1.85);

    // 区别于雷神之锤的独特声色：深沉要塞低频 + 灼烈高频 FM 超 X 光辐射啸鸣！
    const xSub = ctx.createOscillator();
    xSub.type = 'sawtooth';
    xSub.frequency.setValueAtTime(56, fireT);
    xSub.frequency.linearRampToValueAtTime(48, fireT + fireDur);
    const xSubLp = ctx.createBiquadFilter();
    xSubLp.type = 'lowpass';
    xSubLp.frequency.value = 380;
    const xSubG = ctx.createGain();
    xSubG.gain.setValueAtTime(0.0001, fireT);
    xSubG.gain.linearRampToValueAtTime(0.36, fireT + 0.05);
    xSubG.gain.setValueAtTime(0.32, fireT + fireDur * 0.80);
    xSubG.gain.exponentialRampToValueAtTime(0.0001, fireT + fireDur + 0.12);
    xSub.connect(xSubLp); xSubLp.connect(xSubG); xSubG.connect(s.gain);
    xSub.start(fireT); xSub.stop(fireT + fireDur + 0.16);
    s.nodes.push(xSub, xSubLp, xSubG);

    const xBeamCar = ctx.createOscillator();
    const xBeamMod = ctx.createOscillator();
    const xBeamModG = ctx.createGain();
    xBeamCar.type = 'sawtooth';
    xBeamCar.frequency.setValueAtTime(520, fireT);
    xBeamCar.frequency.linearRampToValueAtTime(380, fireT + fireDur);
    xBeamMod.type = 'sine';
    xBeamMod.frequency.value = 132;
    xBeamModG.gain.value = 95;
    xBeamMod.connect(xBeamModG);
    xBeamModG.connect(xBeamCar.frequency);

    const xBp = ctx.createBiquadFilter();
    xBp.type = 'bandpass';
    xBp.frequency.setValueAtTime(1150, fireT);
    xBp.frequency.exponentialRampToValueAtTime(520, fireT + fireDur);
    xBp.Q.value = 1.4;
    const xBg = ctx.createGain();
    xBg.gain.setValueAtTime(0.0001, fireT);
    xBg.gain.linearRampToValueAtTime(0.24, fireT + 0.05);
    xBg.gain.setValueAtTime(0.20, fireT + fireDur * 0.80);
    xBg.gain.exponentialRampToValueAtTime(0.0001, fireT + fireDur + 0.12);
    xBeamCar.connect(xBp); xBp.connect(xBg);
    this.connectWithPan(ctx, s, xBg, -0.35);
    xBeamCar.start(fireT); xBeamCar.stop(fireT + fireDur + 0.16);
    xBeamMod.start(fireT); xBeamMod.stop(fireT + fireDur + 0.16);
    s.nodes.push(xBeamCar, xBeamMod, xBeamModG, xBp, xBg);

    if (this.pinkBuf) {
      const roar = ctx.createBufferSource();
      roar.buffer = this.pinkBuf;
      roar.loop = true;
      const rBp = ctx.createBiquadFilter();
      rBp.type = 'bandpass';
      rBp.frequency.setValueAtTime(920, fireT);
      rBp.frequency.exponentialRampToValueAtTime(360, fireT + fireDur);
      rBp.Q.value = 0.9;
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, fireT);
      rg.gain.linearRampToValueAtTime(0.42, fireT + 0.04);
      rg.gain.setValueAtTime(0.36, fireT + fireDur * 0.82);
      rg.gain.exponentialRampToValueAtTime(0.0001, fireT + fireDur + 0.15);
      roar.connect(rBp); rBp.connect(rg);
      this.connectWithPan(ctx, s, rg, -0.30);
      roar.start(fireT, 0.9, fireDur + 0.2);
      s.nodes.push(roar, rBp, rg);
    }

    // 主炮全长狂暴「电光缭绕」高压电弧劈裂！
    for (let i = 0; i < 32; i++) {
      const u = i / 32;
      const when = fireT + 0.05 + u * (fireDur - 0.35) + Math.random() * 0.07;
      const pan = -0.82 + Math.random() * 0.95;
      this.scheduleElectricCrack(ctx, s, when, 0.09 + Math.random() * 0.14, 0.26 * (1 - u * 0.35), pan, 1.32);
    }

    // ── [17.6..20.0s] 阶段 6：加速器降频排热 + 6 瓣光圈重新闭合重锁！ ──
    const coolT = t0 + 17.60;
    const coolOsc = ctx.createOscillator();
    coolOsc.type = 'triangle';
    coolOsc.frequency.setValueAtTime(420, coolT);
    coolOsc.frequency.exponentialRampToValueAtTime(52, coolT + 2.0);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.18, coolT);
    cg.gain.exponentialRampToValueAtTime(0.0001, coolT + 2.15);
    coolOsc.connect(cg); cg.connect(s.gain);
    coolOsc.start(coolT); coolOsc.stop(coolT + 2.2);
    s.nodes.push(coolOsc, cg);

    for (let i = 0; i < 4; i++) {
      this.scheduleMechClunk(ctx, s, coolT + 0.55 + i * 0.36, 150 - i * 18, 0.18, (1.5 - i) * 0.2);
    }

    s.timers.push(window.setTimeout(() => {
      if (this.activeSession?.id === s.id) this.stopAll(0.15);
    }, 20500));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. 海尼森「女神的首饰（Artemis Necklace · 12 联迎击卫星 · 22.8 秒全流程）」
  // ═══════════════════════════════════════════════════════════════════════════
  public playArtemisNecklaceSequence(): void {
    const created = this.createSession('artemis');
    if (!created) return;
    const { ctx, session: s, t0 } = created;

    // ── [0.0..4.2s] 阶段 1：敌方密集激光来袭 -> 撞击镜面力场发出空灵清脆水晶谐波偏折！ ──
    for (let i = 0; i < 16; i++) {
      const when = t0 + 0.12 + i * 0.22 + Math.random() * 0.06;
      const pan = 0.65 - (i % 5) * 0.22;

      // 来袭敌方激光尖啸（高频骤降）
      const inc = ctx.createOscillator();
      inc.type = 'sawtooth';
      inc.frequency.setValueAtTime(1450 + Math.random() * 520, when);
      inc.frequency.exponentialRampToValueAtTime(340, when + 0.11);
      const ig = ctx.createGain();
      ig.gain.setValueAtTime(0.0001, when);
      ig.gain.linearRampToValueAtTime(0.12, when + 0.01);
      ig.gain.exponentialRampToValueAtTime(0.0001, when + 0.12);
      inc.connect(ig);
      this.connectWithPan(ctx, s, ig, pan);
      inc.start(when); inc.stop(when + 0.13);

      // 撞击镜面护盾后的清澈玻璃水晶偏折泛音（高贵又冰冷！）
      const hitT = when + 0.055;
      const chime = ctx.createOscillator();
      chime.type = 'sine';
      const chimeHz = 1680 + (i % 6) * 260 + Math.random() * 120;
      chime.frequency.setValueAtTime(chimeHz, hitT);
      chime.frequency.exponentialRampToValueAtTime(chimeHz * 1.18, hitT + 0.28);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, hitT);
      cg.gain.linearRampToValueAtTime(0.14, hitT + 0.012);
      cg.gain.exponentialRampToValueAtTime(0.0001, hitT + 0.34);
      chime.connect(cg);
      this.connectWithPan(ctx, s, cg, pan - 0.35);
      chime.start(hitT); chime.stop(hitT + 0.36);

      s.nodes.push(inc, ig, chime, cg);
    }

    // 镜面护盾柔性能量震颤底衬
    const shieldOsc = ctx.createOscillator();
    shieldOsc.type = 'sine';
    shieldOsc.frequency.setValueAtTime(220, t0);
    shieldOsc.frequency.linearRampToValueAtTime(285, t0 + 4.0);
    const shieldG = ctx.createGain();
    shieldG.gain.setValueAtTime(0.0001, t0);
    shieldG.gain.linearRampToValueAtTime(0.12, t0 + 0.6);
    shieldG.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.3);
    shieldOsc.connect(shieldG); shieldG.connect(s.gain);
    shieldOsc.start(t0); shieldOsc.stop(t0 + 4.35);
    s.nodes.push(shieldOsc, shieldG);

    // ── [4.2..6.8s] 阶段 2：三轴浑天仪精准伺服转向 + 同盟火控高精三连锁定清音！ ──
    const lockT = t0 + 4.20;
    const servo = ctx.createOscillator();
    servo.type = 'triangle';
    servo.frequency.setValueAtTime(260, lockT);
    servo.frequency.exponentialRampToValueAtTime(540, lockT + 1.4);
    servo.frequency.exponentialRampToValueAtTime(340, lockT + 2.5);
    const servoG = ctx.createGain();
    servoG.gain.setValueAtTime(0.0001, lockT);
    servoG.gain.linearRampToValueAtTime(0.16, lockT + 0.25);
    servoG.gain.exponentialRampToValueAtTime(0.0001, lockT + 2.55);
    servo.connect(servoG); servoG.connect(s.gain);
    servo.start(lockT); servo.stop(lockT + 2.6);
    s.nodes.push(servo, servoG);

    // 同盟全自动防卫网清越三连火控锁敌提示音（A5 -> D6 -> A6）
    const lockPings: Array<[number, number]> = [[4.85, 880], [5.45, 1174.66], [6.15, 1760]];
    for (const [off, hz] of lockPings) {
      const pt = t0 + off;
      const pOsc = ctx.createOscillator();
      pOsc.type = 'sine';
      pOsc.frequency.setValueAtTime(hz, pt);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.0001, pt);
      pg.gain.linearRampToValueAtTime(0.16, pt + 0.012);
      pg.gain.exponentialRampToValueAtTime(0.0001, pt + 0.42);
      pOsc.connect(pg); pg.connect(s.gain);
      pOsc.start(pt); pOsc.stop(pt + 0.45);
      s.nodes.push(pOsc, pg);
    }

    // ── [6.8..11.2s] 阶段 3：6 道猩红螺旋引导束水晶谐波缓缓编织延伸！ ──
    const guideT = t0 + 6.80;
    const guideDur = 4.40;
    const chordRatios = [1.0, 1.5, 2.008];
    for (let idx = 0; idx < chordRatios.length; idx++) {
      const r = chordRatios[idx];
      const o = ctx.createOscillator();
      o.type = idx === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(330 * r, guideT);
      o.frequency.exponentialRampToValueAtTime(760 * r, guideT + guideDur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, guideT);
      g.gain.linearRampToValueAtTime(0.12 / (idx + 1) * 1.4, guideT + 0.9);
      g.gain.linearRampToValueAtTime(0.16 / (idx + 1) * 1.4, guideT + guideDur - 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, guideT + guideDur + 0.15);

      // 旋转螺旋立体声摆动
      const panLfo = ctx.createOscillator();
      panLfo.frequency.setValueAtTime(1.8 + idx * 0.7, guideT);
      panLfo.frequency.linearRampToValueAtTime(5.2 + idx * 0.9, guideT + guideDur);
      const panDepth = ctx.createGain();
      panDepth.gain.value = 0.65;
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panLfo.connect(panDepth);
        panDepth.connect(panner.pan);
        o.connect(g); g.connect(panner); panner.connect(s.gain);
        s.nodes.push(panner);
      } else {
        o.connect(g); g.connect(s.gain);
      }
      o.start(guideT); o.stop(guideT + guideDur + 0.2);
      panLfo.start(guideT); panLfo.stop(guideT + guideDur + 0.2);
      s.nodes.push(o, g, panLfo, panDepth);
    }

    // ── [11.2..13.4s] 阶段 4：虹膜点火 + 蓝色等离子前导浪涌高速灌入！ ──
    const preT = t0 + 11.20;
    const preDur = 2.20;
    if (this.pinkBuf) {
      const surge = ctx.createBufferSource();
      surge.buffer = this.pinkBuf;
      surge.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(280, preT);
      bp.frequency.exponentialRampToValueAtTime(2400, preT + preDur);
      bp.Q.value = 2.8;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, preT);
      sg.gain.linearRampToValueAtTime(0.32, preT + preDur * 0.85);
      sg.gain.exponentialRampToValueAtTime(0.0001, preT + preDur + 0.08);
      surge.connect(bp); bp.connect(sg); sg.connect(s.gain);
      surge.start(preT, 0.3, preDur + 0.12);
      s.nodes.push(surge, bp, sg);
    }
    const capRise = ctx.createOscillator();
    capRise.type = 'sawtooth';
    capRise.frequency.setValueAtTime(110, preT);
    capRise.frequency.exponentialRampToValueAtTime(440, preT + preDur);
    const cLp = ctx.createBiquadFilter();
    cLp.type = 'lowpass';
    cLp.frequency.setValueAtTime(320, preT);
    cLp.frequency.exponentialRampToValueAtTime(1800, preT + preDur);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, preT);
    cg.gain.linearRampToValueAtTime(0.24, preT + preDur - 0.1);
    cg.gain.exponentialRampToValueAtTime(0.0001, preT + preDur + 0.06);
    capRise.connect(cLp); cLp.connect(cg); cg.connect(s.gain);
    capRise.start(preT); capRise.stop(preT + preDur + 0.1);
    s.nodes.push(capRise, cLp, cg);

    // ── [13.4..19.6s] 阶段 5：⚡ 球形红蓝冲击光环 + 12 联荷电粒子主炮和声齐射 + 氢爆导弹齐射！ ──
    const fireT = t0 + 13.40;
    const fireDur = 6.20;
    this.scheduleSeismicBoom(ctx, s, fireT, 140, 32, 1.0, 0.68);

    // 4 组错落齐射的 12 联荷电粒子主炮水晶和声齐鸣（精准对齐 fireDelay = 0.0 / 0.1 / 0.2 / 0.3s！）
    const volleyChords = [220, 277.18, 329.63, 440];
    for (let v = 0; v < 4; v++) {
      const vt = fireT + v * 0.10;
      const pan = (v - 1.5) * 0.48;
      // 冲击环清澈爆发音头
      this.scheduleElectricCrack(ctx, s, vt, 0.16, 0.26, pan, 1.35 + v * 0.12);

      const bo = ctx.createOscillator();
      bo.type = 'sawtooth';
      bo.frequency.setValueAtTime(volleyChords[v], vt);
      bo.frequency.linearRampToValueAtTime(volleyChords[v] * 0.94, vt + fireDur - 0.3);
      const blp = ctx.createBiquadFilter();
      blp.type = 'bandpass';
      blp.frequency.setValueAtTime(volleyChords[v] * 2.4, vt);
      blp.Q.value = 1.6;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, vt);
      bg.gain.linearRampToValueAtTime(0.14, vt + 0.06);
      bg.gain.setValueAtTime(0.12, vt + fireDur * 0.80);
      bg.gain.exponentialRampToValueAtTime(0.0001, vt + fireDur);
      bo.connect(blp); blp.connect(bg);
      this.connectWithPan(ctx, s, bg, pan);
      bo.start(vt); bo.stop(vt + fireDur + 0.06);
      s.nodes.push(bo, blp, bg);
    }

    if (this.pinkBuf) {
      const chorusRoar = ctx.createBufferSource();
      chorusRoar.buffer = this.pinkBuf;
      chorusRoar.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, fireT);
      bp.frequency.exponentialRampToValueAtTime(480, fireT + fireDur);
      bp.Q.value = 0.85;
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, fireT);
      rg.gain.linearRampToValueAtTime(0.36, fireT + 0.08);
      rg.gain.setValueAtTime(0.30, fireT + fireDur * 0.82);
      rg.gain.exponentialRampToValueAtTime(0.0001, fireT + fireDur + 0.15);
      chorusRoar.connect(bp); bp.connect(rg); rg.connect(s.gain);
      chorusRoar.start(fireT, 0.5, fireDur + 0.2);
      s.nodes.push(chorusRoar, bp, rg);
    }

    // 精准同步 12 枚雷射氢爆导弹升空尾焰呼啸（14.4s + k * 0.45s）！
    if (this.whiteBuf) {
      for (let k = 0; k < 6; k++) {
        const mt = t0 + 14.40 + k * 0.45;
        const mSrc = ctx.createBufferSource();
        mSrc.buffer = this.whiteBuf;
        mSrc.loop = true;
        const mBp = ctx.createBiquadFilter();
        mBp.type = 'bandpass';
        mBp.frequency.setValueAtTime(2400, mt);
        mBp.frequency.exponentialRampToValueAtTime(520, mt + 0.85);
        mBp.Q.value = 3.6;
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(0.0001, mt);
        mg.gain.linearRampToValueAtTime(0.18, mt + 0.06);
        mg.gain.exponentialRampToValueAtTime(0.0001, mt + 0.90);
        mSrc.connect(mBp); mBp.connect(mg);
        this.connectWithPan(ctx, s, mg, (k % 2 === 0 ? -0.65 : 0.65));
        mSrc.start(mt, k * 0.3, 0.95);
        s.nodes.push(mSrc, mBp, mg);
      }
    }

    // ── [19.6..22.8s] 阶段 6：高贵谐波能量消散 + 三轴炮环优雅减速归位 ──
    const endT = t0 + 19.60;
    const dec = ctx.createOscillator();
    dec.type = 'sine';
    dec.frequency.setValueAtTime(660, endT);
    dec.frequency.exponentialRampToValueAtTime(165, endT + 2.6);
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.14, endT);
    dg.gain.exponentialRampToValueAtTime(0.0001, endT + 2.8);
    dec.connect(dg); dg.connect(s.gain);
    dec.start(endT); dec.stop(endT + 2.9);
    s.nodes.push(dec, dg);

    s.timers.push(window.setTimeout(() => {
      if (this.activeSession?.id === s.id) this.stopAll(0.15);
    }, 23300));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. 战术战场（TacticalV2）伊谢尔伦雷神之锤实时阶段联动接口
  // ═══════════════════════════════════════════════════════════════════════════
  public triggerTacticalThorPhase(phase: 'telegraph' | 'firing' | 'overheat', durationSec: number): void {
    if (phase === 'telegraph') {
      const created = this.createSession('thor');
      if (!created) return;
      const { ctx, session: s, t0 } = created;
      const dur = Math.max(1.5, durationSec);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(42, t0);
      osc.frequency.exponentialRampToValueAtTime(160, t0 + dur * 0.92);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(180, t0);
      lp.frequency.exponentialRampToValueAtTime(1200, t0 + dur * 0.92);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.30, t0 + dur * 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(lp); lp.connect(g); g.connect(s.gain);
      osc.start(t0); osc.stop(t0 + dur + 0.05);
      s.nodes.push(osc, lp, g);

      const cracks = Math.min(18, Math.max(6, Math.floor(dur * 2.5)));
      for (let i = 0; i < cracks; i++) {
        const u = i / cracks;
        this.scheduleElectricCrack(ctx, s, t0 + dur * 0.25 + u * dur * 0.68, 0.11, 0.14 + u * 0.18, Math.sin(i * 1.7) * 0.5, 1.0 + u * 0.4);
      }
    } else if (phase === 'firing') {
      const created = this.createSession('thor');
      if (!created) return;
      const { ctx, session: s, t0 } = created;
      const dur = Math.max(1.5, durationSec);
      this.scheduleSeismicBoom(ctx, s, t0, 145, 26, Math.min(1.3, dur * 0.45), 0.78);
      if (this.pinkBuf) {
        const roar = ctx.createBufferSource();
        roar.buffer = this.pinkBuf;
        roar.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(620, t0);
        bp.frequency.exponentialRampToValueAtTime(260, t0 + dur);
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(0.0001, t0);
        rg.gain.linearRampToValueAtTime(0.46, t0 + 0.05);
        rg.gain.setValueAtTime(0.40, t0 + dur * 0.78);
        rg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.12);
        roar.connect(bp); bp.connect(rg); rg.connect(s.gain);
        roar.start(t0, 0.2, dur + 0.16);
        s.nodes.push(roar, bp, rg);
      }
      const cracks = Math.min(24, Math.max(8, Math.floor(dur * 5)));
      for (let i = 0; i < cracks; i++) {
        this.scheduleElectricCrack(ctx, s, t0 + (i / cracks) * (dur - 0.2), 0.12, 0.24, (Math.random() - 0.5) * 1.2, 1.15);
      }
    } else if (phase === 'overheat') {
      this.stopAll(0.25);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. 杨威利奇策「12 块宇宙推进冰块高速撞击摧毁女神的首饰（22.0 秒电影级音效）」
  // ═══════════════════════════════════════════════════════════════════════════
  public playYangIceAssaultSequence(): void {
    const created = this.createSession('yang_ice');
    if (!created) return;
    const { ctx, session: s, t0 } = created;

    // [0.0..11.8s] 12 块巨型推进冰块亚光速推进器轰鸣 + 多普勒迫近低频压力
    if (this.pinkBuf) {
      const jet = ctx.createBufferSource();
      jet.buffer = this.pinkBuf;
      jet.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(140, t0);
      bp.frequency.exponentialRampToValueAtTime(520, t0 + 5.6);
      bp.frequency.exponentialRampToValueAtTime(1350, t0 + 11.7);
      bp.Q.value = 1.6;
      const jg = ctx.createGain();
      jg.gain.setValueAtTime(0.0001, t0);
      jg.gain.linearRampToValueAtTime(0.32, t0 + 1.2);
      jg.gain.linearRampToValueAtTime(0.42, t0 + 11.4);
      jg.gain.exponentialRampToValueAtTime(0.0001, t0 + 11.85);
      jet.connect(bp); bp.connect(jg); jg.connect(s.gain);
      jet.start(t0); jet.stop(t0 + 11.95);
      s.nodes.push(jet, bp, jg);
    }

    const turbine = ctx.createOscillator();
    turbine.type = 'sawtooth';
    turbine.frequency.setValueAtTime(52, t0);
    turbine.frequency.exponentialRampToValueAtTime(98, t0 + 5.6);
    turbine.frequency.exponentialRampToValueAtTime(240, t0 + 11.65);
    const tLp = ctx.createBiquadFilter();
    tLp.type = 'lowpass';
    tLp.frequency.setValueAtTime(220, t0);
    tLp.frequency.exponentialRampToValueAtTime(1400, t0 + 11.65);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, t0);
    tg.gain.linearRampToValueAtTime(0.18, t0 + 1.8);
    tg.gain.linearRampToValueAtTime(0.28, t0 + 11.5);
    tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 11.80);
    turbine.connect(tLp); tLp.connect(tg); tg.connect(s.gain);
    turbine.start(t0); turbine.stop(t0 + 11.85);
    s.nodes.push(turbine, tLp, tg);

    // [5.5..11.6s] 女神的首饰绝望防空齐射脉冲 + 冰块表面高压水蒸气嘶鸣
    for (let i = 0; i < 16; i++) {
      const when = t0 + 5.6 + i * 0.36;
      const pan = Math.sin(i * 1.9) * 0.72;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1480 - (i % 4) * 160, when);
      osc.frequency.exponentialRampToValueAtTime(320, when + 0.16);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0.0001, when);
      lg.gain.linearRampToValueAtTime(0.14, when + 0.01);
      lg.gain.exponentialRampToValueAtTime(0.0001, when + 0.19);
      osc.connect(lg);
      this.connectWithPan(ctx, s, lg, pan);
      osc.start(when); osc.stop(when + 0.22);
      s.nodes.push(osc, lg);
    }
    if (this.whiteBuf) {
      const steam = ctx.createBufferSource();
      steam.buffer = this.whiteBuf;
      steam.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t0 + 5.6);
      sg.gain.linearRampToValueAtTime(0.14, t0 + 6.6);
      sg.gain.linearRampToValueAtTime(0.22, t0 + 11.4);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 11.85);
      steam.connect(hp); hp.connect(sg); sg.connect(s.gain);
      steam.start(t0 + 5.55); steam.stop(t0 + 11.9);
      s.nodes.push(steam, hp, sg);
    }

    // [11.85..12.65s] ⚡ 12 颗女神的首饰同步链式毁灭大爆炸！
    for (let i = 0; i < 6; i++) {
      const when = t0 + 11.85 + i * 0.115;
      this.scheduleSeismicBoom(ctx, s, when, 165 - i * 10, 22, 1.85, i === 0 ? 0.85 : 0.48);
      this.scheduleElectricCrack(ctx, s, when + 0.03, 0.20, 0.30, (i % 2 === 0 ? -0.65 : 0.65), 0.95);
    }

    // [13.5..19.8s] 残骸轨道低频金属余震与宇宙沉寂淡出
    if (this.pinkBuf) {
      const tail = ctx.createBufferSource();
      tail.buffer = this.pinkBuf;
      tail.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t0 + 12.6);
      lp.frequency.exponentialRampToValueAtTime(90, t0 + 19.5);
      const tg2 = ctx.createGain();
      tg2.gain.setValueAtTime(0.0001, t0 + 12.4);
      tg2.gain.linearRampToValueAtTime(0.26, t0 + 12.9);
      tg2.gain.exponentialRampToValueAtTime(0.0001, t0 + 19.8);
      tail.connect(lp); lp.connect(tg2); tg2.connect(s.gain);
      tail.start(t0 + 12.3); tail.stop(t0 + 20.0);
      s.nodes.push(tail, lp, tg2);
    }
  }
}

export const superweaponAudio = new SuperweaponAudioEngine();
