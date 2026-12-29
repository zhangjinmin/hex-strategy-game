# 36 · 战术运动 v2：舰队驱动 + 逐舰站位 + 换阵机动（2026-12-15）

## 0. 背景（为什么整体重写而不是继续打补丁）

用户实报（2026-12-15）：
> 「战术模式现在的手感还是很差，舰队的阵型变化之类的还是不太符合战舰的变化，且手感轻飘飘的，
>  整个战场缺乏战术变化……之前总是在不停的打补丁，补丁打了之后各种问题不断，
>  所以你就重新设计下整个的流程。」

旧管线（v14→v108）在 `BattleScene.update` 里把舰队运动拆成 4 个互相耦合的量
（`fAngle → facingSmooth → formFacing → 位移方向`），再叠加：
brake/turn/reform 相位机、紧凑转横向压缩、阵面冻结/解冻、3.5s morph 插值、
`_slotFlip` 格位反转、`stepShipSlotFollow` 槽位追赶预算、残差自适应提速……
典型一次 90° 改向的实际过程：**停车 ~8s → 原地快转 → 阵型绕锚点缓转 ~14s → 舰船追赶归位**。

**根因在结构，不在参数**：
1. 舰队与舰只两套速度/加速度体系不匹配 —— 舰队 accel 0.0004（极重），
   舰只 accel 0.28 / maxSpeed 0.9+0.12·gap / 外翼摆速预算 4.4px/帧（极轻）；
   观感 = 船像小飞点一样在槽位间弹射，手感「轻飘飘」。
2. 阵型变化 = 全局偏移 smoothstep 插值（整块布融化式平移），不是各舰机动去新站位。
3. 转向被拆成离散相位（hold），玩家感到的是「先停住、再原地扭、再重组」，不是战舰划弧。

## 1. 新管线（两纯模块 + 场景一层接线）

```
frontend/src/game/tacticalMotion/
  fleetDrive.ts          舰队刚体驱动（唯一积分入口）
  formationStations.ts   逐舰站位保持 / 换阵分配 / 编队半宽转向约束
```
零 Phaser 依赖、零实例状态，台架 `scripts/tacticalMotionSim.cjs` 直接 require 真源码（38 断言）。

### 1.1 舰队级（fleetDrive.stepFleetDrive）

状态：`{x, y, heading, speed(带符号), omega}`。每帧：

| 步骤 | 规则 |
|---|---|
| 速度目标 | `cruiseSpeed × thrustAlignFactor(Δh)`；近距再受 `Arrive` 上限 `√(2ad)×0.85` 夹逼 |
| 航向对齐因子 | `max(0.15, 0.35 + 0.65·cos Δh)`：0°→1 / 30°→0.91 / 60°→0.68 / 90°→0.35 / 180°→0.15。**连续掉速回旋**，取代 brake/turn/reform 三相 |
| 线速度 | 硬加速度上限 `|Δv| ≤ accel·dt`（与舰种档案同源 `shipKinematics.fleetProfile`） |
| 角速度 | 临界制动律 `want = sign·min(ωcap, √(2α·0.85·|Δh|))` + 角加速度上限 + 硬钳；**零过冲、零振荡**；高速舵效衰减 0.45（沿用 `SPEED_STEER_PENALTY` 口径） |
| 编队约束 | `ωcap = max(0.5, cruise×2.6) × turnMul / rOuter`（`formationOmegaCap`）——外翼相对摆速预算；随实际巡航速缩放（含提督机动加成），驱逐舰队转弯天然比战列利落 |
| 位置 | **沿舰首方向**位移 `speed·(cos h, sin h) + drift`；倒车/拖刀 = 负速度（舰首保持朝敌，位移沿舰尾） |
| Arrive/近距防绕圈 | 航向差 > ~29° 且目标较近时：`targetSpeed ≤ 0.9·ω_eff·d`（转弯半径 ≤ 剩余距离），杜绝「目标在转弯半径内 ⇒ 绕目标画圈」 |

场景层保留的语义：补给/士气/撤退/指挥点/崩溃/地形/拥堵倍率（与旧管线逐项一致）、
舰队间排斥（只作小幅 drift 扰动）、拖刀/近距倒车（`_backing` / `_retreatWithGuns`）。

### 1.2 舰级（formationStations.stepStation）

每舰状态（存 `u._station`）：`{x, y, vx, vy, heading, omega}`，位置真源仍是 `u.sprite`。

- **槽位速度解析前馈**：`v_slot = v_fleet + ω × r`（刚体运动学精确式，取代槽位有限差分）。
- **速度帽为相对槽速**：`|v| ≤ |v_slot| + relBudget`；`relMax = max(0.30, vMax×1.3)`，
  `relTransit = max(0.55, vMax×4.0)`（战列 0.30/0.88，巡洋 0.44/1.36，驱逐 0.68/2.08）。
  ⇒ 跟随舰队平移/转向不占余量；高机动提督（+0.2~0.3 巡航速）也追得上自己的槽位。
- **舰种差异**：`accel = clamp(k.accel×40, 0.012, 0.09)`（战列 0.0168 / 巡洋 0.038 / 驱逐 0.087），
  `omegaMax/alphaMax` 直接取舰种档案。
- **在岗模式**：小位移 RCS 修正（`vAllow = min(∇制动, k·accel·d)`，比例收敛不猛冲）；
  **舰首 = 舰队朝向**（全队一起转舵；不是各自朝绕锚点切向速度扭头）。
- **换阵/归位（transit，dist > settle 半径或刚换阵）**：舰首转向目标站位，**主引擎沿舰首推进**
  （速度目标乘同一航向对齐因子，未对准时减速 ⇒ 转弯半径收缩、不绕圈）；到 6px 内回在岗模式。
- **换阵分配（assignStations）**：按当前（或上一阵型计划）站位的局部坐标 → 新阵型格位做
  最近分配 + 2-opt 交换，代价含「向后罚」（避免整队掉头）；`formationSlot` 被重写为新格位下标，
  不再需要旧 `_slotRank` 压缩/`_slotFlip` 镜像等补丁。
  **级联稳定**：换阵途中再次换阵时，分配输入取「上一阵型计划的站位点」而非当前散落位置，
  防止连续换阵把队形越换越散。
- **阵型速度特性（首次进入战斗层）**：`FORMATIONS.speedMod` 乘进巡航速
  （纺锤 1.10 / 楔形 0.90 / 横阵 0.85 / 方阵 0.70 / 圆阵 0.60；撤退时不生效）。
  至此阵型五特性（attack/defense 战略层、speedMod、turnMul、flankVulnMul）全部在战斗层兑现。

### 1.3 场景接线（BattleScene.update）

替换了原 `update()` 内约 **900 行** 的运动/阵型/槽位段（v14→v108 补丁链）为约 **370 行** 单一管线：
1. 期望航向（目的地 / 已到射位保持航向 / 拖刀倒车朝敌）——沿用既有状态机决策；
2. 阵型表每帧直算（`formationOffsets` + `formationSpacing`，单一真源），`planKey` 变化触发换阵分配 &
   14s 换阵窗口 & 战报（`XX 舰队 变阵：楔形 → 横阵`，3s 节流）；
3. `stepFleetDrive` 积分后写回 `fleet.x/y/vx/vy/facingSmooth/formFacing/facingRate/_driveSpeed/_driveOmega`；
   `formFacing ≡ heading`（阵面 = 刚体朝向单一真源）；
4. 逐舰循环：舰队单位走 `stepStation`；舰载机（`isFighter`/slot<0）跳过（不占阵位、不动）；
5. 兼容字段：`_combatControl.phase` 仅作 UI 标签（`cruise/turn/reform/disengage`）；
   `_uturn=false`、`_ctKNow=1` 清理旧运行态；新字段全部登记 `BATTLE_TRANSIENT_FIELDS`。

### 1.4 随管线一并调整的战术参数

| 项 | 旧 | 新 | 理由 |
|---|---|---|---|
| 转身暴露阈值 `TURN_EXPOSURE_RATE` | 0.004 rad/帧 | **0.0015**（= omega，rad/帧@dt=1，不再乘 dt） | 旧值靠 6× 快转触发；新模型战列满转仅 0.00367 → 旧值对主力舰永不成立 |
| 变阵期防御 `_reformActive` | — | 真实偏离值 `_maxSlotGapNow > 0.9×spacing` 且窗内 → 受击防御 ×0.9 | 「在敌人面前变阵」有代价；舰只归位后自动解除，不留长期减益 |
| 阵型速度 `speedMod` | 仅战略层 | 战斗层生效（撤退除外） | 让阵型选择在机动上有真实差异 |
| 阵型变阵战报 | — | `addBattleLog` 一条 | 让战场上的「战术变化」可感知 |

## 2. 验证（定量）

### 2.1 纯模块台架 `scripts/tacticalMotionSim.cjs`（38 PASS / 0 RED）

- 起步 0→95% vMax = **498 帧**（理论 0.95·v/accel = 498）；刹车距离 57.5px ≈ v²/2a=57.6。
- 90° 转向：过冲 0.00°、角速度符号翻转 0、达到后吸附；满速急转掉速至 63% 后恢复；转弯半径 81.5px = 2.5 舰长。
- 目标在正后方 300px：能掉头抵达（不绕圈）。
- omegaCap（编队半宽/阵型 turnMul）硬约束生效；倒车/拖刀位移沿舰尾且舰首保持。
- 40 舰楔形行进 90° 转向：外翼相对摆速 ≤ 预算；**站位最大误差 2.4px（0.08 槽宽）**；转后稳态 0.56px；
  航行中舰首与舰队朝向最大滞后 0.00°；直航位移-舰首夹角 0.00°。
- 楔形→横阵（n=40）：就近分配总位移 = 硬映射的 76%、最大单舰位移 165 vs 314px；
  全队换阵完成 **7.9s@1x**；过程无超速、舰首朝行进方向（≤20°）。
- 舰种差异：accel DD 0.087 > CA 0.038 > BB 0.017 > CV 0.012；60px 归位 BB 135 帧 vs DD 52 帧。

### 2.2 真机式 L2 探针（GPU headless，vite dev @5200，fps 47→105）

- `_probe_motion_v2.mjs`：入场截图楔形完整（68% 速度读数）；全场 298 舰 0 NaN；
  手动换阵 wedge→line：峰值误差 653px（= 最优分配值），连续采样 428→410→386→361→334→310→284 单调收敛。
- `_probe_soak_v2.mjs`：35s 巡航/转向 soak —— 站位误差稳态 0.04~2.3px；转向期 ≤ 9.3px；
  舰首滞后 ≤ 16°（仅转向瞬态）→ 0°；对 276 舰大编队下 90° 改向令：
  **航向连续转过 95.8°（~10.6°/s 均速），速度 0.435 → 0.159（回旋掉速）→ 0.413（对准后加速）**，
  站位误差全程 ≤ 9.3px。
- `_probe_combat_v2.mjs`（搬近至 650px 强制接战，25s@2x）：双边 HP 下降（-10.9k / -24.9k）、
  状态进入 engaging、阵型沿阶段切换（A: wedge→line→spindle→wedge；B: wedge→spindle）、
  0 异常/0 控制台报错/0 NaN。
- 回归：`npm run sim` 44 PASS / 1 FAIL（唯一失败为既有过期断言 `uiVisibilitySim .battle-loss`，
  与本次无关，基线一致）；`vue-tsc --noEmit` 0；`go build ./...` 0。

## 3. 已知取舍与后续可打磨点

- **大型编队（>200 舰）转向较慢**（外翼摆速预算 ÷ rOuter）：物理/观感自洽，但单击大舰队掉头需十几秒
  （3× 速度档下约 1/3）。若嫌慢可调 `FORMATION_WING_SWEEP_K`（2.6）或给 aiBattle 换更窄阵型。
- 换阵若在极短时间被连续触发（多阶段连跳），虽然做了级联稳定分配，仍会持续处于「重组」态；
  后续可给换阵加最小承诺时间（如 4s）。
- 旧诊断脚本从 BattleScene 源码抽取的旧常量（morph/compactTurn 等）仍保留定义但**不再被消费**；
  新逻辑一律走 `game/tacticalMotion/*`。
