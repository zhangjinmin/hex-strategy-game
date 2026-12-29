<template>
  <div class="v2-sandbox-root">
    <div ref="viewportRef" class="v2-viewport"></div>

    <!-- 电影级超空间跃迁入场宽银幕压屏（支持 Space / Enter / 按钮随时跳过） -->
    <div v-if="warpEntryActive" class="v2-warp-cinematic">
      <div class="v2-letterbox v2-letterbox-top"></div>
      <div class="v2-letterbox v2-letterbox-bottom"></div>
      <div class="v2-warp-title-card">
        <div class="v2-warp-kicker">
          {{ entryFxStyle === 'sphere'
            ? (warpEntryPhase === 'opening' ? 'QUANTUM FIELD · 空间折跃场展开'
              : warpEntryPhase === 'exiting' ? 'PHASE RECONSTRUCTION · 舰队量子传送显形'
              : 'FORMATION LOCKED · 空间场消散完毕')
            : (warpEntryPhase === 'opening' ? 'HYPERSPACE RIFT · 超空间传送门展开'
              : warpEntryPhase === 'exiting' ? 'WARP-OUT SEQUENCE · 远征大舰队跃迁退出'
              : 'FORMATION LOCKED · 全军列阵完毕') }}
        </div>
        <div class="v2-warp-main">{{ sectorTitle }}</div>
        <div class="v2-warp-bar"><div class="v2-warp-fill" :style="{ width: Math.round(warpEntryProgress * 100) + '%' }"></div></div>
      </div>
      <button class="v2-warp-skip" @click="skipWarpEntry">跳过入场 [Space]</button>
    </div>

    <!-- 顶部双军星际态势与战役中枢栏（入场演出期优雅淡隐，结束后丝滑浮现） -->
    <div class="v2-topbar" :class="{ 'v2-hud-hidden': warpEntryActive }">
      <!-- 玩家所属阵营全局（兼容帝国或同盟主帅） -->
      <div class="v2-side-panel" :class="playerFaction === 'empire' ? 'v2-empire' : 'v2-alliance'">
        <div class="v2-side-head">
          <img v-if="playerPortraitUrl" :src="playerPortraitUrl" class="v2-adm-avatar" alt="" />
          <span class="v2-side-tag" :class="playerFaction === 'empire' ? 'v2-gold' : 'v2-cyan'">
            {{ playerAdmiralLabel }} · {{ empireFleetCount }}支
          </span>
          <span class="v2-side-form">{{ formName(playerFormation) }}</span>
          <span class="v2-side-cnt">{{ empireAlive }}/{{ empireTotal }}</span>
        </div>
        <div class="v2-bar-track">
          <div class="v2-bar-fill" :class="playerFaction === 'empire' ? 'v2-gold' : 'v2-cyan'" :style="{ width: Math.round((empireAlive / Math.max(1, empireTotal)) * 100) + '%' }"></div>
        </div>
        <div class="v2-side-sub">
          <span>旗舰 <b>{{ playerFlagshipName }}</b></span>
          <span v-if="playerStaffCount > 0" :title="'幕僚副官：' + playerStaffTooltip">
            副官 <b>{{ playerStaffCount }}/5</b>(+{{ playerStaffBonusPct }}%)
          </span>
          <span>士气 <b>{{ Math.round(empireMorale) }}%</b></span>
          <span>补给 <b>{{ Math.round(empireSupply) }}%</b></span>
          <span>{{ playerFaction === 'empire' ? '王尔古雷' : '斯巴达尼恩' }} <b>{{ empireAirborne }}</b>/{{ empireRecovered }}归</span>
        </div>
      </div>

      <!-- 中央：地图选择（随机星域 / 伊谢尔伦要塞）+ 编制 + 视角与视图控制 -->
      <div class="v2-center-panel">
        <div class="v2-center-row">
          <div class="v2-seg-group">
            <button
              v-for="mp in MAP_PRESETS"
              :key="mp.id"
              class="v2-btn v2-mini"
              :class="{ active: mapId === mp.id, special: mp.isSpecial && mapId === mp.id }"
              :title="mp.desc"
              @click="changeMap(mp.id)"
            >
              {{ mp.shortName }}
            </button>
          </div>
          <div class="v2-seg-group">
            <button v-for="m in MATCHUPS" :key="m" class="v2-btn v2-mini" :class="{ active: matchup === m }" @click="changeMatchup(m)">
              {{ m.toUpperCase() }}
            </button>
          </div>
          <select class="v2-select" :value="enemyDoctrine" @change="onChangeDoctrine">
            <option v-for="d in DOCTRINES" :key="d.id" :value="d.id">
              敌帅：{{ d.admiralName }}
            </option>
          </select>
          <span class="v2-sector-chip" :title="sectorDesc">{{ sectorTitle }}</span>
        </div>
        <div class="v2-center-row">
          <button class="v2-btn v2-mini" @click="setPreset('overview')">全景</button>
          <button class="v2-btn v2-mini" @click="setPreset('player')">旗舰</button>
          <button class="v2-btn v2-mini" @click="setPreset('closeup')">贴舰</button>
          <button class="v2-btn v2-mini" @click="setPreset('scout')">侦察舰</button>
          <button class="v2-btn v2-mini accent" @click="setPreset('fighter')">舰载机</button>
          <button v-if="fortressHud" class="v2-btn v2-mini warn" @click="setPreset('fortress')">要塞</button>
          <span class="v2-mini-div"></span>
          <button class="v2-btn v2-mini" :class="{ active: fogOfWarEnabled }" @click="toggleFogOfWar">
            迷雾:{{ fogOfWarEnabled ? '开' : '关' }}
          </button>
          <button class="v2-btn v2-mini" :class="{ active: entryFxStyle !== 'off' }" title="切换入场风格（与系统设置同步）：超空间传送门 / 量子空间折跃 / 关闭" @click="cycleEntryFxStyle">
            入场:{{ entryFxLabel }}
          </button>
          <button class="v2-btn v2-mini" :class="{ active: showSupplyVisuals }" @click="toggleSupplyVisuals">补给网</button>
          <span class="v2-dist-chip" :class="{ inrange: fleetDist <= AUTO_LAUNCH_RANGE }">距 {{ Math.round(fleetDist) }}u</span>
          <button class="v2-btn v2-mini accent" @click="restartBattle">{{ mapId === 'random_sector' ? '新星域' : '重开' }}</button>
          <button class="v2-btn v2-mini danger" @click="exitSandbox">返回</button>
        </div>
      </div>

      <!-- 敌方阵营全局 — 严守战场迷雾信息边界 -->
      <div class="v2-side-panel" :class="playerFaction === 'empire' ? 'v2-alliance' : 'v2-empire'">
        <div class="v2-side-head">
          <img v-if="enemyPortraitUrl && enemyMainSpotted" :src="enemyPortraitUrl" class="v2-adm-avatar" alt="" />
          <span class="v2-side-tag" :class="playerFaction === 'empire' ? 'v2-cyan' : 'v2-gold'">敌军({{ enemyAdmiralName }}) · {{ allianceFleetCount }}支</span>
          <span class="v2-side-form v2-enemy-form">
            {{ enemyMainSpotted ? formName(enemyFormation) : '未侦测' }}
          </span>
          <span class="v2-side-cnt">
            <template v-if="!fogOfWarEnabled || spottedEnemyFleetCount >= allianceFleetCount">
              {{ allianceAlive }}/{{ allianceTotal }}
            </template>
            <template v-else>
              探明 {{ spottedEnemyFleetCount }}/{{ allianceFleetCount }}支
            </template>
          </span>
        </div>
        <div class="v2-bar-track">
          <div
            class="v2-bar-fill"
            :class="playerFaction === 'empire' ? 'v2-cyan' : 'v2-gold'"
            :style="{ width: Math.round((allianceAlive / Math.max(1, allianceTotal)) * 100) + '%' }"
          ></div>
        </div>
        <div class="v2-side-sub">
          <template v-if="enemyMainSpotted">
            <span>士气 <b>{{ Math.round(allianceMorale) }}%</b></span>
            <span>补给 <b>{{ Math.round(allianceSupply) }}%</b></span>
          </template>
          <template v-else>
            <span class="v2-fow-hint">🔭 侦察舰前出索敌中…</span>
          </template>
          <span>侦察率 <b>{{ Math.round(fowSpottedRatio * 100) }}%</b></span>
          <span v-if="enemyVulnerable" class="v2-vuln-txt">破防!</span>
        </div>
      </div>
    </div>

    <!-- 中上方统一纵排警报栈（彻底杜绝横幅/雷神之锤/敌前摇/破招胶囊重叠！） -->
    <div class="v2-center-stack" :class="{ 'v2-hud-hidden': warpEntryActive }">
      <div v-if="fortressHud && fortressHud.urgent" class="v2-thor-alert" :class="{ slowmo: slowMoActive }">
        <div class="v2-tele-head">
          <span class="v2-tele-badge">⚡ 要塞主炮预警</span>
          <span>{{ fortressHud.label }} — 立即 [W]紧急转向 + [A/D] 撤出红色走廊！</span>
          <span class="v2-tele-timer">{{ fortressHud.remainSec.toFixed(1) }}s</span>
          <button v-if="slowMoActive" class="v2-tele-skip" @click="dismissSlowMo">恢复常速</button>
        </div>
        <div class="v2-tele-bar"><div class="v2-tele-fill v2-thor-fill" :style="{ width: Math.round(fortressHud.progress * 100) + '%' }"></div></div>
      </div>

      <div v-if="telegraph" class="v2-telegraph-banner" :class="{ slowmo: slowMoActive }">
        <div class="v2-tele-head">
          <span class="v2-tele-badge">⚠ 敌方前摇</span>
          <span>{{ telegraph.fleetName }} 正在蓄力【{{ telegraph.name }}】</span>
          <span class="v2-tele-timer">{{ telegraph.remainSec.toFixed(1) }}s</span>
          <button v-if="slowMoActive" class="v2-tele-skip" @click="dismissSlowMo">恢复常速</button>
        </div>
        <div class="v2-tele-hint">破招方式：{{ telegraph.counterHint }}</div>
        <div class="v2-tele-bar"><div class="v2-tele-fill" :style="{ width: Math.round(telegraph.progress * 100) + '%' }"></div></div>
      </div>

      <div v-if="showDrama" class="v2-drama-banner" :style="{ borderColor: dramaBanner?.color, color: dramaBanner?.color }">
        {{ dramaBanner?.text }}
      </div>

      <div v-if="showCallout" class="v2-callout-toast" :style="{ borderColor: callout?.color, color: callout?.color }">
        {{ callout?.text }}
      </div>
    </div>

    <!-- 左侧：友军分舰队即时协同信号条 [Z/X/C/V] + 通信中继延迟（2v2/3v3 亮起） -->
    <div v-if="allyWings.length > 0" class="v2-ally-dock" :class="{ 'v2-hud-hidden': warpEntryActive }">
      <div class="v2-dock-head">
        <span>📡 友军分舰队协同</span>
        <span class="v2-relay-delay">延迟 {{ relayDelaySec.toFixed(1) }}s</span>
      </div>
      <div v-for="w in allyWings" :key="w.id" class="v2-wing-card">
        <div class="v2-wing-head">
          <span class="v2-wing-name">{{ w.admiralName }}</span>
          <span class="v2-wing-form">{{ formName(w.formation) }}</span>
          <span class="v2-wing-hp">{{ w.alive }}舰</span>
        </div>
        <div class="v2-wing-intent">{{ w.intent }} · 补给{{ Math.round(w.supply) }}%</div>
      </div>
      <div class="v2-signal-grid">
        <button
          v-for="sig in ALLY_SIGNALS"
          :key="sig.id"
          class="v2-btn v2-sig-btn"
          :class="{ active: activeAllySignal === sig.id }"
          :title="sig.desc"
          @click="sendAllySignal(sig.id)"
        >
          <span class="v2-hk">{{ sig.hotkey }}</span>{{ sig.name }}
        </button>
      </div>
    </div>

    <!-- 右侧纵列（独立 v2-* 类名，彻底免疫全局样式冲突！）：要塞战况 + 单行图例 + 实时战报 -->
    <div class="v2-right-col" :class="{ 'v2-hud-hidden': warpEntryActive }">
      <!-- 伊谢尔伦要塞态势卡（仅特殊要塞图展示） -->
      <div v-if="fortressHud" class="v2-fortress-card" :class="{ urgent: fortressHud.urgent, overheat: fortressHud.phase === 'overheat', dead: fortressHud.destroyed }">
        <div class="v2-fort-head">
          <span class="v2-fort-title">🛡 {{ fortressHud.name }}</span>
          <span class="v2-fort-pct">{{ Math.round(fortressHud.hpPct * 100) }}%</span>
        </div>
        <div class="v2-bar-track">
          <div class="v2-bar-fill v2-fort-fill" :style="{ width: Math.round(fortressHud.hpPct * 100) + '%' }"></div>
        </div>
        <div class="v2-fort-meta">
          <span class="v2-fort-phase">{{ fortressHud.label }}</span>
          <span v-if="!fortressHud.destroyed" class="v2-fort-cd">{{ fortressHud.remainSec.toFixed(1) }}s</span>
        </div>
        <div v-if="!fortressHud.destroyed" class="v2-fort-actions">
          <button class="v2-btn v2-mini" @click="setPreset('fortress')">定位要塞</button>
          <button class="v2-btn v2-mini warn" @click="attackFortress">强攻要塞</button>
        </div>
        <button
          v-if="fortressHud.kind === 'artemis_necklace' && !fortressHud.destroyed"
          class="v2-btn v2-mini"
          style="width:100%; margin-top:6px; border-color: rgba(56,189,248,0.65); color: #bae6fd; background: rgba(14,165,233,0.22);"
          data-yang-ice-strike
          :disabled="!fortressHud.canCastIceStrike"
          @click="castYangIceStrike"
        >
          {{ fortressHud.iceAssaultTriggered ? '🧊 12 块推进冰块突进中…' : '🧊 杨威利奇策 · 冰块破阵 (6 CP)' }}
        </button>
      </div>

      <!-- 紧凑单排空域图例条（正常流排版，绝不与战报重叠） -->
      <div class="v2-terrain-strip">
        <span><i class="v2-dot neb"></i>星云</span>
        <span><i class="v2-dot zep"></i>杰夫云</span>
        <span><i class="v2-dot min"></i>机雷</span>
        <span><i class="v2-dot ast"></i>碎星</span>
        <span><i class="v2-dot grv"></i>引力</span>
      </div>

      <!-- 实时战报流 -->
      <div class="v2-feed-box" v-if="feedLog.length > 0">
        <div v-for="ev in feedLog.slice(0, 5)" :key="ev.id" class="v2-feed-line" :style="{ borderLeftColor: ev.color, color: ev.color }">
          {{ ev.text }}
        </div>
      </div>
    </div>

    <!-- 右下角：2D 实时战术小雷达（支持战争迷雾视野、雷神之锤红廊、点击瞬移镜头！） -->
    <div class="v2-radar-card" :class="{ 'v2-hud-hidden': warpEntryActive }">
      <div class="v2-radar-head">
        <span>星域战术雷达</span>
        <span class="v2-radar-sub">{{ fogOfWarEnabled ? '迷雾探测中' : '全域明牌' }}</span>
      </div>
      <canvas
        ref="radarCanvasRef"
        width="184"
        height="184"
        class="v2-radar-canvas"
        title="点击雷达任意位置可立即移动 3D 镜头"
        @click="onRadarClick"
      ></canvas>
    </div>

    <!-- 底部旗舰提督综合指挥台 -->
    <div class="v2-dock" :class="{ 'v2-hud-hidden': warpEntryActive }">
      <div class="v2-dock-sec">
        <div class="v2-sec-title">
          立体变阵 [1-5]
          <span v-if="enemyMainSpotted" class="v2-hint-counter">克敌:{{ formName(recommendedCounterForm) }}</span>
          <span v-else class="v2-hint-muted">待侦测</span>
        </div>
        <div class="v2-btn-row">
          <button
            v-for="(f, idx) in FORMATIONS"
            :key="f.id"
            class="v2-btn"
            :class="{
              active: playerFormation === f.id,
              counter: enemyMainSpotted && recommendedCounterForm === f.id && playerFormation !== f.id,
            }"
            @click="switchFormation(f.id)"
          >
            <span class="v2-hk">{{ idx + 1 }}</span>{{ f.short }}
          </button>
        </div>
      </div>

      <div class="v2-dock-div"></div>

      <div class="v2-dock-sec">
        <div class="v2-sec-title">战术令 [Q-R] <span class="v2-cp-val">CP {{ Math.floor(cpNow) }}/{{ cpMax }}</span></div>
        <div class="v2-btn-row">
          <button
            v-for="ord in orderStates"
            :key="ord.id"
            class="v2-btn"
            :class="{ active: ord.activeSec > 0, disabled: !ord.canCast && ord.activeSec <= 0 }"
            :title="`${ord.name}（${ord.cpCost}CP）：${ord.shortDesc}`"
            @click="castOrder(ord.id)"
          >
            <span class="v2-hk">{{ ord.hotkey }}</span>{{ ord.name }}
            <small v-if="ord.activeSec > 0" class="v2-sub-act">{{ ord.activeSec.toFixed(1) }}s</small>
            <small v-else-if="ord.cdSec > 0" class="v2-sub-cd">{{ Math.ceil(ord.cdSec) }}s</small>
            <small v-else class="v2-sub-cost">{{ ord.cpCost }}</small>
          </button>
        </div>
      </div>

      <div class="v2-dock-div"></div>

      <div class="v2-dock-sec">
        <div class="v2-sec-title">气势大招 [T] <span class="v2-mom-val">{{ Math.floor(momentum) }}/100</span></div>
        <button class="v2-ult-btn" :class="{ ready: momentum >= 100, active: ultimateActiveSec > 0 }" @click="castUltimate">
          <div class="v2-ult-fill" :style="{ width: Math.min(100, momentum) + '%' }"></div>
          <span class="v2-ult-lbl">
            <template v-if="ultimateActiveSec > 0">★ {{ playerUltimateName }} ({{ ultimateActiveSec.toFixed(1) }}s)</template>
            <template v-else-if="momentum >= 100">★ [T] {{ playerUltimateName }}</template>
            <template v-else>{{ playerUltimateName }}</template>
          </span>
        </button>
      </div>

      <div class="v2-dock-div"></div>

      <div class="v2-dock-sec">
        <div class="v2-sec-title">海军机动</div>
        <div class="v2-btn-row">
          <button class="v2-btn" @click="relativeTurn(-Math.PI / 2)"><span class="v2-hk">A</span>左90</button>
          <button class="v2-btn accent" @click="relativeTurn(Math.PI)"><span class="v2-hk">S</span>反航</button>
          <button class="v2-btn" @click="relativeTurn(Math.PI / 2)"><span class="v2-hk">D</span>右90</button>
          <button class="v2-btn warn" @click="chargeEnemy"><span class="v2-hk">F</span>撞阵</button>
        </div>
      </div>

      <div class="v2-dock-div"></div>

      <div class="v2-dock-sec">
        <div class="v2-sec-title">编制 / 表现 / 流速</div>
        <div class="v2-btn-row">
          <select class="v2-select" :value="rankScale" @change="onChangeRank">
            <option v-for="r in RANK_SCALES" :key="r.id" :value="r.id">{{ r.rankLabel }}</option>
          </select>
          <button class="v2-btn" :class="{ active: smartSlowMo }" @click="toggleSlowMo">慢镜{{ smartSlowMo ? '开' : '关' }}</button>
          <button class="v2-btn" :class="{ active: trailMode !== 'off' }" @click="cycleTrailMode">航迹:{{ trailModeLabel }}</button>
          <button class="v2-btn" :class="{ active: paused }" @click="togglePause">{{ paused ? '▶' : '⏸' }}</button>
          <button class="v2-btn" @click="cycleSpeed">{{ timeScale }}x</button>
        </div>
      </div>
    </div>

    <div class="v2-hint-bar" :class="{ 'v2-hud-hidden': warpEntryActive }">
      左键平移 ｜ 右键拖拽旋转 ｜ 滚轮缩放 ｜ <b>右键单击精准指挥主力</b> ｜ <b>点击右下角雷达速览战区</b> ｜ <b>[Z/X/C/V]</b>友军协同 ｜ <b>[1-5]</b>变阵 ｜ <b>[Q-T]</b>战术令与大招
    </div>

    <!-- 战后复盘与实舰战损回写结算单 -->
    <div v-if="battleResult" class="v2-result-overlay">
      <div class="v2-result-card">
        <div class="v2-res-title" :class="battleResult.winner === playerFaction ? 'empire' : 'alliance'">
          {{ battleResult.winner === playerFaction
            ? `★ ${playerFaction === 'empire' ? '银河帝国' : '自由行星同盟'}大会战大捷 ★`
            : '⚠ 会战失利 · 舰队撤退' }}
        </div>
        <div class="v2-res-reason">{{ battleResult.reason }}</div>
        <div class="v2-res-grid">
          <div class="v2-res-item"><span>交战时长</span><b>{{ Math.round(battleResult.durationSec) }} 秒</b></div>
          <div class="v2-res-item"><span>我军存舰(实绘)</span><b>{{ empireAlive }} / {{ empireTotal }}</b></div>
          <div class="v2-res-item"><span>敌军存舰(实绘)</span><b>{{ allianceAlive }} / {{ allianceTotal }}</b></div>
          <div class="v2-res-item"><span>手操破招</span><b>{{ battleResult.countersTriggered }} 次</b></div>
          <div class="v2-res-item"><span>最高伤害倍率</span><b>×{{ battleResult.peakDamageMul.toFixed(2) }}</b></div>
          <div class="v2-res-item"><span>钳形夹击命中</span><b>{{ battleResult.pincerHits }} 次</b></div>
          <div class="v2-res-item"><span>杰夫粒子引爆</span><b>{{ battleResult.zephyrDetonations }} 次</b></div>
          <div class="v2-res-item"><span>击沉敌运输舰</span><b>{{ battleResult.enemyConvoysDestroyed }} 艘</b></div>
          <div class="v2-res-item"><span>舰载机 放飞/回收</span><b>{{ battleResult.fightersLaunched }} / {{ battleResult.fightersRecovered }}</b></div>
          <div class="v2-res-item"><span>物理撞击突穿</span><b>{{ battleResult.collisions }} 次</b></div>
        </div>
        <div v-if="outcomeReport && outcomeReport.fleets.length > 0" class="v2-res-fleets">
          <div class="v2-res-fleets-head">参战提督实舰战损与军功回写清单</div>
          <div v-for="fl in outcomeReport.fleets" :key="fl.strategicFleetId" class="v2-res-fleet-row" :class="{ enemy: fl.team === 2 }">
            <img :src="resolveOfficerPortrait({ imageId: fl.admiralImageId })" class="v2-res-avatar" alt="" />
            <div class="v2-res-fl-main">
              <b>{{ fl.admiralName }}</b>
              <small>旗舰「{{ fl.flagshipName }}」{{ fl.flagshipDestroyed ? '（已沉没）' : '（健在）' }}</small>
            </div>
            <div class="v2-res-fl-num">
              <span>存舰 <b>{{ fl.survivingLoreShips.toLocaleString() }}</b> / {{ fl.initialLoreShips.toLocaleString() }}</span>
              <small>损失 {{ fl.lostLoreShips.toLocaleString() }} 艘 · 功勋 +{{ fl.meritsEarned }}</small>
            </div>
          </div>
        </div>
        <div class="v2-res-actions">
          <button class="v2-btn accent" @click="restartBattle">再来一局</button>
          <button class="v2-btn" @click="exitSandbox">
            {{ battleBridgeState.activePayload?.returnState === 'strategyV2' ? '返回银河星图（回写战功）' : (hasActivePayload ? '返回战前编成' : '返回标题') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useGameStore } from '../../store/gameStore';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import { useSettingsStore } from '../../store/settingsStore';
import {
  battleBridgeState,
  setActiveBattlePayload,
  type BattleOutcomeReport,
} from '../../game/tacticalV2/battleBridgeV2';
import {
  FIGHTER_AUTO_LAUNCH_RANGE,
  TacticalV2Engine,
  type BattleFeedEvent,
  type BattleMatchupMode,
  type BattleResultSummary,
} from '../../game/tacticalV2/tacticalEngine';
import { TacticalV2Renderer, type TrailVisualMode } from '../../game/tacticalV2/TacticalV2Renderer';
import type { WarpEntryStyle } from '../../game/tacticalV2/FleetWarpEntry3D';
import type { FactionSchemeKey } from '../../config/factionThemes';
import { V2_FORMATION_META } from '../../game/tacticalV2/formations';
import { counterFormationAgainst, getDoctrineMeta } from '../../game/tacticalV2/aiCommander';
import { ALLY_SIGNAL_META, type AllySignalType } from '../../game/tacticalV2/multiFleetAI';
import { V2_MAP_PRESETS, type V2MapId } from '../../game/tacticalV2/mapsV2';
import { getFortressPhaseHud, type ThorHammerPhase } from '../../game/tacticalV2/fortressV2';
import { TACTICAL_ORDER_SPECS, type TacticalOrderId } from '../../game/battle/PlayerOrderLock';
import { TELEGRAPH_SPECS, isFleetVulnerable } from '../../game/battle/TacticalTelegraphSystem';
import {
  V2_ENEMY_DOCTRINES,
  V2_RANK_SCALES,
  type V2EnemyDoctrineId,
  type V2FormationType,
  type V2RankScaleId,
} from '../../game/tacticalV2/types';

const store = useGameStore() as any;
const settings = useSettingsStore() as any;
const viewportRef = ref<HTMLElement | null>(null);
const radarCanvasRef = ref<HTMLCanvasElement | null>(null);

const AUTO_LAUNCH_RANGE = FIGHTER_AUTO_LAUNCH_RANGE;
const MAP_PRESETS = V2_MAP_PRESETS;
const MATCHUPS: BattleMatchupMode[] = ['1v1', '2v2', '3v3'];
const FORMATIONS: Array<{ id: V2FormationType; short: string }> = [
  { id: 'wedge', short: '楔形' },
  { id: 'line', short: '横阵' },
  { id: 'spindle', short: '纺锤' },
  { id: 'circle', short: '圆阵' },
  { id: 'square', short: '方阵' },
];
const ALLY_SIGNALS: Array<{ id: AllySignalType; hotkey: string; name: string; desc: string }> = (
  ['pincer', 'intercept_cover', 'raid_supply', 'focus_target'] as AllySignalType[]
).map((id) => ({ id, ...ALLY_SIGNAL_META[id] }));

const RANK_SCALES = V2_RANK_SCALES;
const DOCTRINES = V2_ENEMY_DOCTRINES;

const mapId = ref<V2MapId>('random_sector');
const matchup = ref<BattleMatchupMode>('3v3');
const rankScale = ref<V2RankScaleId>('rear_admiral');
const enemyDoctrine = ref<V2EnemyDoctrineId>('yang');
const playerFaction = ref<'empire' | 'alliance'>('empire');
const playerAdmiralLabel = ref('帝国军');
const playerFlagshipName = ref('伯伦希尔');
const playerStaffCount = ref(0);
const playerStaffBonusPct = ref(0);
const playerStaffTooltip = ref('');
const playerPortraitUrl = ref('');
const enemyPortraitUrl = ref('');
const enemyRealAdmiralName = ref('');
const outcomeReport = ref<BattleOutcomeReport | null>(null);
const hasActivePayload = computed(() => !!battleBridgeState.activePayload);
const playerFormation = ref<V2FormationType>('wedge');
const enemyFormation = ref<V2FormationType>('line');
const fogOfWarEnabled = ref(true);

const sectorTitle = ref('随机星域');
const sectorDesc = ref('');
const empireFleetCount = ref(3);
const allianceFleetCount = ref(3);
const spottedEnemyFleetCount = ref(0);
const enemyMainSpotted = ref(false);
const fowSpottedRatio = ref(0);
const empireAlive = ref(0);
const empireTotal = ref(0);
const allianceAlive = ref(0);
const allianceTotal = ref(0);
const empireMorale = ref(100);
const allianceMorale = ref(100);
const empireSupply = ref(100);
const allianceSupply = ref(100);
const empireConvoys = ref(3);
const enemyVulnerable = ref(false);
const empireAirborne = ref(0);
const empireRecovered = ref(0);
const fleetDist = ref(1500);
const relayDelaySec = ref(1.1);
const activeAllySignal = ref<AllySignalType | null>(null);
const allyWings = ref<Array<{ id: number; admiralName: string; formation: V2FormationType; alive: number; intent: string; supply: number }>>([]);

const fortressHud = ref<{
  kind: 'iserlohn' | 'geiersburg' | 'artemis_necklace';
  name: string;
  hpPct: number;
  destroyed: boolean;
  phase: ThorHammerPhase;
  label: string;
  remainSec: number;
  progress: number;
  urgent: boolean;
  iceAssaultTriggered?: boolean;
  canCastIceStrike?: boolean;
} | null>(null);

const cpNow = ref(7);
const cpMax = ref(7);
const momentum = ref(25);
const ultimateActiveSec = ref(0);
const smartSlowMo = ref(true);
const slowMoActive = ref(false);
const showSupplyVisuals = ref(settings.showSupplyChain ?? true);
const trailMode = ref<TrailVisualMode>(settings.getTacticalTrailModeValue?.() ?? settings.tacticalTrailMode ?? 'subtle');
const entryFxStyle = ref<WarpEntryStyle>(settings.getEntryFxStyleValue?.() ?? settings.entryFxStyle ?? 'door');
const paused = ref(false);
const timeScale = ref(1);
const warpEntryActive = ref(false);
const warpEntryProgress = ref(0);
const warpEntryPhase = ref<'opening' | 'exiting' | 'closing' | 'done'>('done');

const orderStates = ref<Array<{
  id: TacticalOrderId; hotkey: string; name: string; shortDesc: string;
  cpCost: number; cdSec: number; activeSec: number; canCast: boolean;
}>>([]);
const telegraph = ref<{ fleetName: string; name: string; counterHint: string; remainSec: number; progress: number } | null>(null);
const callout = ref<{ text: string; color: string; ts: number } | null>(null);
const dramaBanner = ref<{ text: string; color: string; ts: number } | null>(null);
const feedLog = ref<BattleFeedEvent[]>([]);
const battleResult = ref<BattleResultSummary | null>(null);

let engine: TacticalV2Engine | null = null;
let v2Renderer: TacticalV2Renderer | null = null;
let rafId = 0;
let lastTs = 0;

const RADAR_WORLD_HALF = 1750;

const enemyAdmiralName = computed(() => enemyRealAdmiralName.value || getDoctrineMeta(enemyDoctrine.value).admiralName);
const playerUltimateName = computed(() => (playerFaction.value === 'empire' ? '黄金狮子的咆哮' : '自由之翼·全军总反击'));
const recommendedCounterForm = computed(() => counterFormationAgainst(enemyFormation.value));
const trailModeLabel = computed(() => (trailMode.value === 'off' ? '关' : trailMode.value === 'subtle' ? '淡' : '亮'));
const entryFxLabel = computed(() => (entryFxStyle.value === 'door' ? '传送门' : entryFxStyle.value === 'sphere' ? '空间泡' : '关'));
const showCallout = computed(() => !!callout.value && Date.now() - callout.value.ts < 2800);
const showDrama = computed(() => !!dramaBanner.value && Date.now() - dramaBanner.value.ts < 4200);

function formName(f: V2FormationType): string {
  return V2_FORMATION_META[f]?.short ?? f;
}

function drawRadar(): void {
  const canvas = radarCanvasRef.value;
  if (!canvas || !engine) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  const toRx = (wx: number) => ((wx / RADAR_WORLD_HALF) * 0.5 + 0.5) * W;
  const toRz = (wz: number) => ((wz / RADAR_WORLD_HALF) * 0.5 + 0.5) * H;
  const toRr = (wr: number) => (wr / (RADAR_WORLD_HALF * 2)) * W;

  ctx.clearRect(0, 0, W, H);
  // 深空背景（若开迷雾，基底更暗以凸显探测亮区）
  ctx.fillStyle = engine.fogOfWar.enabled ? '#040914' : '#081326';
  ctx.fillRect(0, 0, W, H);

  // 战争迷雾探测视野亮区
  if (engine.fogOfWar.enabled) {
    ctx.save();
    for (const sc of engine.fogOfWar.playerSensors) {
      const rx = toRx(sc.x);
      const rz = toRz(sc.z);
      const rr = toRr(sc.radius);
      const grad = ctx.createRadialGradient(rx, rz, 0, rx, rz, rr);
      grad.addColorStop(0, 'rgba(30, 64, 108, 0.34)');
      grad.addColorStop(0.85, 'rgba(20, 48, 86, 0.22)');
      grad.addColorStop(1, 'rgba(14, 34, 62, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(rx, rz, rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 十字准线与同心刻度圈
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H);
  ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, W * 0.32, 0, Math.PI * 2);
  ctx.stroke();

  // 空域地形色块
  for (const z of engine.terrainZones) {
    if (z.kind === 'zephyr' && z.detonated) continue;
    const rx = toRx(z.x);
    const rz = toRz(z.z);
    const rr = Math.max(3, toRr(z.radius));
    ctx.fillStyle = z.kind === 'nebula' ? 'rgba(99, 102, 241, 0.22)'
      : z.kind === 'zephyr' ? 'rgba(251, 146, 60, 0.28)'
      : z.kind === 'minefield' ? 'rgba(239, 68, 68, 0.24)'
      : z.kind === 'asteroid' ? 'rgba(148, 163, 184, 0.22)'
      : 'rgba(56, 189, 248, 0.20)';
    ctx.beginPath();
    ctx.arc(rx, rz, rr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 基地与中继站
  for (const node of engine.logistics.nodes) {
    const rx = toRx(node.x);
    const rz = toRz(node.z);
    ctx.fillStyle = node.ownerTeam === 1 ? '#fbbf24' : (node.ownerTeam === 2 ? '#38bdf8' : '#94a3b8');
    const sz = node.kind === 'base' ? 5 : 3.5;
    ctx.fillRect(rx - sz / 2, rz - sz / 2, sz, sz);
  }

  // 伊谢尔伦要塞 + 雷神之锤射界红廊/光束实时映射
  const fort = engine.fortress;
  if (fort && !fort.destroyed) {
    const fx = toRx(fort.x);
    const fz = toRz(fort.z);
    if (fort.phase === 'telegraph' || fort.phase === 'firing') {
      const lenPx = toRr(fort.beamRange);
      const halfW = Math.max(3, toRr(fort.beamHalfWidth));
      ctx.save();
      ctx.translate(fx, fz);
      ctx.rotate(fort.aimHeading);
      ctx.fillStyle = fort.phase === 'firing' ? 'rgba(255, 245, 200, 0.72)' : 'rgba(239, 68, 68, 0.38)';
      ctx.fillRect(0, -halfW, lenPx, halfW * 2);
      ctx.strokeStyle = fort.phase === 'firing' ? '#ffffff' : '#f87171';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, -halfW, lenPx, halfW * 2);
      ctx.restore();
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(fx, fz, Math.max(6, toRr(fort.radius)), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 幽灵最后目击接触标记（迷雾消失处）
  if (engine.fogOfWar.enabled) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 1.2;
    for (const gh of engine.fogOfWar.ghostContacts.values()) {
      const gx = toRx(gh.x);
      const gz = toRz(gh.z);
      ctx.beginPath();
      ctx.arc(gx, gz, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // AUX 运输船
  for (const cv of engine.logistics.convoys) {
    if (!cv.ship.alive) continue;
    if (engine.fogOfWar.enabled && cv.team === 2 && !engine.fogOfWar.spottedConvoyIds.has(cv.id)) continue;
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(toRx(cv.ship.x) - 1.5, toRz(cv.ship.z) - 1.5, 3, 3);
  }

  // 侦察巡哨舰
  for (const sc of engine.scouts) {
    if (!sc.ship.alive) continue;
    if (engine.fogOfWar.enabled && sc.team === 2 && !engine.fogOfWar.spottedScoutShipIds.has(sc.ship.id)) continue;
    ctx.fillStyle = sc.ship.faction === 'empire' ? '#fef08a' : '#7dd3fc';
    ctx.beginPath();
    ctx.arc(toRx(sc.ship.x), toRz(sc.ship.z), 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 主力与分舰队（敌军严守迷雾）
  for (const fl of engine.fleets) {
    if (!fl.ships.some((s) => s.alive)) continue;
    if (engine.fogOfWar.enabled && fl.team === 2 && !engine.fogOfWar.spottedFleetIds.has(fl.id)) continue;
    const c = engine.computeFleetCentroid(fl);
    const rx = toRx(c.x);
    const rz = toRz(c.z);
    ctx.save();
    ctx.translate(rx, rz);
    ctx.rotate(fl.heading);
    ctx.fillStyle = fl.id === 1 ? '#fde047' : (fl.team === 1 ? '#f59e0b' : '#38bdf8');
    const r = fl.id <= 2 ? 5.2 : 4.0;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.75, -r * 0.65);
    ctx.lineTo(-r * 0.75, r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 玩家航路点
  const pf = engine.getPlayerFleet();
  if (pf?.waypoint) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(toRx(pf.waypoint.x), toRz(pf.waypoint.z), 4, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function onRadarClick(e: MouseEvent): void {
  const canvas = radarCanvasRef.value;
  if (!canvas || !v2Renderer) return;
  const rect = canvas.getBoundingClientRect();
  const u = (e.clientX - rect.left) / rect.width;
  const v = (e.clientY - rect.top) / rect.height;
  const wx = (u - 0.5) * 2 * RADAR_WORLD_HALF;
  const wz = (v - 0.5) * 2 * RADAR_WORLD_HALF;
  v2Renderer.panToWorld(wx, wz);
}

function syncTelemetry() {
  if (!engine) return;
  const nowMs = engine.elapsedSec * 1000;
  sectorTitle.value = engine.mapInfo?.sectorTitle ?? '随机星域';
  sectorDesc.value = engine.mapInfo?.archetypeDesc ?? '';

  let eA = 0, eT = 0, aA = 0, aT = 0, eCnt = 0, aCnt = 0;
  const wings: typeof allyWings.value = [];

  for (const fl of engine.fleets) {
    const alive = fl.ships.filter((s) => s.alive).length;
    if (fl.team === 1) {
      eA += alive; eT += fl.initialShipCount;
      if (alive > 0) eCnt++;
      if (fl.id !== 1 && alive > 0) {
        const br = engine.aiBrains.get(fl.id);
        wings.push({
          id: fl.id,
          admiralName: br?.admiralName ?? fl.name.slice(0, 4),
          formation: fl.formation,
          alive,
          intent: br?.currentIntent ?? '巡航',
          supply: (fl as any).supply ?? 100,
        });
      }
    } else {
      aA += alive; aT += fl.initialShipCount;
      if (alive > 0) aCnt++;
    }
  }

  empireFleetCount.value = eCnt;
  allianceFleetCount.value = aCnt;
  empireAlive.value = eA; empireTotal.value = eT;
  allianceAlive.value = aA; allianceTotal.value = aT;
  allyWings.value = wings;

  const fow = engine.fogOfWar;
  fogOfWarEnabled.value = fow.enabled;
  spottedEnemyFleetCount.value = fow.spottedFleetIds.size;
  fowSpottedRatio.value = fow.spottedRatio;

  const pf = engine.getPlayerFleet();
  const ef = engine.getEnemyFleet();
  playerFaction.value = engine.playerFaction;
  if (pf) {
    playerFormation.value = pf.formation;
    empireMorale.value = pf.morale;
    empireSupply.value = (pf as any).supply ?? 100;
    playerAdmiralLabel.value = pf.admiralName
      ? `${pf.admiralRank || ''}${pf.admiralName}`
      : (engine.playerFaction === 'empire' ? '帝国军' : '同盟军');
    playerFlagshipName.value = pf.flagshipName || (engine.playerFaction === 'empire' ? '伯伦希尔' : '休伯利安');
    playerStaffCount.value = pf.staffNames?.length ?? 0;
    playerStaffBonusPct.value = pf.staffPowerBonusPct ?? 0;
    playerStaffTooltip.value = pf.staffNames?.join('、') || '';
    playerPortraitUrl.value = resolveOfficerPortrait({ imageId: pf.admiralImageId || '9000', customPortraitUrl: pf.admiralCustomPortrait });
  }
  if (ef) {
    enemyMainSpotted.value = !fow.enabled || fow.spottedFleetIds.has(ef.id);
    enemyFormation.value = ef.formation;
    allianceMorale.value = ef.morale;
    allianceSupply.value = (ef as any).supply ?? 100;
    enemyRealAdmiralName.value = ef.admiralName || '';
    enemyPortraitUrl.value = resolveOfficerPortrait({ imageId: ef.admiralImageId || '9000', customPortraitUrl: ef.admiralCustomPortrait });
    enemyVulnerable.value = engine.fleets.some((f) => f.team === 2 && isFleetVulnerable(engine!.telegraphState, String(f.id), nowMs));
  } else {
    enemyMainSpotted.value = false;
  }

  if (engine.fortress) {
    const f = engine.fortress;
    const h = getFortressPhaseHud(f);
    fortressHud.value = {
      kind: f.kind,
      name: f.name,
      hpPct: f.hp / Math.max(1, f.maxHp),
      destroyed: f.destroyed,
      phase: f.phase,
      iceAssaultTriggered: Boolean(f.iceAssaultTriggered),
      canCastIceStrike: f.kind === 'artemis_necklace' && !f.destroyed && !f.iceAssaultTriggered && engine.cpState.currentCP >= 6,
      ...h,
    };
  } else {
    fortressHud.value = null;
  }

  empireConvoys.value = engine.logistics.convoys.filter((cv) => cv.team === 1 && cv.ship.alive).length;
  fleetDist.value = engine.getFleetDistance();
  relayDelaySec.value = engine.getPlayerRelayDelaySec();
  activeAllySignal.value = engine.activeAllySignal;
  empireAirborne.value = engine.fighters.filter((f) => f.alive && f.team === 1).length;
  empireRecovered.value = engine.fightersRecovered[engine.playerFaction];

  cpNow.value = engine.cpState.currentCP;
  cpMax.value = engine.cpState.maxCP;
  momentum.value = engine.playerTactical.momentum;
  ultimateActiveSec.value = Math.max(0, (engine.playerTactical.ultimateActiveUntil - nowMs) / 1000);
  smartSlowMo.value = engine.playerTactical.smartSlowMoEnabled;
  slowMoActive.value = engine.telegraphState.slowMoActive || engine.isFortressSlowMoActive();

  orderStates.value = (['salvo', 'hard_turn', 'fighter_sortie', 'ecm_burst'] as TacticalOrderId[]).map((id) => {
    const sp = TACTICAL_ORDER_SPECS[id];
    const cdSec = Math.max(0, ((engine!.playerTactical.orderCooldownUntil[id] || 0) - nowMs) / 1000);
    const activeSec = Math.max(0, ((engine!.playerTactical.orderActiveUntil[id] || 0) - nowMs) / 1000);
    return {
      id, hotkey: sp.hotkey, name: sp.name, shortDesc: sp.shortDesc,
      cpCost: sp.cpCost, cdSec, activeSec,
      canCast: cdSec <= 0 && engine!.cpState.currentCP >= sp.cpCost,
    };
  });

  const tele = engine.telegraphState.active;
  if (tele && !tele.resolved) {
    const sp = TELEGRAPH_SPECS[tele.type];
    telegraph.value = {
      fleetName: tele.fleetName,
      name: sp.name,
      counterHint: sp.counterHint,
      remainSec: Math.max(0, (tele.executeAt - nowMs) / 1000),
      progress: Math.min(1, Math.max(0, (nowMs - tele.startedAt) / Math.max(1, sp.windupMs))),
    };
  } else {
    telegraph.value = null;
  }

  callout.value = engine.lastCallout;
  dramaBanner.value = engine.dramaBanner;
  feedLog.value = [...engine.feedLog];
  battleResult.value = engine.battleResult;
  if (engine.battleResult && !outcomeReport.value) {
    outcomeReport.value = battleBridgeState.lastOutcome ?? engine.exportBattleOutcome();
  } else if (!engine.battleResult) {
    outcomeReport.value = null;
  }
  drawRadar();
}

function switchFormation(f: V2FormationType) {
  const pf = engine?.getPlayerFleet();
  if (pf) engine?.commandFormation(pf.id, f, true);
  syncTelemetry();
}
function castOrder(id: TacticalOrderId) { engine?.castPlayerOrder(id); syncTelemetry(); }
function castUltimate() { engine?.castPlayerUltimate(); syncTelemetry(); }
function sendAllySignal(sig: AllySignalType) { engine?.issueAllySignal(sig); syncTelemetry(); }
function relativeTurn(deltaRad: number) {
  const pf = engine?.getPlayerFleet();
  if (pf) engine?.commandRelativeTurn(pf.id, deltaRad);
  syncTelemetry();
}
function chargeEnemy() { engine?.commandChargeEnemy(); syncTelemetry(); }
function attackFortress() { engine?.commandAttackFortress(); syncTelemetry(); }
function castYangIceStrike() {
  if (!engine) return;
  const res = engine.triggerYangIceStrike();
  if (res.ok) v2Renderer?.focusPreset('fortress');
  syncTelemetry();
}

function skipWarpEntry() {
  v2Renderer?.skipWarpEntry();
  warpEntryActive.value = false;
  warpEntryPhase.value = 'done';
}

function triggerWarpEntryIfEnabled() {
  const style = entryFxStyle.value;
  if (style === 'off') {
    v2Renderer?.focusPreset('overview');
    warpEntryActive.value = false;
    return;
  }
  const scheme = (settings.factionColorScheme ?? 'default') as FactionSchemeKey;
  v2Renderer?.startWarpEntry(style, scheme);
  warpEntryActive.value = true;
  warpEntryProgress.value = 0;
  warpEntryPhase.value = 'opening';
}

function cycleEntryFxStyle() {
  const seq: WarpEntryStyle[] = ['door', 'sphere', 'off'];
  const next = seq[(seq.indexOf(entryFxStyle.value) + 1) % seq.length];
  entryFxStyle.value = next;
  settings.entryFxStyle = next;
  if (next !== 'off') {
    triggerWarpEntryIfEnabled();
  } else {
    skipWarpEntry();
  }
}

function restartBattle() {
  outcomeReport.value = null;
  if (battleBridgeState.activePayload && engine) {
    engine.loadBattlePayload({
      ...battleBridgeState.activePayload,
      mapId: mapId.value,
      fogOfWarEnabled: fogOfWarEnabled.value,
    });
  } else {
    engine?.resetSandbox({
      mapId: mapId.value,
      matchup: matchup.value,
      rankScale: rankScale.value,
      enemyDoctrine: enemyDoctrine.value,
      combatEnabled: true,
      fogOfWarEnabled: fogOfWarEnabled.value,
    });
  }
  triggerWarpEntryIfEnabled();
  syncTelemetry();
}
function changeMap(m: V2MapId) { mapId.value = m; restartBattle(); }
function changeMatchup(m: BattleMatchupMode) { matchup.value = m; restartBattle(); }
function onChangeRank(e: Event) { rankScale.value = (e.target as HTMLSelectElement).value as V2RankScaleId; restartBattle(); }
function onChangeDoctrine(e: Event) { enemyDoctrine.value = (e.target as HTMLSelectElement).value as V2EnemyDoctrineId; restartBattle(); }

function toggleFogOfWar() {
  fogOfWarEnabled.value = !fogOfWarEnabled.value;
  engine?.setFogOfWarEnabled(fogOfWarEnabled.value);
  syncTelemetry();
}
function toggleSlowMo() {
  if (!engine) return;
  engine.playerTactical.smartSlowMoEnabled = !engine.playerTactical.smartSlowMoEnabled;
  if (!engine.playerTactical.smartSlowMoEnabled) engine.dismissSmartSlowMo();
  syncTelemetry();
}
function dismissSlowMo() { engine?.dismissSmartSlowMo(); syncTelemetry(); }

function toggleSupplyVisuals() {
  showSupplyVisuals.value = !showSupplyVisuals.value;
  if (v2Renderer) v2Renderer.showSupplyVisuals = showSupplyVisuals.value;
  settings.showSupplyChain = showSupplyVisuals.value;
}

function cycleTrailMode() {
  const seq: TrailVisualMode[] = ['subtle', 'bright', 'off'];
  const next = seq[(seq.indexOf(trailMode.value) + 1) % seq.length];
  trailMode.value = next;
  if (v2Renderer) v2Renderer.trailMode = next;
  settings.tacticalTrailMode = next;
}

function togglePause() { paused.value = !paused.value; if (engine) engine.paused = paused.value; }
function cycleSpeed() {
  const seq = [0.5, 1, 2, 3];
  timeScale.value = seq[(seq.indexOf(timeScale.value) + 1) % seq.length];
  if (engine) engine.timeScale = timeScale.value;
}
function setPreset(p: 'overview' | 'player' | 'closeup' | 'scout' | 'fighter' | 'fortress') { v2Renderer?.focusPreset(p); }
function exitSandbox() {
  const dest = battleBridgeState.activePayload?.returnState || 'title';
  setActiveBattlePayload(null);
  store.gameState = dest;
}

function onKeyDown(e: KeyboardEvent) {
  if (warpEntryActive.value) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
      e.preventDefault();
      skipWarpEntry();
    }
    return;
  }
  if (e.code === 'Digit1') switchFormation('wedge');
  else if (e.code === 'Digit2') switchFormation('line');
  else if (e.code === 'Digit3') switchFormation('spindle');
  else if (e.code === 'Digit4') switchFormation('circle');
  else if (e.code === 'Digit5') switchFormation('square');
  else if (e.code === 'KeyQ') castOrder('salvo');
  else if (e.code === 'KeyW') castOrder('hard_turn');
  else if (e.code === 'KeyE') castOrder('fighter_sortie');
  else if (e.code === 'KeyR') castOrder('ecm_burst');
  else if (e.code === 'KeyT') castUltimate();
  else if (e.code === 'KeyZ') sendAllySignal('pincer');
  else if (e.code === 'KeyX') sendAllySignal('intercept_cover');
  else if (e.code === 'KeyC') sendAllySignal('raid_supply');
  else if (e.code === 'KeyV') sendAllySignal('focus_target');
  else if (e.code === 'KeyA') relativeTurn(-Math.PI / 2);
  else if (e.code === 'KeyD') relativeTurn(Math.PI / 2);
  else if (e.code === 'KeyS') relativeTurn(Math.PI);
  else if (e.code === 'KeyF') chargeEnemy();
  else if (e.code === 'Space') { e.preventDefault(); togglePause(); }
}
function onResize() { v2Renderer?.resize(); }

onMounted(() => {
  if (!viewportRef.value) return;
  const payload = battleBridgeState.activePayload;
  if (payload) {
    mapId.value = payload.mapId;
    fogOfWarEnabled.value = payload.fogOfWarEnabled;
    playerFaction.value = payload.playerFaction;
  }
  engine = new TacticalV2Engine({
    mapId: mapId.value,
    matchup: matchup.value,
    rankScale: rankScale.value,
    enemyDoctrine: enemyDoctrine.value,
    combatEnabled: true,
    fogOfWarEnabled: fogOfWarEnabled.value,
  });
  if (payload) {
    engine.loadBattlePayload(payload);
    matchup.value = engine.matchup;
  }
  v2Renderer = new TacticalV2Renderer(viewportRef.value, engine, {
    onGroundRightClick: (wx, wz) => {
      const pf = engine?.getPlayerFleet();
      if (pf) engine?.commandMoveTo(pf.id, wx, wz);
      syncTelemetry();
    },
  });
  v2Renderer.trailMode = trailMode.value;
  v2Renderer.showSupplyVisuals = showSupplyVisuals.value;
  triggerWarpEntryIfEnabled();
  syncTelemetry();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  let uiTick = 0;
  lastTs = performance.now();
  const loop = (now: number) => {
    const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    const inWarp = !!v2Renderer?.isWarpEntryActive();
    // 入场跃迁演出期间冻结战局推演（避免一边冲门一边挨打），演出结束无缝解冻开战！
    if (!inWarp) {
      engine?.step(dtSec);
    }
    v2Renderer?.render(dtSec);
    if (v2Renderer) {
      const ws = v2Renderer.getWarpEntryStatus();
      warpEntryActive.value = ws.active;
      warpEntryProgress.value = ws.progress;
      warpEntryPhase.value = ws.phase;
    }
    uiTick += dtSec;
    if (uiTick >= 0.1) {
      uiTick = 0;
      syncTelemetry();
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
});

onUnmounted(() => {
  cancelAnimationFrame(rafId);
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('resize', onResize);
  v2Renderer?.dispose();
  v2Renderer = null;
  engine = null;
});
</script>

<style scoped>
/* 全量使用 v2-* 命名空间，彻底免疫 App.vue 全局样式污染 */
.v2-sandbox-root {
  position: fixed; inset: 0; z-index: 1200;
  background: #020612; color: #e2e8f0; user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}
.v2-viewport { position: absolute; inset: 0; width: 100%; height: 100%; }

/* ── 电影级超空间跃迁入场宽银幕压屏 ── */
.v2-hud-hidden { opacity: 0 !important; pointer-events: none !important; transition: opacity 280ms ease; }
.v2-warp-cinematic { position: fixed; inset: 0; z-index: 35; pointer-events: none; }
.v2-letterbox {
  position: fixed; left: 0; right: 0; height: 34px;
  background: linear-gradient(180deg, rgba(2, 5, 14, 0.96), rgba(2, 5, 14, 0.78));
  border-color: rgba(212, 155, 53, 0.35);
}
.v2-letterbox-top { top: 0; border-bottom: 1px solid rgba(212, 155, 53, 0.35); }
.v2-letterbox-bottom { bottom: 0; border-top: 1px solid rgba(212, 155, 53, 0.35); }
.v2-warp-title-card {
  position: fixed; left: 50%; bottom: 56px; transform: translateX(-50%);
  text-align: center; padding: 10px 28px;
  background: linear-gradient(180deg, rgba(6, 13, 28, 0.82), rgba(4, 9, 20, 0.72));
  border: 1px solid rgba(212, 155, 53, 0.42); border-radius: 6px;
  backdrop-filter: blur(8px); min-width: 380px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.55);
}
.v2-warp-kicker { font-size: 11px; letter-spacing: 2px; color: #f6cf65; font-weight: 700; margin-bottom: 4px; }
.v2-warp-main { font-size: 20px; font-weight: 800; letter-spacing: 1.5px; color: #f8fafc; text-shadow: 0 0 18px rgba(251, 191, 36, 0.32); }
.v2-warp-bar { height: 3px; background: rgba(255, 255, 255, 0.14); border-radius: 2px; margin-top: 8px; overflow: hidden; }
.v2-warp-fill { height: 100%; background: linear-gradient(90deg, #b57b24, #fde047, #ffffff); transition: width 80ms linear; }
.v2-warp-skip {
  pointer-events: auto; position: fixed; right: 20px; bottom: 50px;
  padding: 6px 14px; font-size: 12px; font-weight: 700; color: #e2e8f0;
  background: rgba(12, 22, 42, 0.86); border: 1px solid rgba(148, 163, 184, 0.42);
  border-radius: 5px; cursor: pointer; backdrop-filter: blur(6px);
}
.v2-warp-skip:hover { border-color: #fde047; color: #fef08a; }

/* ── 顶部双阵营态势 + 战役中枢 ── */
.v2-topbar {
  position: fixed; top: 10px; left: 14px; right: 14px;
  display: grid; grid-template-columns: minmax(260px, 1fr) auto minmax(260px, 1fr);
  align-items: stretch; gap: 10px; pointer-events: none;
}
.v2-side-panel, .v2-center-panel {
  pointer-events: auto;
  background: linear-gradient(180deg, rgba(8, 15, 30, 0.90), rgba(4, 10, 22, 0.84));
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 7px; padding: 7px 11px;
  backdrop-filter: blur(10px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
}
.v2-side-panel.v2-empire { border-top: 2px solid #d49b35; border-color: rgba(212, 155, 53, 0.38); }
.v2-side-panel.v2-alliance { border-top: 2px solid #2b9ad4; border-color: rgba(43, 154, 212, 0.38); }

.v2-side-head { display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 700; }
.v2-side-tag.v2-gold { color: #f6cf65; letter-spacing: 0.3px; }
.v2-side-tag.v2-cyan { color: #56c2f5; letter-spacing: 0.3px; }
.v2-side-form {
  font-size: 11px; padding: 1px 7px; border-radius: 3px;
  background: rgba(22, 34, 54, 0.92); border: 1px solid rgba(148, 163, 184, 0.32); color: #e2e8f0;
}
.v2-side-form.v2-enemy-form { border-color: rgba(192, 132, 252, 0.48); color: #e9d5ff; }
.v2-side-cnt { margin-left: auto; font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #f8fafc; }

.v2-bar-track { height: 5px; background: rgba(255, 255, 255, 0.09); border-radius: 3px; margin: 5px 0; overflow: hidden; }
.v2-bar-fill { height: 100%; transition: width 160ms linear; }
.v2-bar-fill.v2-gold { background: linear-gradient(90deg, #b57b24, #f6cf65); }
.v2-bar-fill.v2-cyan { background: linear-gradient(90deg, #1b6ea8, #56c2f5); }
.v2-bar-fill.v2-fort-fill { background: linear-gradient(90deg, #475569, #94d8ff); }

.v2-side-sub { display: flex; align-items: center; gap: 10px; font-size: 11px; color: #94a3b8; }
.v2-side-sub b { color: #e2e8f0; font-weight: 600; }
.v2-fow-hint { color: #7dd3fc; }
.v2-vuln-txt { color: #38bdf8; font-weight: 800; }

.v2-center-panel { display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 5px; }
.v2-center-row { display: flex; align-items: center; gap: 5px; flex-wrap: nowrap; }
.v2-seg-group {
  display: inline-flex; gap: 2px; padding: 2px;
  background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148, 163, 184, 0.22); border-radius: 5px;
}
.v2-mini-div { width: 1px; height: 15px; background: rgba(148, 163, 184, 0.22); margin: 0 2px; }
.v2-sector-chip {
  font-size: 11px; color: #e2e8f0; background: rgba(30, 41, 59, 0.78);
  padding: 2px 8px; border-radius: 4px; border: 1px solid rgba(148, 163, 184, 0.25);
  max-width: 175px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.v2-dist-chip {
  font-size: 11px; font-family: ui-monospace, Consolas, monospace; color: #cbd5e1;
  background: rgba(15, 23, 42, 0.86); padding: 2px 7px; border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.25);
}
.v2-dist-chip.inrange { border-color: #38bdf8; color: #bae6fd; }
.v2-select {
  background: rgba(15, 23, 42, 0.94); color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, 0.36); border-radius: 4px; font-size: 11px; padding: 2px 6px;
}

/* ── 中上方纵排告警栈（绝不重叠！）── */
.v2-center-stack {
  position: fixed; top: 92px; left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 6px;
  pointer-events: none; z-index: 25; max-width: 620px; width: max-content;
}
.v2-thor-alert, .v2-telegraph-banner {
  pointer-events: auto;
  min-width: 440px; max-width: 600px;
  background: rgba(15, 18, 32, 0.94);
  border: 1px solid #dc2626; border-radius: 6px;
  padding: 7px 14px; box-shadow: 0 0 24px rgba(220, 38, 38, 0.36);
}
.v2-thor-alert { border-color: #f97316; box-shadow: 0 0 28px rgba(249, 115, 22, 0.45); }
.v2-thor-alert.slowmo, .v2-telegraph-banner.slowmo { border-color: #38bdf8; box-shadow: 0 0 28px rgba(56, 189, 248, 0.45); }
.v2-tele-head { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; }
.v2-tele-badge { background: #b91c1c; color: #fff; font-size: 11px; padding: 1px 6px; border-radius: 3px; white-space: nowrap; }
.v2-tele-timer { margin-left: auto; color: #fbbf24; font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
.v2-tele-skip {
  background: rgba(56, 189, 248, 0.22); border: 1px solid #38bdf8; color: #e0f2fe;
  font-size: 11px; padding: 2px 8px; border-radius: 3px; cursor: pointer; white-space: nowrap;
}
.v2-tele-hint { margin-top: 3px; font-size: 11px; color: #bae6fd; }
.v2-tele-bar { margin-top: 5px; height: 4px; background: rgba(255, 255, 255, 0.14); border-radius: 2px; overflow: hidden; }
.v2-tele-fill { height: 100%; background: linear-gradient(90deg, #d97706, #dc2626); }
.v2-thor-fill { background: linear-gradient(90deg, #f59e0b, #ef4444, #fef08a); }

.v2-drama-banner {
  padding: 5px 16px; background: rgba(6, 13, 28, 0.92);
  border: 1px solid #d49b35; border-radius: 5px;
  font-size: 12px; font-weight: 700; letter-spacing: 0.3px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
}
.v2-callout-toast {
  padding: 4px 14px; background: rgba(8, 16, 30, 0.90);
  border: 1px solid #38bdf8; border-radius: 999px; font-size: 12px; font-weight: 700;
}

/* ── 左侧：友军分舰队协同 ── */
.v2-ally-dock {
  position: fixed; top: 96px; left: 14px; width: 226px;
  background: rgba(6, 13, 26, 0.86); border: 1px solid rgba(212, 155, 53, 0.34);
  border-radius: 7px; padding: 8px 9px; backdrop-filter: blur(8px);
}
.v2-dock-head {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 11px; font-weight: 700; color: #f6cf65; margin-bottom: 6px;
}
.v2-relay-delay { font-family: ui-monospace, Consolas, monospace; font-size: 10px; color: #7dd3fc; }
.v2-wing-card { background: rgba(24, 36, 56, 0.62); border-radius: 5px; padding: 5px 7px; margin-bottom: 5px; }
.v2-wing-head { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; }
.v2-wing-name { color: #fef08a; }
.v2-wing-form { font-size: 10px; color: #bae6fd; }
.v2-wing-hp { margin-left: auto; font-family: ui-monospace, Consolas, monospace; color: #cbd5e1; }
.v2-wing-intent { font-size: 10px; color: #94a3b8; margin-top: 2px; }
.v2-signal-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 6px; }
.v2-sig-btn { text-align: left; }

/* ── 右侧纵列：要塞态势 + 单行空域图例 + 实时战报（严格 Flex 文档流，零遮挡！）── */
.v2-right-col {
  position: fixed; top: 96px; right: 14px; width: 296px;
  display: flex; flex-direction: column; gap: 7px; pointer-events: none;
}
.v2-fortress-card {
  pointer-events: auto;
  background: rgba(8, 16, 32, 0.90);
  border: 1px solid rgba(125, 211, 252, 0.42); border-radius: 7px;
  padding: 8px 10px; backdrop-filter: blur(8px);
}
.v2-fortress-card.urgent { border-color: #ef4444; box-shadow: 0 0 18px rgba(239, 68, 68, 0.35); }
.v2-fortress-card.overheat { border-color: #fb923c; }
.v2-fortress-card.dead { border-color: #4ade80; opacity: 0.78; }
.v2-fort-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; color: #e0f2fe; }
.v2-fort-pct { font-family: ui-monospace, Consolas, monospace; color: #7dd3fc; }
.v2-fort-meta { display: flex; justify-content: space-between; font-size: 11px; color: #cbd5e1; margin-top: 3px; }
.v2-fort-cd { font-family: ui-monospace, Consolas, monospace; color: #fbbf24; font-weight: 700; }
.v2-fort-actions { display: flex; gap: 6px; margin-top: 6px; }
.v2-fort-actions .v2-btn { flex: 1; text-align: center; }

.v2-terrain-strip {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: nowrap;
  font-size: 10px; color: #cbd5e1;
  background: rgba(6, 13, 26, 0.78);
  padding: 4px 8px; border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.22);
}
.v2-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 3px; vertical-align: middle; }
.v2-dot.neb { background: #818cf8; }
.v2-dot.zep { background: #fb923c; }
.v2-dot.min { background: #ef4444; }
.v2-dot.ast { background: #94a3b8; }
.v2-dot.grv { background: #38bdf8; }

.v2-feed-box { display: flex; flex-direction: column; gap: 4px; }
.v2-feed-line {
  font-size: 11px; line-height: 1.35;
  background: rgba(6, 13, 26, 0.80);
  padding: 4px 9px; border-radius: 4px;
  border-left: 2px solid currentColor;
  backdrop-filter: blur(6px);
}

/* ── 右下角：2D 实时战术小雷达 ── */
.v2-radar-card {
  position: fixed; right: 14px; bottom: 108px;
  background: rgba(5, 11, 24, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.30); border-radius: 7px;
  padding: 6px; backdrop-filter: blur(8px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
}
.v2-radar-head {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 10px; font-weight: 700; color: #94a3b8; margin-bottom: 4px; padding: 0 2px;
}
.v2-radar-sub { color: #7dd3fc; font-weight: 600; }
.v2-radar-canvas {
  display: block; width: 184px; height: 184px; border-radius: 4px;
  border: 1px solid rgba(56, 189, 248, 0.24); cursor: crosshair;
}

/* ── 底部综合指挥台 ── */
.v2-dock {
  position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px; padding: 7px 12px;
  background: linear-gradient(180deg, rgba(8, 16, 32, 0.92), rgba(4, 10, 22, 0.92));
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 8px; backdrop-filter: blur(10px);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.52);
  max-width: 98vw; overflow-x: auto;
}
.v2-dock-sec { display: flex; flex-direction: column; gap: 4px; }
.v2-sec-title { display: flex; align-items: center; gap: 6px; font-size: 10px; color: #94a3b8; }
.v2-hint-counter { color: #4ade80; font-weight: 700; margin-left: auto; }
.v2-hint-muted { color: #64748b; margin-left: auto; }
.v2-cp-val { color: #fbbf24; font-weight: 700; margin-left: auto; }
.v2-mom-val { color: #f472b6; font-weight: 700; margin-left: auto; }
.v2-btn-row { display: flex; gap: 4px; align-items: center; }
.v2-dock-div { width: 1px; height: 36px; background: rgba(148, 163, 184, 0.20); }

.v2-btn {
  padding: 4px 7px; font-size: 11px; color: #e2e8f0;
  background: rgba(26, 38, 58, 0.88); border: 1px solid rgba(148, 163, 184, 0.30);
  border-radius: 4px; cursor: pointer; white-space: nowrap; transition: border-color 120ms, background 120ms;
}
.v2-btn.v2-mini { padding: 2px 7px; font-size: 11px; }
.v2-btn:hover:not(.disabled) { border-color: #38bdf8; background: rgba(56, 189, 248, 0.20); }
.v2-btn.active { border-color: #38bdf8; background: rgba(56, 189, 248, 0.30); color: #fff; }
.v2-btn.special { border-color: #f59e0b; background: rgba(217, 119, 6, 0.34); color: #fef08a; }
.v2-btn.counter { border-color: #4ade80; color: #bbf7d0; }
.v2-btn.disabled { opacity: 0.42; cursor: default; }
.v2-btn.accent { border-color: rgba(212, 155, 53, 0.65); color: #fef08a; }
.v2-btn.warn { border-color: rgba(249, 115, 22, 0.72); color: #fed7aa; }
.v2-btn.danger { border-color: rgba(239, 68, 68, 0.55); color: #fecaca; }

.v2-hk {
  font-family: ui-monospace, Consolas, monospace; font-size: 10px;
  padding: 0 3px; border-radius: 3px; background: rgba(12, 20, 36, 0.92);
  color: #93c5fd; margin-right: 3px;
}
.v2-sub-cost { color: #fbbf24; margin-left: 3px; font-family: ui-monospace, Consolas, monospace; }
.v2-sub-cd { color: #94a3b8; margin-left: 3px; font-family: ui-monospace, Consolas, monospace; }
.v2-sub-act { color: #4ade80; margin-left: 3px; font-weight: 700; font-family: ui-monospace, Consolas, monospace; }

.v2-ult-btn {
  position: relative; min-width: 132px; height: 26px; padding: 0 8px;
  background: rgba(26, 38, 58, 0.92); border: 1px solid rgba(244, 114, 182, 0.45);
  border-radius: 4px; overflow: hidden; cursor: pointer; color: #f8fafc; font-size: 11px; font-weight: 700;
}
.v2-ult-btn.ready { border-color: #fbbf24; box-shadow: 0 0 14px rgba(251, 191, 36, 0.48); }
.v2-ult-btn.active { border-color: #4ade80; }
.v2-ult-fill { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, rgba(219, 39, 119, 0.34), rgba(217, 119, 6, 0.52)); }
.v2-ult-lbl { position: relative; z-index: 1; }

.v2-hint-bar {
  position: fixed; bottom: 5px; left: 50%; transform: translateX(-50%);
  font-size: 11px; color: #94a3b8; background: rgba(5, 11, 24, 0.78);
  padding: 2px 13px; border-radius: 999px; white-space: nowrap;
  border: 1px solid rgba(148, 163, 184, 0.14);
}
.v2-hint-bar b { color: #f6cf65; }

/* ── 战后复盘弹窗 ── */
.v2-result-overlay {
  position: fixed; inset: 0; z-index: 40;
  background: rgba(2, 6, 18, 0.74);
  display: flex; align-items: center; justify-content: center; backdrop-filter: blur(4px);
}
.v2-adm-avatar {
  width: 22px; height: 27px; object-fit: cover; border-radius: 3px;
  border: 1px solid rgba(251, 191, 36, 0.45); flex-shrink: 0;
}
.v2-result-card {
  width: 560px; max-height: 88vh; overflow-y: auto; background: rgba(10, 17, 34, 0.96);
  border: 1px solid rgba(56, 189, 248, 0.48); border-radius: 10px;
  padding: 20px 24px; text-align: center; box-shadow: 0 12px 36px rgba(0, 0, 0, 0.6);
}
.v2-res-title { font-size: 20px; font-weight: 800; margin-bottom: 6px; }
.v2-res-title.empire { color: #f6cf65; }
.v2-res-title.alliance { color: #f87171; }
.v2-res-reason { font-size: 13px; color: #bae6fd; margin-bottom: 14px; }
.v2-res-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; text-align: left; margin-bottom: 14px; }
.v2-res-item {
  display: flex; justify-content: space-between;
  background: rgba(26, 38, 58, 0.65); padding: 6px 10px; border-radius: 5px; font-size: 12px;
}
.v2-res-item span { color: #94a3b8; }
.v2-res-item b { color: #f8fafc; }
.v2-res-fleets {
  text-align: left; margin-bottom: 16px; padding: 10px; border-radius: 7px;
  background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(148, 163, 184, 0.22);
}
.v2-res-fleets-head {
  font-size: 11px; font-weight: 700; color: #7dd3fc; margin-bottom: 8px; letter-spacing: 0.05em;
}
.v2-res-fleet-row {
  display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 5px;
  background: rgba(30, 41, 59, 0.52); margin-bottom: 5px; font-size: 12px;
}
.v2-res-fleet-row.enemy { border-left: 2px solid #38bdf8; }
.v2-res-fleet-row:not(.enemy) { border-left: 2px solid #fbbf24; }
.v2-res-avatar { width: 28px; height: 35px; object-fit: cover; border-radius: 4px; flex-shrink: 0; }
.v2-res-fl-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.v2-res-fl-main b { color: #f8fafc; }
.v2-res-fl-main small { color: #94a3b8; font-size: 10px; }
.v2-res-fl-num { text-align: right; display: flex; flex-direction: column; }
.v2-res-fl-num b { color: #fde047; }
.v2-res-fl-num small { color: #94a3b8; font-size: 10px; }
.v2-res-actions { display: flex; justify-content: center; gap: 12px; }
</style>
