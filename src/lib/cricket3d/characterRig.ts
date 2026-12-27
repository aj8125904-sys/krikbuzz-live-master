import * as THREE from 'three';
import type { FootworkMode, UmpireSignal } from './types';

export interface CricketerRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHand: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  batPivot?: THREE.Group;
  shadow: THREE.Mesh;
}

const _sharedMats: {
  boot?: THREE.MeshStandardMaterial;
  sole?: THREE.MeshStandardMaterial;
  pad?: THREE.MeshStandardMaterial;
  padStrap?: THREE.MeshStandardMaterial;
  glove?: THREE.MeshStandardMaterial;
  glovePad?: THREE.MeshStandardMaterial;
  hair?: THREE.MeshStandardMaterial;
  beard?: THREE.MeshStandardMaterial;
  eyeWhite?: THREE.MeshStandardMaterial;
  pupil?: THREE.MeshStandardMaterial;
  sunglasses?: THREE.MeshStandardMaterial;
  visor?: THREE.MeshStandardMaterial;
  willow?: THREE.MeshStandardMaterial;
  batGrip?: THREE.MeshStandardMaterial;
  batSticker?: THREE.MeshStandardMaterial;
  hat?: THREE.MeshStandardMaterial;
  hatBand?: THREE.MeshStandardMaterial;
  collarTrim?: THREE.MeshStandardMaterial;
  shadowGeo?: THREE.PlaneGeometry;
  numberPlaneGeo?: THREE.PlaneGeometry;
} = {};

const _numberMatCache = new Map<number, THREE.MeshBasicMaterial>();

function getJerseyNumberMat(num: number): THREE.MeshBasicMaterial {
  const existing = _numberMatCache.get(num);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(17, 13, 53, 0.85)';
    ctx.strokeText(String(num), 32, 34);
    ctx.fillStyle = '#FFFDF5';
    ctx.fillText(String(num), 32, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  _numberMatCache.set(num, mat);
  return mat;
}

function ensureShared() {
  if (_sharedMats.boot) return _sharedMats;
  _sharedMats.boot = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42, metalness: 0.06 });
  _sharedMats.sole = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.72, metalness: 0.1 });
  _sharedMats.pad = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.34, metalness: 0.05 });
  _sharedMats.padStrap = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 });
  _sharedMats.glove = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 });
  _sharedMats.glovePad = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
  _sharedMats.hair = new THREE.MeshStandardMaterial({ color: '#1a1410', roughness: 0.85 });
  _sharedMats.beard = new THREE.MeshStandardMaterial({ color: '#261d17', roughness: 0.9 });
  _sharedMats.eyeWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25 });
  _sharedMats.pupil = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15 });
  _sharedMats.sunglasses = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.85, roughness: 0.12 });
  _sharedMats.visor = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.86, roughness: 0.18 });
  _sharedMats.willow = new THREE.MeshStandardMaterial({ color: '#e6be82', roughness: 0.54 });
  _sharedMats.batGrip = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88 });
  _sharedMats.batSticker = new THREE.MeshStandardMaterial({ color: '#E11D48', roughness: 0.42 });
  _sharedMats.hat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.74 });
  _sharedMats.hatBand = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });
  _sharedMats.collarTrim = new THREE.MeshStandardMaterial({ color: '#F5D565', roughness: 0.45, metalness: 0.18 });
  _sharedMats.shadowGeo = new THREE.PlaneGeometry(1.18, 1.18);
  _sharedMats.numberPlaneGeo = new THREE.PlaneGeometry(0.24, 0.24);
  return _sharedMats;
}

export function buildCricketerRig(opts: {
  jerseyMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  helmetMat?: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  withBat?: boolean;
  withPads?: boolean;
  withGloves?: boolean;
  isUmpire?: boolean;
  jerseyNumber?: number;
  skinToneIndex?: number;
  withSunglasses?: boolean;
  withBeard?: boolean;
}): CricketerRig {
  const sm = ensureShared();
  const root = new THREE.Group();

  // Contact shadow disc grounded flush on turf (y = 0.032)
  const shadow = new THREE.Mesh(sm.shadowGeo!, opts.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.032;
  root.add(shadow);

  // Hips / pelvis pivot at athletic standing height (0.94m)
  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.08, 4, 10), opts.pantsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(0.82, 1.0, 0.78);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Belt trim
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.162, 0.045, 12),
    sm.padStrap!,
  );
  belt.scale.set(1.06, 1, 0.78);
  belt.position.y = 0.07;
  hips.add(belt);

  // Torso (athletic V-tapered chest + collar + shoulder seams + back jersey number)
  const torso = new THREE.Group();
  torso.position.y = 0.08;
  hips.add(torso);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.162, 0.28, 10), opts.jerseyMat);
  abdomen.scale.set(1.05, 1, 0.72);
  abdomen.position.y = 0.14;
  abdomen.castShadow = true;
  torso.add(abdomen);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.195, 0.3, 12), opts.jerseyMat);
  chest.scale.set(1.14, 1, 0.72);
  chest.position.y = 0.39;
  chest.castShadow = true;
  torso.add(chest);

  // Athletic shoulder bridge cap
  const shoulderCap = new THREE.Mesh(new THREE.CapsuleGeometry(0.116, 0.33, 4, 8), opts.jerseyMat);
  shoulderCap.rotation.z = Math.PI / 2;
  shoulderCap.scale.set(0.95, 1, 0.85);
  shoulderCap.position.y = 0.49;
  torso.add(shoulderCap);

  if (!opts.isUmpire) {
    // Gold jersey collar, diagonal chest trim & back jersey number decal
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.02, 6, 14), sm.collarTrim!);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.56, 0.02);
    torso.add(collar);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.052, 0.02), sm.collarTrim!);
    stripe.position.set(0, 0.39, 0.158);
    torso.add(stripe);

    const sideAccentL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.18), sm.collarTrim!);
    sideAccentL.position.set(-0.205, 0.31, 0);
    const sideAccentR = sideAccentL.clone();
    sideAccentR.position.x = 0.205;
    torso.add(sideAccentL, sideAccentR);

    if (opts.jerseyNumber !== undefined) {
      const backBadge = new THREE.Mesh(sm.numberPlaneGeo!, getJerseyNumberMat(opts.jerseyNumber));
      backBadge.position.set(0, 0.36, -0.172);
      backBadge.rotation.y = Math.PI;
      torso.add(backBadge);
    }
  } else {
    // Umpire jacket placket & radio lapel mic
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.42, 0.02), sm.hatBand!);
    stripe.position.set(0, 0.32, 0.154);
    torso.add(stripe);
  }

  // Neck + Sculpted Head with facial features
  const head = new THREE.Group();
  head.position.set(0, 0.58, 0.015);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.076, 0.12, 8), opts.skinMat);
  neck.position.y = 0.04;
  head.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.138, 12, 10), opts.skinMat);
  skull.scale.set(0.92, 1.08, 0.98);
  skull.position.y = 0.18;
  skull.castShadow = true;
  head.add(skull);

  // Subtle nose & ears so facing direction reads clearly in close-up replays
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.06, 5), opts.skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.172, 0.132);
  head.add(nose);

  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), opts.skinMat);
  earL.scale.set(0.55, 1.15, 0.85);
  earL.position.set(-0.125, 0.178, 0);
  const earR = earL.clone();
  earR.position.x = 0.125;
  head.add(earL, earR);

  // Athletic beard / stubble contour on select players
  if (opts.withBeard) {
    const jawBeard = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 10, 6, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.42),
      sm.beard!,
    );
    jawBeard.scale.set(0.92, 0.95, 0.98);
    jawBeard.position.set(0, 0.165, 0.015);
    head.add(jawBeard);
  }

  // Eyes / sunglasses
  if (opts.withSunglasses && !opts.helmetMat) {
    const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.042, 0.036), sm.sunglasses!);
    glasses.position.set(0, 0.196, 0.12);
    head.add(glasses);
  } else {
    const eyeGeo = new THREE.SphereGeometry(0.014, 6, 6);
    const pupilGeo = new THREE.SphereGeometry(0.008, 6, 6);
    for (const sx of [-0.045, 0.045]) {
      const ew = new THREE.Mesh(eyeGeo, sm.eyeWhite!);
      ew.position.set(sx, 0.198, 0.118);
      const ep = new THREE.Mesh(pupilGeo, sm.pupil!);
      ep.position.set(sx, 0.198, 0.128);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.011, 0.016), sm.hair!);
      brow.position.set(sx, 0.222, 0.118);
      head.add(ew, ep, brow);
    }
  }

  if (opts.helmetMat) {
    // Contoured cricket helmet shell
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.164, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      opts.helmetMat,
    );
    dome.position.set(0, 0.2, -0.006);
    dome.castShadow = true;
    head.add(dome);

    // Front brim peak
    const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.188, 0.026, 12, 1, false, -0.9, 1.8), opts.helmetMat);
    peak.position.set(0, 0.196, 0.048);
    peak.rotation.x = 0.14;
    head.add(peak);

    // Curved steel face-grille visor (2 horizontal bars + chin guard)
    for (const gy of [0.116, 0.15]) {
      const bar = new THREE.Mesh(
        new THREE.TorusGeometry(0.146, 0.009, 5, 12, Math.PI * 0.72),
        sm.visor!,
      );
      bar.rotation.x = Math.PI / 2;
      bar.rotation.z = Math.PI * 0.14;
      bar.position.set(0, gy, 0.032);
      head.add(bar);
    }
    const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.034, 0.042), opts.helmetMat);
    chinGuard.position.set(0, 0.088, 0.146);
    head.add(chinGuard);
  } else if (opts.isUmpire) {
    // Classic wide-brimmed umpire sun hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.3, 0.028, 16), sm.hat!);
    brim.position.y = 0.26;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.162, 0.11, 14), sm.hat!);
    crown.position.y = 0.315;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.022, 14), sm.hatBand!);
    band.position.y = 0.28;
    head.add(brim, crown, band);
  } else {
    // Athletic short hair + team cap
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.144, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      sm.hair!,
    );
    hair.position.set(0, 0.195, -0.012);
    head.add(hair);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42),
      opts.jerseyMat,
    );
    cap.position.set(0, 0.215, -0.005);
    const capPeak = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.125), opts.jerseyMat);
    capPeak.position.set(0, 0.235, 0.142);
    capPeak.rotation.x = 0.18;
    head.add(cap, capPeak);
  }

  // Helper to build articulated arm
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.278, 0.495, 0);
    torso.add(shoulder);

    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.16, 4, 8), opts.jerseyMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    if (!opts.isUmpire) {
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.011, 5, 10), sm.collarTrim!);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.195;
      shoulder.add(cuff);
    }

    const elbow = new THREE.Group();
    elbow.position.y = -0.255;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.19, 4, 8), opts.skinMat);
    forearm.position.y = -0.135;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Group();
    hand.position.y = -0.26;
    elbow.add(hand);

    if (opts.withGloves) {
      // Chunky padded wicketkeeping gloves
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.145, 0.095), sm.glove!);
      glove.position.y = -0.025;
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.022), sm.glovePad!);
      palm.position.set(0, -0.025, 0.048);
      hand.add(glove, palm);
    } else if (opts.withBat) {
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.112, 0.082), sm.glove!);
      glove.position.y = -0.025;
      hand.add(glove);
    } else {
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.048, 6, 6), opts.skinMat);
      palm.scale.set(0.9, 1.15, 0.72);
      hand.add(palm);
    }

    return { shoulder, elbow, hand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Contoured English-willow cricket bat mounted in right hand!
  let batPivot: THREE.Group | undefined;
  if (opts.withBat) {
    batPivot = new THREE.Group();
    batPivot.position.set(0, -0.02, 0.03);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.28, 8), sm.batGrip!);
    handle.position.y = -0.12;
    const bladeMain = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.56, 0.042), sm.willow!);
    bladeMain.position.y = -0.52;
    bladeMain.castShadow = true;
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.038), sm.willow!);
    spine.position.set(0, -0.51, -0.025);
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.04, 0.044), sm.batGrip!);
    toe.position.y = -0.8;
    const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.18, 0.008), sm.batSticker!);
    sticker.position.set(0, -0.46, 0.024);
    batPivot.add(handle, bladeMain, spine, toe, sticker);
    rightArm.hand.add(batPivot);
  }

  // Helper to build articulated leg with optional batting pads & cricket spikes
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, -0.02, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.3, 6, 10), opts.pantsMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.32, 6, 10), opts.pantsMat);
    shin.position.y = -0.22;
    shin.castShadow = true;
    knee.add(shin);

    if (opts.withPads) {
      // Sculpted cricket batting/keeping pad with 3 vertical ribs & knee roll
      const padFront = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.48, 0.085), sm.pad!);
      padFront.position.set(0, -0.19, 0.068);
      padFront.castShadow = true;
      const kneeRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.175, 10), sm.pad!);
      kneeRoll.rotation.z = Math.PI / 2;
      kneeRoll.position.set(0, 0.02, 0.07);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.16, 0.072), sm.pad!);
      wing.position.set(0, -0.02, 0.062);
      const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.17), sm.padStrap!);
      strap1.position.set(0, -0.12, 0.0);
      const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.17), sm.padStrap!);
      strap2.position.set(0, -0.34, 0.0);
      knee.add(padFront, kneeRoll, wing, strap1, strap2);
    }

    // Athletic cricket shoe / spikes
    const shoeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.072, 0.25), sm.boot!);
    shoeUpper.position.set(0, -0.445, 0.055);
    const shoeSole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.024, 0.26), sm.sole!);
    shoeSole.position.set(0, -0.488, 0.055);
    knee.add(shoeUpper, shoeSole);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightHand: rightArm.hand,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    batPivot,
    shadow,
  };
}

// Smooth reset to neutral athletic posture
export function resetRigPose(rig: CricketerRig) {
  rig.hips.position.y = 0.94;
  rig.hips.rotation.set(0, 0, 0);
  rig.torso.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.leftShoulder.rotation.set(0, 0, 0);
  rig.leftElbow.rotation.set(0, 0, 0);
  rig.rightShoulder.rotation.set(0, 0, 0);
  rig.rightElbow.rotation.set(0, 0, 0);
  rig.leftHip.rotation.set(0, 0, 0);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightHip.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);
  if (rig.batPivot) rig.batPivot.rotation.set(0, 0, 0);
}

// Authentic athletic batting stance facing bowler (-Z relative to stadium when rotated)
export function poseIdleBatter(rig: CricketerRig, t: number) {
  const breathe = Math.sin(t * 2.6) * 0.015;
  const tap = Math.max(0, Math.sin(t * 4.2)) * 0.06;
  rig.hips.position.y = 0.87 + breathe;
  rig.hips.rotation.set(0, 0.28, 0);
  rig.torso.rotation.set(0.28, -0.35, 0.06);
  rig.head.rotation.set(-0.2, 0.14, -0.05);

  // Bent athletic knees
  rig.leftHip.rotation.set(-0.34, 0, -0.08);
  rig.leftKnee.rotation.set(0.46, 0, 0);
  rig.rightHip.rotation.set(-0.22, 0, 0.08);
  rig.rightKnee.rotation.set(0.36, 0, 0);

  // Hands together gripping bat near crease
  rig.rightShoulder.rotation.set(-0.52 + tap, -0.18, 0.15);
  rig.rightElbow.rotation.set(-0.62, 0, 0);
  rig.leftShoulder.rotation.set(-0.78 + tap, 0.28, -0.18);
  rig.leftElbow.rotation.set(-0.85, 0, 0);
  if (rig.batPivot) {
    rig.batPivot.rotation.set(0.55 - tap * 1.4, 0.15, -0.18);
  }
}

// Expressive multi-stage batting shot swing (backlift -> stride -> downswing -> loft/follow-through)
export function poseBatterSwing(
  rig: CricketerRig,
  phase: number, // 0..1
  shotAngleDeg: number,
  loft: boolean,
  footwork: FootworkMode,
) {
  const sideBias = THREE.MathUtils.clamp(shotAngleDeg / 120, -1, 1);
  const strideAmt = footwork === 'advance' ? 0.55 : footwork === 'front' ? 0.35 : -0.2;

  if (phase < 0.28) {
    // High backlift & weight transfer
    const p = phase / 0.28;
    rig.hips.position.y = THREE.MathUtils.lerp(0.87, 0.84, p);
    rig.torso.rotation.set(0.24, THREE.MathUtils.lerp(-0.35, -0.78 + sideBias * 0.2, p), 0.08);
    rig.head.rotation.set(-0.18, THREE.MathUtils.lerp(0.14, 0.45, p), 0);
    rig.leftHip.rotation.set(THREE.MathUtils.lerp(-0.34, -0.45 - strideAmt * 0.4, p), 0, -0.12);
    rig.leftKnee.rotation.set(THREE.MathUtils.lerp(0.46, 0.62, p), 0, 0);
    rig.rightHip.rotation.set(THREE.MathUtils.lerp(-0.22, 0.18, p), 0, 0.1);
    rig.rightKnee.rotation.set(THREE.MathUtils.lerp(0.36, 0.22, p), 0, 0);

    rig.rightShoulder.rotation.set(THREE.MathUtils.lerp(-0.52, -1.65, p), -0.25, 0.2);
    rig.rightElbow.rotation.set(THREE.MathUtils.lerp(-0.62, -0.95, p), 0, 0);
    rig.leftShoulder.rotation.set(THREE.MathUtils.lerp(-0.78, -1.45, p), 0.35, -0.22);
    rig.leftElbow.rotation.set(-0.75, 0, 0);
    if (rig.batPivot) {
      rig.batPivot.rotation.set(THREE.MathUtils.lerp(0.55, 1.35, p), 0, -0.2);
    }
  } else if (phase < 0.6) {
    // Explosive hip-rotation downswing & contact arc!
    const p = (phase - 0.28) / 0.32;
    const ease = 1 - Math.pow(1 - p, 2);
    rig.hips.position.y = THREE.MathUtils.lerp(0.84, loft ? 0.91 : 0.82, ease);
    rig.torso.rotation.set(
      THREE.MathUtils.lerp(0.24, loft ? -0.12 : 0.36, ease),
      THREE.MathUtils.lerp(-0.78, 0.55 + sideBias * 0.55, ease),
      sideBias * 0.18,
    );
    rig.head.rotation.set(loft ? -0.35 : 0.05, -sideBias * 0.2, 0);
    rig.leftHip.rotation.set(-0.55 - strideAmt * 0.25, 0, -0.12);
    rig.leftKnee.rotation.set(0.58, 0, 0);
    rig.rightHip.rotation.set(0.34, 0, 0.1);
    rig.rightKnee.rotation.set(0.16, 0, 0);

    rig.rightShoulder.rotation.set(
      THREE.MathUtils.lerp(-1.65, loft ? -2.45 : -1.05, ease),
      sideBias * 0.55,
      sideBias * 0.35,
    );
    rig.rightElbow.rotation.set(THREE.MathUtils.lerp(-0.95, -0.18, ease), 0, 0);
    rig.leftShoulder.rotation.set(
      THREE.MathUtils.lerp(-1.45, loft ? -2.25 : -0.95, ease),
      0.22 + sideBias * 0.4,
      -0.25,
    );
    rig.leftElbow.rotation.set(THREE.MathUtils.lerp(-0.75, -0.25, ease), 0, 0);
    if (rig.batPivot) {
      rig.batPivot.rotation.set(
        THREE.MathUtils.lerp(1.35, loft ? -0.85 : -0.38, ease),
        sideBias * 0.4,
        sideBias * 0.5,
      );
    }
  } else {
    // Smooth follow-through & settle
    const p = (phase - 0.6) / 0.4;
    rig.hips.position.y = THREE.MathUtils.lerp(loft ? 0.91 : 0.82, 0.89, p);
    rig.torso.rotation.set(
      THREE.MathUtils.lerp(loft ? -0.12 : 0.36, 0.18, p),
      THREE.MathUtils.lerp(0.55 + sideBias * 0.55, 0.22, p),
      0,
    );
    rig.rightShoulder.rotation.set(THREE.MathUtils.lerp(loft ? -2.45 : -1.05, -0.65, p), sideBias * 0.3, 0.15);
    rig.leftShoulder.rotation.set(THREE.MathUtils.lerp(loft ? -2.25 : -0.95, -0.78, p), 0.2, -0.18);
    rig.rightElbow.rotation.set(-0.45, 0, 0);
    rig.leftElbow.rotation.set(-0.55, 0, 0);
    if (rig.batPivot) {
      rig.batPivot.rotation.set(THREE.MathUtils.lerp(loft ? -0.85 : -0.38, 0.45, p), 0, 0);
    }
  }
}

// Natural sprinting cycle for bowler run-up, fielders chasing ball, or batters running between wickets
export function poseSprint(rig: CricketerRig, cycle: number, intensity = 1) {
  const s = Math.sin(cycle) * intensity;
  const c = Math.cos(cycle) * intensity;
  rig.hips.position.y = 0.92 + Math.abs(c) * 0.08 * intensity;
  rig.torso.rotation.set(0.24 * intensity, -s * 0.18, 0);
  rig.head.rotation.set(-0.16 * intensity, s * 0.08, 0);

  rig.leftHip.rotation.set(s * 0.72, 0, 0);
  rig.leftKnee.rotation.set(Math.max(0.12, -c * 0.88), 0, 0);
  rig.rightHip.rotation.set(-s * 0.72, 0, 0);
  rig.rightKnee.rotation.set(Math.max(0.12, c * 0.88), 0, 0);

  rig.leftShoulder.rotation.set(-s * 0.78, 0, -0.1);
  rig.leftElbow.rotation.set(-0.95, 0, 0);
  rig.rightShoulder.rotation.set(s * 0.78, 0, 0.1);
  rig.rightElbow.rotation.set(-0.95, 0, 0);
  if (rig.batPivot) {
    rig.batPivot.rotation.set(0.42, 0.1, -0.15);
  }
}

// Authentic fast-bowler / spinner delivery stride, leap, windmill arm & follow-through
export function poseBowlerAction(rig: CricketerRig, p: number, isSpinner: boolean) {
  const armSpeed = isSpinner ? 0.75 : 1.0;
  if (p < 0.35) {
    // Bound & side-on gather coil
    const k = p / 0.35;
    rig.hips.position.y = 0.95 + Math.sin(k * Math.PI) * (isSpinner ? 0.08 : 0.24);
    rig.torso.rotation.set(THREE.MathUtils.lerp(0.22, -0.15, k), THREE.MathUtils.lerp(0, -0.78, k), -0.16 * k);
    rig.leftShoulder.rotation.set(THREE.MathUtils.lerp(0, -1.65, k), 0.25, -0.18);
    rig.leftElbow.rotation.set(-0.45, 0, 0);
    rig.rightShoulder.rotation.set(THREE.MathUtils.lerp(0, 0.9, k), 0, 0.25);
    rig.rightElbow.rotation.set(-0.25, 0, 0);
    rig.leftHip.rotation.set(-0.65 * k, 0, 0);
    rig.leftKnee.rotation.set(0.5 * k, 0, 0);
    rig.rightHip.rotation.set(0.45 * k, 0, 0);
    rig.rightKnee.rotation.set(0.65 * k, 0, 0);
  } else if (p < 0.68) {
    // Explosive windmill arm over the top -> exact release point!
    const k = (p - 0.35) / 0.33;
    rig.hips.position.y = THREE.MathUtils.lerp(isSpinner ? 0.96 : 1.08, 0.88, k);
    rig.torso.rotation.set(THREE.MathUtils.lerp(-0.15, 0.42, k), THREE.MathUtils.lerp(-0.78, 0.55, k), THREE.MathUtils.lerp(-0.16, 0.14, k));
    // Non-bowling arm snaps down hard
    rig.leftShoulder.rotation.set(THREE.MathUtils.lerp(-1.65, 0.85, k), 0, -0.18);
    rig.leftElbow.rotation.set(-0.9, 0, 0);
    // Bowling arm windmills straight overhead!
    rig.rightShoulder.rotation.set(THREE.MathUtils.lerp(0.9, -Math.PI * 1.15 * armSpeed - 0.9, k), 0.12, 0.18);
    rig.rightElbow.rotation.set(isSpinner ? -0.3 : -0.06, 0, 0);
    // Braced front left leg!
    rig.leftHip.rotation.set(-0.55, 0, 0);
    rig.leftKnee.rotation.set(0.08, 0, 0);
    rig.rightHip.rotation.set(0.52, 0, 0);
    rig.rightKnee.rotation.set(0.48, 0, 0);
  } else {
    // Follow-through momentum
    const k = (p - 0.68) / 0.32;
    rig.hips.position.y = 0.89 + Math.sin(k * Math.PI) * 0.05;
    rig.torso.rotation.set(THREE.MathUtils.lerp(0.42, 0.28, k), THREE.MathUtils.lerp(0.55, 0.12, k), 0);
    rig.rightShoulder.rotation.set(THREE.MathUtils.lerp(-2.8, -0.6, k), -0.3, 0.2);
    rig.rightElbow.rotation.set(-0.5, 0, 0);
    rig.leftShoulder.rotation.set(THREE.MathUtils.lerp(0.85, -0.1, k), 0, -0.1);
    rig.leftHip.rotation.set(THREE.MathUtils.lerp(-0.55, 0.35, k), 0, 0);
    rig.rightHip.rotation.set(THREE.MathUtils.lerp(0.52, -0.42, k), 0, 0);
    rig.rightKnee.rotation.set(0.45, 0, 0);
  }
}

export function poseKeeperCrouch(rig: CricketerRig, t: number, diveAmount = 0) {
  rig.hips.position.y = 0.62 - Math.abs(diveAmount) * 0.16 + Math.sin(t * 2.2) * 0.015;
  rig.torso.rotation.set(0.48, 0, -diveAmount * 0.72);
  rig.head.rotation.set(-0.34, 0, diveAmount * 0.35);
  rig.leftHip.rotation.set(-0.92, 0, -0.18);
  rig.leftKnee.rotation.set(1.38, 0, 0);
  rig.rightHip.rotation.set(-0.92, 0, 0.18);
  rig.rightKnee.rotation.set(1.38, 0, 0);
  rig.leftShoulder.rotation.set(-0.95, 0.18, -0.22 - diveAmount * 0.5);
  rig.leftElbow.rotation.set(-0.55, 0, 0);
  rig.rightShoulder.rotation.set(-0.95, -0.18, 0.22 - diveAmount * 0.5);
  rig.rightElbow.rotation.set(-0.55, 0, 0);
}

export function poseFielderReady(rig: CricketerRig, t: number, phaseOffset = 0) {
  const bob = Math.sin(t * 3 + phaseOffset) * 0.018;
  rig.hips.position.y = 0.86 + bob;
  rig.torso.rotation.set(0.28, 0, 0);
  rig.head.rotation.set(-0.18, 0, 0);
  rig.leftHip.rotation.set(-0.32, 0, -0.12);
  rig.leftKnee.rotation.set(0.48, 0, 0);
  rig.rightHip.rotation.set(-0.32, 0, 0.12);
  rig.rightKnee.rotation.set(0.48, 0, 0);
  rig.leftShoulder.rotation.set(-0.55, 0.12, -0.16);
  rig.leftElbow.rotation.set(-0.65, 0, 0);
  rig.rightShoulder.rotation.set(-0.55, -0.12, 0.16);
  rig.rightElbow.rotation.set(-0.65, 0, 0);
}

export function poseUmpire(rig: CricketerRig, signal: UmpireSignal, t: number) {
  rig.hips.position.y = 0.94;
  rig.torso.rotation.set(0.02, 0, 0);
  rig.leftHip.rotation.set(0, 0, -0.05);
  rig.rightHip.rotation.set(0, 0, 0.05);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);

  if (signal === 'six') {
    rig.leftShoulder.rotation.set(0, 0, -2.92);
    rig.leftElbow.rotation.set(0, 0, 0);
    rig.rightShoulder.rotation.set(0, 0, 2.92);
    rig.rightElbow.rotation.set(0, 0, 0);
  } else if (signal === 'wide') {
    rig.leftShoulder.rotation.set(0, 0, -1.58);
    rig.leftElbow.rotation.set(0, 0, 0);
    rig.rightShoulder.rotation.set(0, 0, 1.58);
    rig.rightElbow.rotation.set(0, 0, 0);
  } else if (signal === 'noball') {
    rig.leftShoulder.rotation.set(0, 0, -0.15);
    rig.rightShoulder.rotation.set(0, 0, 1.58);
    rig.rightElbow.rotation.set(0, 0, 0);
  } else if (signal === 'out') {
    rig.leftShoulder.rotation.set(0, 0, -0.1);
    rig.rightShoulder.rotation.set(0, 0, 2.95);
    rig.rightElbow.rotation.set(0, 0, 0);
  } else if (signal === 'four') {
    rig.leftShoulder.rotation.set(0, 0, -0.12);
    rig.rightShoulder.rotation.set(-1.35, 0, 0.35 + Math.sin(t * 14) * 0.55);
    rig.rightElbow.rotation.set(-0.2, 0, 0);
  } else {
    rig.leftShoulder.rotation.set(-0.18, 0, -0.14);
    rig.leftElbow.rotation.set(-0.6, 0, 0);
    rig.rightShoulder.rotation.set(-0.18, 0, 0.14);
    rig.rightElbow.rotation.set(-0.6, 0, 0);
  }
}
