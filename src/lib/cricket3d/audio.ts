export class CricketAudio {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  public play(kind: 'bat_sweet' | 'bat_edge' | 'bounce' | 'bowler_release' | 'wicket' | 'four' | 'six' | 'coin' | 'win') {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'bat_sweet' || kind === 'bat_edge') {
      // Crisp wooden willow crack via noise burst + resonant body
      const bufferSize = Math.floor(ctx.sampleRate * 0.06);
      const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.16));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(kind === 'bat_sweet' ? 1450 : 2400, now);
      filter.Q.setValueAtTime(kind === 'bat_sweet' ? 2.4 : 4.2, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(kind === 'bat_sweet' ? 0.55 : 0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(kind === 'bat_sweet' ? 420 : 720, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.075);
      og.gain.setValueAtTime(kind === 'bat_sweet' ? 0.22 : 0.09, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
      return;
    }

    if (kind === 'bounce') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.07);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
      return;
    }

    if (kind === 'bowler_release') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(130, now + 0.1);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (kind === 'wicket') {
      // Timber rattle + crowd gasp
      [0, 0.055, 0.11].forEach((delay, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(680 - idx * 140, now + delay);
        osc.frequency.exponentialRampToValueAtTime(190, now + delay + 0.06);
        g.gain.setValueAtTime(0.22 - idx * 0.04, now + delay);
        g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.07);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + 0.075);
      });
      this.playCrowdSwell(ctx, now + 0.08, 0.75, 0.16);
      return;
    }

    if (kind === 'four' || kind === 'six' || kind === 'win') {
      this.playCrowdSwell(ctx, now, kind === 'six' ? 1.15 : 0.78, kind === 'six' ? 0.2 : 0.14);
      const notes = kind === 'win' ? [523, 659, 784, 1046] : kind === 'six' ? [392, 523, 659] : [392, 494];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        g.gain.setValueAtTime(0.09, now + i * 0.09);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.24);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.25);
      });
      return;
    }

    if (kind === 'coin') {
      [0, 0.08, 0.16].forEach((delay, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1480 + idx * 280, now + delay);
        g.gain.setValueAtTime(0.08, now + delay);
        g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.16);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + 0.17);
      });
    }
  }

  private playCrowdSwell(ctx: AudioContext, start: number, dur: number, peak: number) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(620, start);
    lp.Q.setValueAtTime(0.8, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(peak, start + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    noise.connect(lp).connect(g).connect(ctx.destination);
    noise.start(start);
  }
}
