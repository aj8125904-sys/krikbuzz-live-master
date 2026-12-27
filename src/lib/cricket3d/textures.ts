import * as THREE from 'three';
import { PITCH_META, type PitchType } from './types';

export function createOutfieldTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const cx = 512;
  const cy = 512;

  ctx.fillStyle = '#114521';
  ctx.fillRect(0, 0, 1024, 1024);

  // Concentric circular lawn mowing bands
  for (let r = 508; r > 0; r -= 32) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = Math.floor(r / 32) % 2 === 0 ? '#165a2b' : '#0f411e';
    ctx.fill();
  }

  // Cross-mow stadium sheen stripes
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#86efac' : '#052e16';
    ctx.fillRect(i * (1024 / 28), 0, 1024 / 56, 1024);
  }
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#86efac' : '#052e16';
    ctx.fillRect(0, i * (1024 / 28), 1024, 1024 / 56);
  }

  // Subtle turf grain texture
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    ctx.fillStyle = i % 2 === 0 ? '#2f7a38' : '#072a12';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Inner fielding apron highlight around square
  const sqGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 175);
  sqGrad.addColorStop(0, 'rgba(74, 160, 82, 0.22)');
  sqGrad.addColorStop(1, 'rgba(74, 160, 82, 0)');
  ctx.fillStyle = sqGrad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle outfield boundary cushion border
  ctx.strokeStyle = 'rgba(245, 213, 101, 0.52)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 468, 0, Math.PI * 2);
  ctx.stroke();

  // White boundary rope
  ctx.strokeStyle = 'rgba(255, 253, 245, 0.94)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 456, 0, Math.PI * 2);
  ctx.stroke();

  // 30-yard fielding restriction circle
  ctx.setLineDash([14, 12]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255, 253, 245, 0.82)';
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Close-in 15-yard circle markers
  ctx.setLineDash([4, 14]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 253, 245, 0.35)';
  ctx.beginPath();
  ctx.arc(cx, cy, 115, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPitchTexture(pitchType: PitchType): THREE.CanvasTexture {
  const meta = PITCH_META[pitchType];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#a88a5a');
  grad.addColorStop(0.18, '#b99966');
  grad.addColorStop(0.5, meta.color === '#d4b886' ? '#c6a570' : meta.color);
  grad.addColorStop(0.82, '#b99966');
  grad.addColorStop(1, '#a88a5a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle green grass blades if green pitch
  if (pitchType === 'green') {
    ctx.globalAlpha = 0.25;
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#558b2f' : '#7cb342';
      ctx.fillRect(Math.random() * 512, Math.random() * 1024, 3, 14);
    }
    ctx.globalAlpha = 1;
  }

  // Footmark rough patches at both bowler landing areas
  ctx.fillStyle = 'rgba(92, 64, 36, 0.32)';
  ctx.beginPath();
  ctx.ellipse(256, 150, 96, 54, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(256, 874, 96, 54, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rough spin patch for dusty pitches
  if (pitchType === 'dusty') {
    ctx.fillStyle = 'rgba(110, 74, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(165, 690, 62, 120, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(345, 310, 62, 120, -0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Good-length wear & natural soil cracks
  ctx.strokeStyle = 'rgba(92, 68, 38, 0.26)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 38; i++) {
    const sx = 80 + Math.random() * 352;
    const sy = 160 + Math.random() * 704;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (Math.random() - 0.5) * 44, sy + (Math.random() - 0.5) * 32);
    ctx.stroke();
  }

  // Fine granular noise
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(84, 60, 34, 0.14)' : 'rgba(255, 248, 224, 0.14)';
    ctx.fillRect(Math.random() * 512, Math.random() * 1024, 3, 3);
  }

  // White popping, bowling, and return creases
  ctx.strokeStyle = 'rgba(255, 253, 245, 0.96)';
  ctx.lineWidth = 9;
  // Batter end (bottom = +Z)
  ctx.beginPath();
  ctx.moveTo(14, 840);
  ctx.lineTo(498, 840);
  ctx.moveTo(64, 892);
  ctx.lineTo(448, 892);
  ctx.moveTo(86, 840);
  ctx.lineTo(86, 944);
  ctx.moveTo(426, 840);
  ctx.lineTo(426, 944);
  // Bowler end (top = -Z)
  ctx.moveTo(14, 184);
  ctx.lineTo(498, 184);
  ctx.moveTo(64, 132);
  ctx.lineTo(448, 132);
  ctx.moveTo(86, 184);
  ctx.lineTo(86, 80);
  ctx.moveTo(426, 184);
  ctx.lineTo(426, 80);
  ctx.stroke();

  // Wide guideline marks (outside off & leg)
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 253, 245, 0.85)';
  ctx.beginPath();
  ctx.moveTo(128, 840);
  ctx.lineTo(128, 892);
  ctx.moveTo(384, 840);
  ctx.lineTo(384, 892);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCricketBallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // White T20 leather base with slight shading
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#f8fafc');
  g.addColorStop(0.5, '#e2e8f0');
  g.addColorStop(1, '#f8fafc');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle scuff marks
  ctx.fillStyle = 'rgba(130, 115, 95, 0.16)';
  for (let i = 0; i < 60; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * 512, Math.random() * 256, 3 + Math.random() * 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Prominent stitched crimson & dark-gold seam band across equator
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 118, 512, 20);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(0, 123);
  ctx.lineTo(512, 123);
  ctx.moveTo(0, 133);
  ctx.lineTo(512, 133);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6, 12, 10, 0.58)');
  grad.addColorStop(0.55, 'rgba(6, 12, 10, 0.25)');
  grad.addColorStop(1, 'rgba(6, 12, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPerimeterBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#110D35';
  ctx.fillRect(0, 0, 1024, 128);

  const items = [
    { text: 'KRIKBUZZ LIVE 3D', bg: '#1B1454', fg: '#F5D565' },
    { text: 'WORLD CRICKET ARENA', bg: '#881337', fg: '#FFFDF5' },
    { text: 'MOOD INDIGO CUP', bg: '#1B1454', fg: '#DCF29B' },
    { text: 'LIVE REPLAY & HAWKEYE', bg: '#1E3A8A', fg: '#FFFDF5' },
  ];
  const w = canvas.width / items.length;
  items.forEach((it, idx) => {
    ctx.fillStyle = it.bg;
    ctx.fillRect(idx * w + 4, 10, w - 8, 108);
    ctx.strokeStyle = '#F5D565';
    ctx.lineWidth = 3;
    ctx.strokeRect(idx * w + 4, 10, w - 8, 108);
    ctx.fillStyle = it.fg;
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(it.text, idx * w + w / 2, 64);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

export function drawScoreboardCanvas(
  canvas: HTMLCanvasElement,
  title: string,
  scoreLine: string,
  subLine: string,
  bannerText: string,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#090621';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#1B1454');
  grad.addColorStop(1, '#090621');
  ctx.fillStyle = grad;
  ctx.fillRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.strokeStyle = '#F5D565';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#F5D565';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title.toUpperCase(), canvas.width / 2, 56);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 60px monospace';
  ctx.fillText(scoreLine, canvas.width / 2, 138);

  ctx.fillStyle = '#DCF29B';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(subLine, canvas.width / 2, 194);

  if (bannerText) {
    const isWkt = bannerText.includes('WICKET') || bannerText.includes('OUT');
    ctx.fillStyle = isWkt ? '#E11D48' : '#F5D565';
    ctx.fillRect(40, 222, canvas.width - 80, 48);
    ctx.fillStyle = isWkt ? '#FFFFFF' : '#110D35';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(bannerText.toUpperCase(), canvas.width / 2, 255);
  }
}
