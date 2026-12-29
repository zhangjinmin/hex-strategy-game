#!/usr/bin/env node
/**
 * tacticalMotionSim.cjs — 战术运动 v2（fleetDrive + formationStations）物理/阵型台架
 *
 * 守的是「战术手感」的硬指标（不是代码形态）：
 *   · 舰队有质量：起步/刹车耗时与距离符合 F=ma 积分；角速度不过冲、不振荡；
 *   · 转弯像战舰：大角度转向自动降速回旋，路径是有限半径弧线，不会原地打转/画大圈；
 *   · 倒车/拖刀：舰首保持朝敌、位移沿舰尾方向；
 *   · 阵型不散架：转向期外翼相对速度 ≤ 编队余量，站位误差有界、转后收敛；
 *   · 换阵像换阵：最近分配 + 2-opt 让各舰就近入位，换阵过程各舰不超速、不瞬移；
 *   · 舰首不乱甩：航行时舰首跟随航迹（有角速率上限），静止时回舰队朝向。
 *
 * 直接 require 真源码 .ts（经仓库根 _ts_resolve.mjs 钩子）；断言全部打行为。
 */
const D = require('../frontend/src/game/tacticalMotion/fleetDrive.ts');
const S = require('../frontend/src/game/tacticalMotion/formationStations.ts');
const F = require('../frontend/src/config/formationLayout.ts');
const FM = require('../frontend/src/config/formations.ts');
const SK = require('../frontend/src/config/shipKinematics.ts');

let pass = 0; let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}${detail ? ` (${detail})` : ''}`); }
  else { fail++; console.log(`  RED   ${name}${detail ? ` (${detail})` : ''}`); }
}
const wrap = D.wrapAngle;
const deg = (r) => r * 180 / Math.PI;

// 战列舰编队档案（真源 = shipKinematics.SHIP_KINEMATICS['战列']）
const BB = SK.SHIP_KINEMATICS['战列'];
const BB_PROFILE = { vMax: BB.vMax, accel: BB.accel, omegaMax: BB.omegaMax, alphaMax: BB.alphaMax };

console.log('\n=== [A] 舰队刚体驱动：有质量、不过冲 ===');
{
  // A1 起步：0→95% vMax 帧数 = 0.95·vMax/accel
  let st = { x: 0, y: 0, heading: 0, speed: 0, omega: 0 };
  let f95 = -1;
  for (let f = 1; f <= 2000; f++) {
    st = D.stepFleetDrive(st, { desiredHeading: 0, cruiseSpeed: BB_PROFILE.vMax }, BB_PROFILE, 1).state;
    if (f95 < 0 && st.speed >= 0.95 * BB_PROFILE.vMax) f95 = f;
  }
  const expect95 = Math.round(0.95 * BB_PROFILE.vMax / BB_PROFILE.accel);
  check('起步 0→95% vMax 耗时符合硬加速度积分', Math.abs(f95 - expect95) <= 2, `实测 ${f95} 帧 / 理论 ${expect95} 帧`);
  check('起步后速度不超过巡航上限', Math.abs(st.speed - BB_PROFILE.vMax) < 1e-9, `speed=${st.speed}`);
  check('直航位移沿航向（无横漂）', st.x > 0 && Math.abs(st.y) < 1e-9, `x=${st.x.toFixed(1)} y=${st.y}`);

  // A2 刹车距离 = v²/(2a)
  let sb = { x: 0, y: 0, heading: 0, speed: BB_PROFILE.vMax, omega: 0 };
  let brakeFrames = 0;
  const x0 = sb.x;
  while (sb.speed > 1e-9 && brakeFrames < 4000) {
    sb = D.stepFleetDrive(sb, { desiredHeading: 0, cruiseSpeed: 0 }, BB_PROFILE, 1).state;
    brakeFrames++;
  }
  const stopDist = sb.x - x0;
  const theoryDist = BB_PROFILE.vMax * BB_PROFILE.vMax / (2 * BB_PROFILE.accel);
  check('刹车距离 ≈ v²/(2a)（真空中靠反向推力减速，不是瞬停）',
    Math.abs(stopDist - theoryDist) / theoryDist < 0.06 && sb.speed === 0,
    `实测 ${stopDist.toFixed(1)}px / 理论 ${theoryDist.toFixed(1)}px，用时 ${brakeFrames} 帧`);
  check('刹车过程不倒退（无反向速度）', sb.x >= x0);
}

console.log('\n=== [B] 转向：连续回旋、临界制动不过冲、无摇头 ===');
{
  // B1 90° 转向（原地/低速起步）：不超调、无振荡
  let st = { x: 0, y: 0, heading: 0, speed: 0, omega: 0 };
  let over = 0; let flips = 0; let prevSign = 0; let reached = -1;
  for (let f = 1; f <= 4000; f++) {
    const out = D.stepFleetDrive(st, { desiredHeading: Math.PI / 2, cruiseSpeed: BB_PROFILE.vMax }, BB_PROFILE, 1);
    st = out.state;
    const err = wrap(Math.PI / 2 - st.heading);
    if (err < -1e-9) over = Math.max(over, -err);
    const s = Math.abs(st.omega) < 1e-9 ? 0 : Math.sign(st.omega);
    if (s !== 0 && prevSign !== 0 && s !== prevSign) flips++;
    if (s !== 0) prevSign = s;
    if (reached < 0 && Math.abs(err) < 1e-9) reached = f;
  }
  check('90° 转向无过冲', over < 1e-6, `maxOvershoot=${deg(over).toExponential(2)}°`);
  check('90° 转向角速度不振荡（符号翻转 ≤1）', flips <= 1, `flips=${flips}`);
  check('90° 转向能到位并吸附', reached > 0 && Math.abs(wrap(Math.PI / 2 - st.heading)) < 1e-9 && st.omega === 0, `reached@${reached}`);

  // B2 满速急转 90°：会先掉速（转向负荷连续因子），路径弧半径 = v/ω
  let s2 = { x: 0, y: 0, heading: 0, speed: BB_PROFILE.vMax, omega: 0 };
  let minSpeed = Infinity; let midSpeed = 0; let midOmega = 0; let minTurnR = Infinity;
  for (let f = 1; f <= 1600; f++) {
    const out = D.stepFleetDrive(s2, { desiredHeading: Math.PI / 2, cruiseSpeed: BB_PROFILE.vMax }, BB_PROFILE, 1);
    s2 = out.state;
    minSpeed = Math.min(minSpeed, s2.speed);
    const err = Math.abs(wrap(Math.PI / 2 - s2.heading));
    if (Math.abs(err - Math.PI / 4) < 0.08) { midSpeed = s2.speed; midOmega = Math.abs(s2.omega); }
    if (s2.speed > 1e-6 && Math.abs(s2.omega) > 1e-9) minTurnR = Math.min(minTurnR, s2.speed / Math.abs(s2.omega));
  }
  check('满速急转自动掉速（不会掉到 0）', minSpeed < 0.7 * BB_PROFILE.vMax && minSpeed > 0.1 * BB_PROFILE.vMax,
    `minSpeed=${(minSpeed / BB_PROFILE.vMax * 100).toFixed(0)}% vMax`);
  const midR = midOmega > 0 ? midSpeed / midOmega : Infinity;
  check('转弯半径 ≥ 2 倍舰长（读作划弧而不是原地扭头）', midR >= 2 * BB.hullLen,
    `R=${midR.toFixed(1)}px (${(midR / BB.hullLen).toFixed(1)}L) @ ${(deg(Math.PI / 2) * 0)}`);

  // B3 180° 掉头 + 远距目的地：不会陷入绕圈（用「朝目标导航」闭环检验）
  let s3 = { x: 0, y: 0, heading: 0, speed: BB_PROFILE.vMax, omega: 0 };
  const tx = -300, ty = 0;
  let arrived = -1; let frames = 0;
  for (let f = 1; f <= 4000; f++) {
    const dx = tx - s3.x, dy = ty - s3.y;
    const dist = Math.hypot(dx, dy);
    const heading = Math.atan2(dy, dx);
    const out = D.stepFleetDrive(s3, {
      desiredHeading: heading, cruiseSpeed: BB_PROFILE.vMax, arriveDist: dist,
    }, BB_PROFILE, 1);
    s3 = out.state;
    if (arrived < 0 && dist < 40) { arrived = f; frames = dist; break; }
  }
  check('目标在正后方 300px：能掉头抵达（不绕圈/不卡死）', arrived > 0 && arrived < 3000,
    `到达@${arrived}帧 (${(arrived / 60).toFixed(1)}s@1x), 残距=${frames.toFixed(1)}px`);

  // B4 舵效与速度挂钩：满速角速度上限 = omegaMax × (1−0.45)
  //   用小航向差（0.05rad）让对齐因子≈1、速度保持满速，单独测 cap。
  let s4 = { x: 0, y: 0, heading: 0, speed: BB_PROFILE.vMax, omega: 0 };
  let maxOmegaHigh = 0;
  for (let f = 0; f < 60; f++) {
    const out = D.stepFleetDrive(s4, { desiredHeading: 0.05, cruiseSpeed: BB_PROFILE.vMax }, BB_PROFILE, 1);
    s4 = out.state;
    maxOmegaHigh = Math.max(maxOmegaHigh, Math.abs(s4.omega));
  }
  const capHigh = BB_PROFILE.omegaMax * (1 - D.DRIVE_STEER_SPEED_PENALTY);
  check('满速转向角速度 = omegaMax × (1−0.45)（舵效衰减）',
    Math.abs(maxOmegaHigh - capHigh) / capHigh < 0.08, `实测 ${maxOmegaHigh.toFixed(5)} / 上限 ${capHigh.toFixed(5)}`);

  // B5 编队半宽约束（omegaCap 输入）生效
  let s5 = { x: 0, y: 0, heading: 0, speed: 0, omega: 0 };
  const capTest = 0.0012;
  let maxOm5 = 0;
  for (let f = 0; f < 400; f++) {
    s5 = D.stepFleetDrive(s5, { desiredHeading: Math.PI, cruiseSpeed: 0, omegaCap: capTest }, BB_PROFILE, 1).state;
    maxOm5 = Math.max(maxOm5, Math.abs(s5.omega));
  }
  check('omegaCap（编队半宽/阵型 turnMul）硬约束生效', maxOm5 <= capTest + 1e-12 && maxOm5 > capTest * 0.9,
    `maxΩ=${maxOm5.toFixed(5)} cap=${capTest}`);
}

console.log('\n=== [C] 倒车/拖刀：舰首保持朝敌、位移沿舰尾 ===');
{
  let st = { x: 0, y: 0, heading: 0, speed: 0, omega: 0 };
  const backSpeed = -0.55 * BB_PROFILE.vMax;
  for (let f = 0; f < 300; f++) {
    st = D.stepFleetDrive(st, { desiredHeading: 0, cruiseSpeed: backSpeed, reverseAllowed: true }, BB_PROFILE, 1).state;
  }
  check('倒车：位置沿舰尾方向移动', st.x < -1 && Math.abs(st.y) < 1e-9 && Math.abs(st.heading) < 1e-9,
    `x=${st.x.toFixed(1)} heading=${st.heading}`);
  check('倒车：速度收敛到倒车目标且不超限', Math.abs(st.speed - backSpeed) < 1e-6, `speed=${st.speed.toFixed(4)}`);
  // 倒车时若目标航向偏差 90°，舰首仍正常转向（不受「对齐因子」把速度压到 0 的干扰）
  let sb = { x: 0, y: 0, heading: 0, speed: 0, omega: 0 };
  for (let f = 0; f < 600; f++) {
    sb = D.stepFleetDrive(sb, { desiredHeading: Math.PI / 2, cruiseSpeed: backSpeed, reverseAllowed: true }, BB_PROFILE, 1).state;
  }
  check('倒车 + 转向：能转到期望舰首且保持倒车速度',
    Math.abs(wrap(Math.PI / 2 - sb.heading)) < 1e-6 && Math.abs(sb.speed - backSpeed) < 1e-6,
    `heading=${deg(sb.heading).toFixed(1)}° speed=${sb.speed.toFixed(3)}`);
}

console.log('\n=== [D] 阵型 / 站位保持（真实舰种档案） ===');
{
  const hexR = 50;
  const n = 40;
  const cells = F.formationOffsets('wedge', n);
  const spacing = F.formationSpacing(cells, hexR);
  let he = 0; for (const c of cells) he = Math.max(he, Math.hypot(c[0], c[1]));
  const rOuter = he * spacing;
  const turnMul = FM.FORMATIONS.wedge.turnMul;
  const omegaCapForm = S.formationOmegaCap(BB.vMax, turnMul, rOuter);
  const wingBudget = Math.max(S.FORMATION_WING_SWEEP_MIN, BB.vMax * S.FORMATION_WING_SWEEP_K) * turnMul;
  check('阵型几何：rOuter / omegaCap 自洽（外翼摆速 ≤ 预算×turnMul）',
    omegaCapForm * rOuter <= wingBudget + 1e-12,
    `n=${n} spacing=${spacing.toFixed(1)} rOuter=${rOuter.toFixed(0)} omegaCap=${omegaCapForm.toFixed(5)}`);

  // 构造一支 n=40 的楔形编队：以「战列」为主（混编少量巡洋/驱逐）
  const clsOf = (i) => (i % 10 === 9 ? '驱逐' : (i % 5 === 4 ? '巡洋' : '战列'));
  let fleet = { x: 0, y: 0, heading: 0, speed: BB_PROFILE.vMax, omega: 0 };
  const units = cells.map((cell, i) => ({
    cls: clsOf(i),
    lim: S.stationLimitsOf(clsOf(i)),
    st: { x: cell[0] * spacing, y: cell[1] * spacing, vx: BB_PROFILE.vMax, vy: 0, heading: 0, omega: 0 },
  }));

  // D1 直线巡航 300 帧：站位误差保持很小（精确前馈）
  let maxErrCruise = 0;
  for (let f = 0; f < 300; f++) {
    fleet = D.stepFleetDrive(fleet, { desiredHeading: 0, cruiseSpeed: BB_PROFILE.vMax, omegaCap: omegaCapForm }, BB_PROFILE, 1).state;
    for (let i = 0; i < n; i++) {
      const [gx, gy] = cells[i];
      const ox = gx * spacing, oy = gy * spacing;
      const c = Math.cos(fleet.heading), s = Math.sin(fleet.heading);
      const sx = fleet.x + ox * c - oy * s;
      const sy = fleet.y + ox * s + oy * c;
      const svx = Math.cos(fleet.heading) * fleet.speed - fleet.omega * (oy * c + ox * s); // ω×(r) x-comp: −ω·ry
      const svy = Math.sin(fleet.heading) * fleet.speed + fleet.omega * (ox * c - oy * s);
      const r = S.stepStation(units[i].st, sx, sy, svx, svy, fleet.heading, units[i].lim, 1, false);
      units[i].st = r.state;
      maxErrCruise = Math.max(maxErrCruise, r.dist);
    }
  }
  check('直线巡航站位误差 ≤ 2.5px（解析前馈，无欠账）', maxErrCruise <= 2.5,
    `maxErr=${maxErrCruise.toFixed(3)}px over 300 frames`);

  // D2 行进中 90° 转向：外翼不飞散、转向最慢受编队约束、转后收敛
  let maxErrTurn = 0; let maxWingRel = 0; let sumErrEnd = 0; let maxSpeedViolation = 0;
  const turnStart = 0;
  const T = 2200;
  for (let f = 1; f <= T; f++) {
    const wantHeading = (f > 60) ? Math.PI / 2 : 0;
    const out = D.stepFleetDrive(fleet, {
      desiredHeading: wantHeading, cruiseSpeed: BB_PROFILE.vMax, omegaCap: omegaCapForm,
    }, BB_PROFILE, 1);
    fleet = out.state;
    for (let i = 0; i < n; i++) {
      const [gx, gy] = cells[i];
      const ox = gx * spacing, oy = gy * spacing;
      const c = Math.cos(fleet.heading), s = Math.sin(fleet.heading);
      const rx = ox * c - oy * s;
      const ry = ox * s + oy * c;
      const sx = fleet.x + rx;
      const sy = fleet.y + ry;
      const svx = Math.cos(fleet.heading) * fleet.speed - fleet.omega * ry;
      const svy = Math.sin(fleet.heading) * fleet.speed + fleet.omega * rx;
      const r = S.stepStation(units[i].st, sx, sy, svx, svy, fleet.heading, units[i].lim, 1, false);
      units[i].st = r.state;
      maxErrTurn = Math.max(maxErrTurn, r.dist);
      maxWingRel = Math.max(maxWingRel, Math.abs(fleet.omega) * Math.hypot(rx, ry));
      const sp = Math.hypot(units[i].st.vx, units[i].st.vy);
      // 速度帽 = |v_slot| + relMax（跟随槽速不占余量）
      maxSpeedViolation = Math.max(maxSpeedViolation, sp - (Math.hypot(svx, svy) + units[i].lim.relMax));
      if (f > T - 120) sumErrEnd += r.dist;
    }
  }
  check('转向期外翼相对摆速受编队余量约束', maxWingRel <= wingBudget + 1e-6,
    `maxWingRel=${maxWingRel.toFixed(3)} / 预算=${wingBudget.toFixed(3)}`);
  check('转向期站位最大误差有界（< 3 槽宽）', maxErrTurn < 3 * spacing,
    `maxErr=${maxErrTurn.toFixed(1)}px (${(maxErrTurn / spacing).toFixed(2)} 槽宽)`);
  check('转向后稳态收敛（末 120 帧平均站位误差 < 2.5px）', sumErrEnd / (n * 120) < 2.5,
    `avgEndErr=${(sumErrEnd / (n * 120)).toFixed(2)}px`);
  check('在岗舰只不超「槽速 + relMax」速度帽', maxSpeedViolation <= 1e-6, `maxViolation=${maxSpeedViolation.toExponential(2)}`);
  check('转向完成（航向到位、角速度为 0）',
    Math.abs(wrap(Math.PI / 2 - fleet.heading)) < 1e-6 && Math.abs(fleet.omega) < 1e-9,
    `heading=${deg(fleet.heading).toFixed(2)}°`);

  // D3 舰首姿态：全队一起转舵（舰首 = 舰队朝向），不是各自朝自己的切向速度乱扭头。
  let maxHeadLag = 0; let maxHeadLagEnd = 0; let maxCruiseSlip = 0;
  let fleet2 = { x: 0, y: 0, heading: 0, speed: BB_PROFILE.vMax, omega: 0 };
  const u2 = cells.map((cell, i) => ({
    cls: clsOf(i), lim: S.stationLimitsOf(clsOf(i)),
    st: { x: cell[0] * spacing, y: cell[1] * spacing, vx: BB_PROFILE.vMax, vy: 0, heading: 0, omega: 0 },
  }));
  for (let f = 1; f <= 1200; f++) {
    fleet2 = D.stepFleetDrive(fleet2, { desiredHeading: f > 30 ? Math.PI / 3 : 0, cruiseSpeed: BB_PROFILE.vMax, omegaCap: omegaCapForm }, BB_PROFILE, 1).state;
    for (let i = 0; i < n; i++) {
      const [gx, gy] = cells[i];
      const rx = gx * spacing * Math.cos(fleet2.heading) - gy * spacing * Math.sin(fleet2.heading);
      const ry = gx * spacing * Math.sin(fleet2.heading) + gy * spacing * Math.cos(fleet2.heading);
      const r = S.stepStation(u2[i].st, fleet2.x + rx, fleet2.y + ry,
        Math.cos(fleet2.heading) * fleet2.speed - fleet2.omega * ry,
        Math.sin(fleet2.heading) * fleet2.speed + fleet2.omega * rx,
        fleet2.heading, u2[i].lim, 1, false);
      u2[i].st = r.state;
      const lag = Math.abs(wrap(r.state.heading - fleet2.heading));
      if (f > 30) maxHeadLag = Math.max(maxHeadLag, lag);
      if (f > 1050) maxHeadLagEnd = Math.max(maxHeadLagEnd, lag);
      if (f <= 30) {
        const sp = Math.hypot(r.state.vx, r.state.vy);
        if (sp > 0.05) maxCruiseSlip = Math.max(maxCruiseSlip, Math.abs(wrap(Math.atan2(r.state.vy, r.state.vx) - r.state.heading)));
      }
    }
  }
  check('直航段：位移方向与舰首一致（≤ 2°，不横着滑）', maxCruiseSlip < 2 * Math.PI / 180,
    `maxSlip=${deg(maxCruiseSlip).toFixed(2)}°`);
  check('转向期：全队舰首跟随舰队朝向（最大滞后 ≤ 2.5°）', maxHeadLag < 2.5 * Math.PI / 180,
    `maxLag=${deg(maxHeadLag).toFixed(2)}°`);
  check('转向后：舰首与舰队朝向完全对齐（≤ 0.5°）', maxHeadLagEnd < 0.5 * Math.PI / 180,
    `maxLagEnd=${deg(maxHeadLagEnd).toFixed(2)}°`);
}

console.log('\n=== [E] 换阵：就近分配 + 各舰机动入位（不是整体融化） ===');
{
  const hexR = 50;
  const n = 40;
  const wedge = F.formationOffsets('wedge', n);
  const line = F.formationOffsets('line', n);
  const spW = F.formationSpacing(wedge, hexR);
  const spL = F.formationSpacing(line, hexR);
  // 当前各舰位于楔形；舰队朝向 0，中心 (0,0)
  const unitsPos = wedge.map(([gx, gy]) => ({ x: gx * spW, y: gy * spW }));

  const assigned = S.assignStations(unitsPos, line, spL, 0, 0, 0);
  check('分配结果是双射且下标合法',
    assigned.length === n && new Set(assigned).size === n && assigned.every((j) => j >= 0 && j < line.length));

  // 与「按槽号硬映射」（旧 morph 本质）比较总位移
  let costNaive = 0; let costOpt = 0; let maxNaive = 0; let maxOpt = 0;
  for (let i = 0; i < n; i++) {
    const tx0 = line[i][0] * spL, ty0 = line[i][1] * spL;
    const dn = Math.hypot(tx0 - unitsPos[i].x, ty0 - unitsPos[i].y);
    const j = assigned[i];
    const tx1 = line[j][0] * spL, ty1 = line[j][1] * spL;
    const dopt = Math.hypot(tx1 - unitsPos[i].x, ty1 - unitsPos[i].y);
    costNaive += dn; costOpt += dopt; maxNaive = Math.max(maxNaive, dn); maxOpt = Math.max(maxOpt, dopt);
  }
  check('就近分配显著小于按槽号硬映射（总位移更短）', costOpt < costNaive * 0.8,
    `opt=${costOpt.toFixed(0)}px vs naive=${costNaive.toFixed(0)}px (${(costOpt / costNaive * 100).toFixed(0)}%), maxStep ${maxOpt.toFixed(0)} vs ${maxNaive.toFixed(0)}`);
  check('最大单舰换阵位移明显缩短', maxOpt < maxNaive * 0.75, `${maxOpt.toFixed(0)}px < ${maxNaive.toFixed(0)}px`);

  // 模拟换阵：所有舰从楔形位置出发，前往分配到的横阵阵位（transit 档）
  const un = wedge.map((cell, i) => {
    const cls = i % 10 === 9 ? '驱逐' : (i % 5 === 4 ? '巡洋' : '战列');
    return { lim: S.stationLimitsOf(cls), st: { x: cell[0] * spW, y: cell[1] * spW, vx: 0, vy: 0, heading: 0, omega: 0 } };
  });
  let done = -1; let maxStep = 0; let maxSpdViol = 0; let maxSlipAfterTurn = 0;
  for (let f = 1; f <= 3000; f++) {
    let worst = 0;
    for (let i = 0; i < un.length; i++) {
      const j = assigned[i];
      const tx = line[j][0] * spL, ty = line[j][1] * spL;
      const prev = un[i].st;
      const r = S.stepStation(prev, tx, ty, 0, 0, 0, un[i].lim, 1, true);
      const sp = Math.hypot(r.state.vx, r.state.vy);
      maxSpdViol = Math.max(maxSpdViol, sp - un[i].lim.relTransit);
      un[i].st = r.state;
      worst = Math.max(worst, r.dist);
      if (f > 60 && r.dist > 8) {
        const slip = Math.abs(wrap(Math.atan2(r.state.vy, r.state.vx) - r.state.heading));
        if (sp > 0.08) maxSlipAfterTurn = Math.max(maxSlipAfterTurn, slip);
      }
    }
    if (done < 0 && worst <= S.STATION_DEADBAND_PX + 1e-6) { done = f; break; }
  }
  check('换阵能在合理时间完成（≤ 1500 帧 @1x）', done > 0 && done <= 1500, `完成@${done}帧 (${(done / 60).toFixed(1)}s@1x)`);
  check('换阵过程无超速（≤ relTransit）', maxSpdViol <= 1e-6, `maxViolation=${maxSpdViol.toExponential(2)}`);
  check('换阵航行舰首朝行进方向（dist>8px 时 ≤ 20°，不是横着平移）', maxSlipAfterTurn < 20 * Math.PI / 180,
    `maxSlip=${deg(maxSlipAfterTurn).toFixed(1)}°`);

  // 变异自检：按槽号硬映射时总位移更大（证明「就近分配」确实在起作用）
  check('反例：按槽号硬映射不具备就近性（证明就近分配不是摆设）', costOpt < costNaive - 1);
}

console.log('\n=== [F] 舰种差异：重舰慢、轻舰快（手感来自真实舰种档案） ===');
{
  const limBB = S.stationLimitsOf('战列');
  const limDD = S.stationLimitsOf('驱逐');
  const limCV = S.stationLimitsOf('空母');
  check('站位加速度：驱逐 > 巡洋 > 战列 > 空母',
    limDD.accel > S.stationLimitsOf('巡洋').accel && S.stationLimitsOf('巡洋').accel > limBB.accel && limBB.accel > limCV.accel,
    `DD=${limDD.accel.toFixed(3)} CA=${S.stationLimitsOf('巡洋').accel.toFixed(3)} BB=${limBB.accel.toFixed(3)} CV=${limCV.accel.toFixed(3)}`);
  check('换阵余量：驱逐 > 战列 > 空母',
    limDD.relTransit > limBB.relTransit && limBB.relTransit > limCV.relTransit,
    `DD=${limDD.relTransit.toFixed(2)} BB=${limBB.relTransit.toFixed(2)} CV=${limCV.relTransit.toFixed(2)}`);
  // 同在岗 60px 的修正：驱逐明显更快到位
  const run = (lim) => {
    let st = { x: 0, y: 0, vx: 0, vy: 0, heading: 0, omega: 0 };
    for (let f = 1; f <= 3000; f++) {
      const r = S.stepStation(st, 60, 0, 0, 0, 0, lim, 1, true);
      st = r.state;
      if (r.dist <= S.STATION_DEADBAND_PX + 1e-6) return f;
    }
    return Infinity;
  };
  const fBB = run(limBB); const fDD = run(limDD);
  check('60px 归位：驱逐明显快于战列（≥2×）', fDD * 2 <= fBB && fBB < 1500,
    `BB=${fBB}帧 DD=${fDD}帧`);
}

console.log('\n=== [G] 回归：旧模块仍可独立运行（不破坏既有台架） ===');
{
  const K = require('../frontend/src/game/fleetKinematics.ts');
  check('fleetKinematics.stepShipSlotFollow 仍导出可用（旧台架依赖）', typeof K.stepShipSlotFollow === 'function');
  check('fleetKinematics.UNIT_MOTION_LIMITS 未改动', K.UNIT_MOTION_LIMITS.maxSpeed === 0.9 && K.UNIT_MOTION_LIMITS.accel === 0.28);
}

console.log(`\n${fail === 0 ? 'ALL OK' : 'HAS RED'}: ${pass} PASS / ${fail} RED`);
process.exitCode = fail === 0 ? 0 : 1;
