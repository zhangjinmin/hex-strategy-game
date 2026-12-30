<template>
  <div class="sv2-root">
    <!-- 3D 原生 Three.js 银河文明星团视口 -->
    <div ref="viewportRef" class="sv2-viewport" v-show="viewMode === 'galaxy'"></div>

    <!-- 电影级低轨行星地平线与繁荣度演化视口（持久化挂载，v-show 秒切零重复编译！） -->
    <div ref="orbitViewportRef" class="sv2-viewport" v-show="viewMode === 'orbit'"></div>

    <!-- 3D 投影银河分区 / 双回廊 / 萨尔加索禁区星图水印层（纯视觉导览，不拦截点击） -->
    <div v-if="viewMode === 'galaxy'" class="sv2-regions-layer">
      <div
        v-for="rg in projectedRegions"
        :key="rg.id"
        class="sv2-region-tag"
        :class="rg.tone"
        :style="{ transform: `translate3d(${rg.x}px, ${rg.y}px, 0) translate(-50%, -50%)`, opacity: rg.opacity }"
      >
        <div class="sv2-region-title">{{ rg.title }}</div>
        <div class="sv2-region-sub">{{ rg.subtitle }}</div>
      </div>
    </div>

    <!-- 2D 投影星系名称与舰队角标层（支持直接单击选中、双击直入行星轨道！） -->
    <div v-if="viewMode === 'galaxy'" class="sv2-labels-layer">
      <div
        v-for="lb in projectedLabels"
        :key="lb.id"
        class="sv2-star-lbl"
        :data-node-id="lb.id"
        :class="[lb.owner, { selected: lb.isSelected, hovered: lb.isHovered, encounter: lb.hasEncounter, capital: lb.kind === 'capital' || lb.kind === 'fortress' || lb.id === 99 }]"
        :style="{ transform: `translate3d(${lb.x}px, ${lb.y}px, 0) translate(-50%, -100%)` }"
        @click.stop="selectStarNode(lb.id)"
        @dblclick.stop="enterPlanetCloseup(lb.id)"
      >
        <span class="sv2-lbl-name">{{ lb.id === 99 ? '太阳系 · 地球' : lb.name }}</span>
        <span v-if="lb.fleetCount > 0" class="sv2-lbl-fleet" :class="{ mine: lb.hasPlayerFleet }">
          ⚓ {{ lb.fleetCount }}队
        </span>
        <span v-else-if="lb.radarContact" class="sv2-lbl-radar">📡 敌热源</span>
        <span v-if="lb.hasEncounter" class="sv2-lbl-alert">⚔交战</span>
        <span v-else-if="lb.crisisActive" class="sv2-lbl-crisis">!</span>
      </div>
    </div>

    <!-- 轨道特写模式专属悬浮控制条（返回星图 + 昼/晨昏/夜光照切换 + 星系内多行星直切） -->
    <div v-if="viewMode === 'orbit' && selectedSystem" class="sv2-orbit-bar">
      <button class="sv2-btn gold" @click="exitOrbitView">← 返回银河星图</button>
      <div class="sv2-orbit-stage-pill">
        <b>{{ selectedSystem.id === 99 ? '太阳系' : selectedSystem.name }} · {{ activePlanet?.name || selectedSystem.name }}</b>
        <span v-if="activePlanet?.landmark === 'earth'">· 十三日战争废墟 · 荒废人类母星</span>
        <span v-else-if="activePlanet && !activePlanet.habitable">· {{ activePlanet.subtitle }}</span>
        <span v-else-if="activePlanet && activePlanet.id !== selectedSystem.primaryPlanetId && activePlanet.subtitle">
          · {{ activePlanet.subtitle }}（星系繁荣 {{ selectedSystem.economy }}%）
        </span>
        <span v-else>· {{ prosperityStageLabel(selectedSystem.economy) }}（繁荣 {{ selectedSystem.economy }}%）</span>
      </div>
      <div class="sv2-orbit-lights">
        <button class="sv2-btn mini" :class="{ active: orbitLightMode === 'terminator' }" @click="setOrbitLight('terminator')">晨昏线</button>
        <button class="sv2-btn mini" :class="{ active: orbitLightMode === 'day' }" @click="setOrbitLight('day')">昼景</button>
        <button class="sv2-btn mini" :class="{ active: orbitLightMode === 'night' }" @click="setOrbitLight('night')">夜景灯网</button>
        <template v-if="activePlanet?.landmark === 'iserlohn'">
          <button
            class="sv2-btn mini"
            :class="{ active: fortressHitDemoActive }"
            @click="triggerFortressHitDemo"
          >
            🛡 {{ fortressHitDemoActive ? '液态波纹演习中…' : '模拟受击波纹' }}
          </button>
          <button
            class="sv2-btn mini thor"
            :class="{ firing: thorFiring }"
            :disabled="thorFiring"
            @click="fireIserlohnThorHammer"
          >
            ⚡ {{ thorFiring ? thorLabel : '发射雷神之锤' }}
          </button>
        </template>
        <template v-if="activePlanet?.landmark === 'artemis_necklace'">
          <button
            class="sv2-btn mini"
            :class="{ active: artemisInspect }"
            :disabled="yangIceFiring"
            @click="toggleArtemisCloseup"
          >
            {{ artemisInspect ? '↩ 返回海尼森全景' : '🔍 检视迎击卫星' }}
          </button>
          <button
            class="sv2-btn mini artemis"
            :class="{ firing: artemisFiring }"
            :disabled="artemisFiring || yangIceFiring"
            @click="fireArtemisNecklaceDrill"
          >
            ✦ {{ artemisFiring ? artemisLabel : '女神的首饰 · 迎击演习' }}
          </button>
          <button
            class="sv2-btn mini thor"
            :class="{ firing: yangIceFiring }"
            :disabled="yangIceFiring || artemisFiring"
            @click="fireYangIceAssault"
          >
            🧊 {{ yangIceFiring ? yangIceLabel : '杨威利奇策 · 冰块突袭摧毁' }}
          </button>
        </template>
        <template v-if="activePlanet?.landmark === 'geiersburg'">
          <button
            class="sv2-btn mini"
            :class="{ active: geierInspect === 'cannon' }"
            @click="toggleGeiersburgCloseup('cannon')"
          >
            {{ geierInspect === 'cannon' ? '↩ 返回全景' : '🔍 主炮·秃鹰之钩' }}
          </button>
          <button
            class="sv2-btn mini"
            :class="{ active: geierInspect === 'capsule' }"
            @click="toggleGeiersburgCloseup('capsule')"
          >
            {{ geierInspect === 'capsule' ? '↩ 返回全景' : '🛰 胶囊舱与泊港井' }}
          </button>
          <button
            class="sv2-btn mini"
            :class="{ active: geierInspect === 'meridian' }"
            @click="toggleGeiersburgCloseup('meridian')"
          >
            {{ geierInspect === 'meridian' ? '↩ 返回全景' : '🧭 跨极主脊背' }}
          </button>
          <button
            class="sv2-btn mini"
            :class="{ active: fortressHitDemoActive }"
            @click="triggerFortressHitDemo"
          >
            🛡 {{ fortressHitDemoActive ? '受击护盾演习中…' : '模拟受击波纹' }}
          </button>
          <button
            class="sv2-btn mini geier"
            :class="{ firing: geierFiring }"
            :disabled="geierFiring"
            @click="fireGeiersburgCannon"
          >
            ⚡ {{ geierFiring ? geierLabel : '发射秃鹰之钩（超X光炮）' }}
          </button>
        </template>
      </div>
    </div>

    <!-- 顶部精简银河中枢栏（清晰官职铭牌 + 宇宙历双节奏时钟 + 4 个极简系统入口） -->
    <header class="sv2-topbar">
      <div class="sv2-officer-box clickable" :class="playerFaction" title="点击打开官邸履历、官职权责与七维能力" @click="openCareerHub('profile')">
        <img :src="resolveOfficerPortrait(career?.admiral)" class="sv2-officer-avatar" alt="" />
        <div class="sv2-officer-meta">
          <div class="sv2-officer-top">
            <b>{{ career?.admiral.name }}</b>
            <span class="sv2-rank-pill">{{ career?.rankName }}</span>
            <span class="sv2-tier-pill" :class="'t' + authority.tier" data-authority-tier>
              {{ authority.tierCode }} · {{ authority.tierLabel }}
            </span>
            <span class="sv2-fac-pill" :class="playerFaction">{{ playerFaction === 'empire' ? '银河帝国' : '自由行星同盟' }}</span>
          </div>
          <div class="sv2-officer-office">{{ authority.officeTitle }}</div>
          <div class="sv2-officer-sub">
            <span>军功 <b>{{ career?.merits }}</b>/{{ career?.nextRankMerits }}</span>
            <span v-if="authority.canAccessTreasury">国库 <b>{{ playerTreasury.toLocaleString() }}</b></span>
            <span v-else>驻地 <b>{{ sysName(career?.garrisonNodeId ?? 56) }}</b></span>
            <span>领星 <b>{{ playerSystemCount }}</b>/59</span>
            <span v-if="career && career.recommendations > 0">举荐 <b>{{ career.recommendations }}</b></span>
            <span v-if="career && career.learnedSkills.length > 0" class="sv2-skill-count">特技 {{ career.learnedSkills.length }}</span>
          </div>
        </div>
      </div>

      <!-- 双节奏时钟控制中心 -->
      <div class="sv2-clock-box">
        <div class="sv2-date">{{ dateLabel }}</div>
        <div class="sv2-clock-controls">
          <span class="sv2-mode-chip" :class="clockMode">
            {{ clockMode === 'monthly_ap' ? `月度政务 · AP ${ap}/${maxAp}` : (realtimePaused ? '实时战区 · 已暂停' : `实时行军 · ${realtimeSpeed}x`) }}
          </span>
          <button
            v-if="clockMode === 'monthly_ap'"
            class="sv2-btn gold"
            @click="enterRealtimeFlow"
          >
            ▶ 结束本月 · 启动实时推演
          </button>
          <template v-else>
            <button class="sv2-btn" :class="{ active: !realtimePaused }" @click="togglePause">
              {{ realtimePaused ? '▶ 继续 [Space]' : '⏸ 暂停 [Space]' }}
            </button>
            <button
              v-for="sp in ([1, 2, 4] as const)"
              :key="sp"
              class="sv2-btn mini"
              :class="{ active: realtimeSpeed === sp }"
              @click="setSpeed(sp)"
            >
              {{ sp }}x
            </button>
          </template>
        </div>
      </div>

      <!-- 极简系统入口区（告别 14 按钮杂乱堆砌！） -->
      <div class="sv2-top-actions">
        <div v-if="viewMode === 'galaxy'" class="sv2-cam-group">
          <button class="sv2-btn mini" :class="{ active: galaxyPreset === 'overview' }" @click="setGalaxyPreset('overview')">全景</button>
          <button class="sv2-btn mini" :class="{ active: galaxyPreset === 'oblique' }" @click="setGalaxyPreset('oblique')">斜视</button>
          <button class="sv2-btn mini" :class="{ active: galaxyPreset === 'topdown' }" @click="setGalaxyPreset('topdown')">俯视</button>
        </div>
        <button
          v-if="activeIncident"
          class="sv2-btn mini alert-pulse"
          @click="showIncidentModal = true"
        >
          ! 驻地急报
        </button>
        <button class="sv2-btn mini" data-open-save-v2 @click="showSaveLoadModal = true">💾 存读档</button>
        <button class="sv2-btn mini" @click="showWiki = true">📖 百科</button>
        <div class="sv2-menu-wrap">
          <button class="sv2-btn mini" data-open-sys-menu @click="showSystemMenu = !showSystemMenu">☰ 菜单</button>
          <div v-if="showSystemMenu" class="sv2-sys-popover" @click="showSystemMenu = false">
            <button @click="focusGarrison">🪐 {{ viewMode === 'orbit' ? '回到驻地轨道' : '进入驻地轨道视图' }}</button>
            <button @click="showCustomCreator = true">🧑‍✈️ 自建人物档案库</button>
            <button @click="goSetupLobby">🗺 切换剧本大厅</button>
            <button class="danger" @click="goTitle">🚪 返回标题画面</button>
          </div>
        </div>
      </div>
    </header>

    <!-- 左侧「我的职责台」（严格按 T1 / T2 / T3 / T4 四阶官职动态切换，彻底杜绝少尉越权控全军！） -->
    <aside v-if="viewMode === 'galaxy'" class="sv2-left-drawer" :data-left-tier="authority.tier">
      <!-- ▸ T1 基层尉官 / T2 校官与舰队幕僚 专属职责台 -->
      <template v-if="authority.tier <= 2">
        <!-- 本月直属上司军令卡片 -->
        <div v-if="activeDirective" class="sv2-directive-box" :class="{ done: activeDirective.completed }" data-superior-directive>
          <div class="sv2-panel-head">
            <span>📜 本月上司军令</span>
            <small :class="activeDirective.completed ? 'sv2-ok' : 'sv2-hint-gold'">
              {{ activeDirective.completed ? '✓ 已圆满完成' : `赏功 +${activeDirective.rewardMerits}` }}
            </small>
          </div>
          <div class="sv2-dir-title">{{ activeDirective.title }}</div>
          <p class="sv2-dir-desc">{{ activeDirective.description }}</p>
          <div class="sv2-dir-foot">
            <small>签发：{{ activeDirective.issuerName }}（{{ activeDirective.issuerRank }}）</small>
            <button
              v-if="!activeDirective.completed"
              class="sv2-inline-btn staff"
              @click="focusDirectiveTarget"
            >
              前往执行 →
            </button>
          </div>
        </div>

        <!-- 若 T2 担任某主力舰队副官：显示直属长官舰队状态 + 参谋献策入口 -->
        <div v-if="authority.tier === 2 && servingFleet" class="sv2-ensign-box" data-serving-fleet-card>
          <div class="sv2-panel-head">
            <span>⚓ 随军服役 · 参谋副官</span>
            <small class="sv2-hint-gold">{{ totalShips(servingFleet.composition).toLocaleString() }}艘</small>
          </div>
          <div class="sv2-fl-top" style="margin-bottom:4px;">
            <b>{{ servingFleet.name }}</b>
            <span class="sv2-tag idle">{{ servingFleet.admiral.name }} 司令</span>
          </div>
          <div class="sv2-ensign-sub">
            现驻「{{ sysName(servingFleet.currentNodeId) }}」· 副官 {{ servingFleet.staff.length }}/5（战力 +{{ fleetPowerBonus(servingFleet) }}%）
          </div>
          <div class="sv2-ensign-btns">
            <button class="sv2-btn mini" @click="selectStarNode(servingFleet.currentNodeId)">📍 定位本舰队</button>
            <button class="sv2-btn mini gold" @click="openCareerHub('social')">🤝 拜谒司令</button>
          </div>
        </div>

        <!-- 基层实战历练 + 申请调任主力幕僚（T1→T2） -->
        <div class="sv2-ensign-box" data-junior-duty-panel>
          <div class="sv2-panel-head">
            <span>★ {{ authority.tier === 1 ? '驻地执勤与基层实战' : '校官实战与晋升路径' }}</span>
            <small class="sv2-hint-gold">准将授 6,000 舰</small>
          </div>
          <div class="sv2-ensign-sub">
            驻地：<b>{{ sysName(career?.garrisonNodeId ?? 56) }}</b> · 实战 {{ career?.ensignMissionsCompleted ?? 0 }} 场 · 举荐 {{ career?.recommendations ?? 0 }} 封
          </div>
          <div class="sv2-ensign-btns">
            <button class="sv2-btn mini" :disabled="ap <= 0 || (career?.woundedMonthsLeft ?? 0) > 0" @click="launchEnsignMission('patrol_pirates')">
              ⚔ 巡逻清剿 (-1 AP)
            </button>
            <button class="sv2-btn mini gold" :disabled="ap <= 0 || (career?.woundedMonthsLeft ?? 0) > 0" @click="launchEnsignMission('flank_escort')">
              ★ 随军侧翼 (-1 AP)
            </button>
          </div>
          <button
            v-if="authority.canApplyStaffTransfer"
            class="sv2-btn mini w-full"
            style="margin-top:6px;"
            :class="{ gold: canApplyStaffTransferNow }"
            @click="openStaffTransferModal"
          >
            {{ canApplyStaffTransferNow ? '🎖 申请调任主力舰队幕僚 (T1→T2)' : '🔒 调任主力幕僚（需260功勋 / 上尉 / 1举荐）' }}
          </button>
        </div>
      </template>

      <!-- ▸ T3 独立提督：仅直辖本人专属舰队 + 友军协同电报列表 -->
      <template v-else-if="authority.tier === 3">
        <div class="sv2-fleet-list" data-t3-command-panel>
          <div class="sv2-panel-head">
            <span>★ 我的直辖大舰队（{{ controllableFleets.length }} 支）</span>
            <small class="sv2-hint-gold">右键星图下达出征</small>
          </div>
          <div
            v-for="fl in controllableFleets"
            :key="fl.id"
            class="sv2-fleet-card"
            :class="{ active: activeFleetId === fl.id }"
            @click="selectFleet(fl.id)"
          >
            <img :src="resolveOfficerPortrait(fl.admiral)" class="sv2-fl-avatar" alt="" />
            <div class="sv2-fl-body">
              <div class="sv2-fl-top">
                <b>{{ fl.name }}</b>
                <span class="sv2-fl-ships">{{ totalShips(fl.composition).toLocaleString() }}/{{ engine.getFleetMaxCap(fl.id).toLocaleString() }}艘</span>
              </div>
              <div class="sv2-fl-sub">
                <span>{{ fl.admiral.name }} · {{ fl.admiral.flagshipName || '标准旗舰' }}</span>
                <span>士气 {{ Math.round(fl.morale) }}% · 补给 {{ Math.round(fl.supply) }}%</span>
              </div>
              <div class="sv2-fl-staff">
                <template v-if="fl.staff && fl.staff.length > 0">
                  副官 {{ fl.staff.length }}/5（+{{ fleetPowerBonus(fl) }}%）：{{ fl.staff.map((s) => s.name).join('、') }}
                </template>
                <template v-else>
                  副官 0/5（可任命最多 5 名幕僚提升战力）
                </template>
              </div>
              <div class="sv2-fl-status">
                <span v-if="fl.march" class="sv2-tag march">
                  行军 → {{ sysName(fl.march.toNodeId) }} ({{ Math.round(fl.march.progress * 100) }}%)
                </span>
                <span v-else-if="fl.recoveryDays > 0" class="sv2-tag warn">整补中 ({{ fl.recoveryDays }}天)</span>
                <span v-else class="sv2-tag idle">驻守 {{ sysName(fl.currentNodeId) }}</span>
                <button class="sv2-inline-btn staff" :data-open-staff-fleet="fl.id" @click.stop="openHeadquarters('shipyard', fl.id)">
                  ⚓ 船坞整编
                </button>
              </div>
            </div>
          </div>

          <!-- 可折叠友军联络表（只读态势 + 协同作战电报，绝不可上帝强拖友军！） -->
          <div class="sv2-ally-toggle-head" @click="showAllyFleetsDrawer = !showAllyFleetsDrawer">
            <span>📡 同阵营友军主力（{{ alliedAiFleets.length }} 支 · AI自主行动）</span>
            <small>{{ showAllyFleetsDrawer ? '收起 ▲' : '展开电联 ▼' }}</small>
          </div>
          <template v-if="showAllyFleetsDrawer">
            <div v-for="afl in alliedAiFleets" :key="afl.id" class="sv2-ally-mini-card">
              <div class="sv2-fl-top">
                <b>{{ afl.name }}</b>
                <span class="sv2-fl-ships">{{ totalShips(afl.composition).toLocaleString() }}艘</span>
              </div>
              <div class="sv2-fl-status">
                <span class="sv2-tag idle">{{ afl.admiral.name }} · {{ sysName(afl.currentNodeId) }}</span>
                <button
                  class="sv2-inline-btn staff"
                  :disabled="ap <= 0 || !selectedSystem"
                  :title="selectedSystem ? `发协同电报请其策应「${selectedSystem.name}」` : '请先在星图点选目标星系'"
                  @click="sendTelegramToAlly(afl.id)"
                >
                  📡 电邀策应
                </button>
              </div>
            </div>
          </template>
        </div>
      </template>

      <!-- ▸ T4 军政最高层（元帅 / 三长官 / 同盟最高司令）：全阵营舰队总调度台 -->
      <template v-else>
        <div class="sv2-fleet-list" data-t4-supreme-panel>
          <div class="sv2-panel-head">
            <span>👑 最高统帅部 · 全军总调（{{ controllableFleets.length }} 支）</span>
            <small class="sv2-hint-gold">右键星图总调全军</small>
          </div>
          <div
            v-for="fl in controllableFleets"
            :key="fl.id"
            class="sv2-fleet-card"
            :class="{ active: activeFleetId === fl.id }"
            @click="selectFleet(fl.id)"
          >
            <img :src="resolveOfficerPortrait(fl.admiral)" class="sv2-fl-avatar" alt="" />
            <div class="sv2-fl-body">
              <div class="sv2-fl-top">
                <b>{{ fl.name }}</b>
                <span class="sv2-fl-ships">{{ totalShips(fl.composition).toLocaleString() }}/{{ engine.getFleetMaxCap(fl.id).toLocaleString() }}艘</span>
              </div>
              <div class="sv2-fl-sub">
                <span>{{ fl.admiral.name }} · {{ fl.admiral.flagshipName || '标准旗舰' }}</span>
                <span>士气 {{ Math.round(fl.morale) }}% · 补给 {{ Math.round(fl.supply) }}%</span>
              </div>
              <div class="sv2-fl-staff">
                <template v-if="fl.staff && fl.staff.length > 0">
                  副官 {{ fl.staff.length }}/5（+{{ fleetPowerBonus(fl) }}%）：{{ fl.staff.map((s) => s.name).join('、') }}
                </template>
                <template v-else>
                  副官 0/5（可统筹调配全阵营幕僚）
                </template>
              </div>
              <div class="sv2-fl-status">
                <span v-if="fl.march" class="sv2-tag march">
                  行军 → {{ sysName(fl.march.toNodeId) }} ({{ Math.round(fl.march.progress * 100) }}%)
                </span>
                <span v-else-if="fl.recoveryDays > 0" class="sv2-tag warn">整补中 ({{ fl.recoveryDays }}天)</span>
                <span v-else class="sv2-tag idle">驻守 {{ sysName(fl.currentNodeId) }}</span>
                <button class="sv2-inline-btn staff" :data-open-staff-fleet="fl.id" @click.stop="openHeadquarters('shipyard', fl.id)">
                  ⚓ 船坞整编
                </button>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- 银河战局公报（全阶层共有，随时掌握帝国与同盟前线真实动态！） -->
      <div class="sv2-chronicle">
        <div class="sv2-panel-head"><span>📰 银河战局公报</span></div>
        <div class="sv2-log-list">
          <div v-for="ev in chronicle.slice(0, 10)" :key="ev.id" class="sv2-log-row" :class="ev.tone">
            <span class="sv2-log-date">{{ ev.dateLabel.replace('宇宙历 ', '') }}</span>
            <span>{{ ev.text }}</span>
          </div>
        </div>
      </div>
    </aside>

    <!-- 右侧精简抽屉：星系详情、5 指标 4 档演化与月度 AP 内政行动 -->
    <aside v-if="selectedSystem" class="sv2-right-drawer">
      <div class="sv2-sys-head">
        <div>
          <div class="sv2-sys-title">
            {{ selectedSystem.id === 99 ? '太阳系（地球）' : selectedSystem.name }}
            <span class="sv2-tier-badge">Tier {{ selectedSystem.visualTier }}</span>
          </div>
          <div class="sv2-sys-sub">
            {{ ownerCn(selectedSystem.owner) }} · {{ regionCn(selectedSystem.region) }}
            <span v-if="selectedSystem.inSupply" class="sv2-ok"> · 补给畅通</span>
            <span v-else-if="selectedSystem.owner !== 'neutral'" class="sv2-warn"> · 补给中断</span>
          </div>
          <div class="sv2-star-meta">
            <i class="sv2-star-dot" :style="{ background: hexCss(selectedSystem.starColorHex) }"></i>
            <span>{{ selectedSystem.starName }} · 共 {{ selectedSystem.planets.length }} 颗天体</span>
          </div>
        </div>
        <div class="sv2-sys-head-btns">
          <button v-if="viewMode === 'galaxy'" class="sv2-btn mini" title="星图拉近欣赏多行星公转" @click="focusSelectedOnGalaxy">拉近星系</button>
          <button v-if="viewMode === 'galaxy'" class="sv2-btn mini gold" @click="enterPlanetCloseup(selectedSystem.id, activePlanet?.id)">进入轨道</button>
          <button v-else class="sv2-btn mini" @click="exitOrbitView">返回星图</button>
        </div>
      </div>

      <!-- 星系内多行星列表（4EX 原作全实名行星 + 太阳系八大行星，点击直切 3D 轨道天体！） -->
      <div v-if="selectedSystem.planets.length > 0" class="sv2-planets-box">
        <div class="sv2-sec-label">星系公转天体（{{ selectedSystem.planets.length }} 颗 · 点击切换检视）</div>
        <div class="sv2-planets-list">
          <button
            v-for="pl in selectedSystem.planets"
            :key="pl.id"
            class="sv2-planet-row"
            :data-planet-id="pl.id"
            :class="{ active: activePlanet?.id === pl.id, inhabited: pl.habitable }"
            @click="selectSystemPlanet(pl.id)"
            @dblclick="enterPlanetCloseup(selectedSystem.id, pl.id)"
          >
            <span class="sv2-pl-orb" :class="{ ringed: pl.hasRing, fort: pl.kind === 'iserlohn' || pl.kind === 'geiersburg' || pl.kind === 'sub_fortress' }" :style="{ background: hexCss(pl.colorHex) }"></span>
            <span class="sv2-pl-info">
              <b>{{ pl.name }}<i v-if="pl.hasMoon" class="sv2-pl-moon">含月球</i></b>
              <small>{{ pl.subtitle }}</small>
            </span>
            <span class="sv2-pl-orbit">#{{ pl.orbitIndex }}</span>
          </button>
        </div>
      </div>

      <!-- 5 指标受战略战争迷雾保护：仅己方或已侦明（full）星系可见内部建设指标 -->
      <div v-if="selectedNodeIntel === 'full'" class="sv2-metrics-grid" data-intel-level="full">
        <div class="sv2-metric"><span>繁荣</span><div class="sv2-bar"><i :style="{ width: selectedSystem.economy + '%' }"></i></div><b>{{ selectedSystem.economy }}</b></div>
        <div class="sv2-metric"><span>治安</span><div class="sv2-bar sec"><i :style="{ width: selectedSystem.security + '%' }"></i></div><b>{{ selectedSystem.security }}</b></div>
        <div class="sv2-metric"><span>工业</span><div class="sv2-bar ind"><i :style="{ width: selectedSystem.industry + '%' }"></i></div><b>{{ selectedSystem.industry }}</b></div>
        <div class="sv2-metric"><span>城防</span><div class="sv2-bar def"><i :style="{ width: selectedSystem.defense + '%' }"></i></div><b>{{ selectedSystem.defense }}</b></div>
        <div class="sv2-metric"><span>民心</span><div class="sv2-bar mor"><i :style="{ width: selectedSystem.morale + '%' }"></i></div><b>{{ selectedSystem.morale }}</b></div>
      </div>
      <div v-else class="sv2-fog-box" :data-intel-level="selectedNodeIntel">
        <div class="sv2-fog-title">
          {{ selectedNodeIntel === 'radar' ? '📡 前线哨戒预警 · 内部情报未明' : '🔒 战略战争迷雾 · 敌腹地情报未知' }}
        </div>
        <p class="sv2-fog-desc">
          {{ selectedNodeIntel === 'radar'
            ? '仅掌握该星系公开天文星图与外围跃迁热源；展开情报侦察工作即可在 3 个月内彻底看清敌军编制与指标。'
            : '该星系距我方防线较远，无法直接窥探敌军兵力与星球内部指标。请推进战线、逐跳展开情报侦察或经费沙情报网渗透。' }}
        </p>
        <button
          v-if="canReconSelectedNode"
          class="sv2-btn gold w-full"
          data-recon-btn
          :disabled="ap <= 0"
          @click="runReconOnSelected"
        >
          🔍 展开情报工作侦察 (-1 AP · 3个月透明)
        </button>
      </div>

      <!-- 驻留该星系的舰队（严格遵循战争迷雾 + 职权开战校验！） -->
      <div v-if="visibleSelectedNodeFleets.length > 0 || selectedNodeHasRadarEnemy" class="sv2-node-fleets">
        <div class="sv2-sec-label">
          <template v-if="visibleSelectedNodeFleets.length > 0">星系已明驻军（{{ visibleSelectedNodeFleets.length }} 支）</template>
          <template v-else>前线雷达探测</template>
        </div>
        <div v-if="selectedNodeContested && canEngageSelectedNode" class="sv2-contested-cta" data-can-engage-cta>
          <div class="sv2-contested-msg">
            {{ selectedNodePlayerPresent
              ? `⚔ 强制接敌待决：我军已在「${selectedSystem.name}」与敌军进入射程（推进推演即强制开火）`
              : `📡 统帅部前线急电：「${selectedSystem.name}」双方主力已正面接敌（启动推演即全面打响）` }}
          </div>
          <button class="sv2-btn gold w-full" data-open-encounter-btn @click="engageSelectedContestedNode">
            {{ selectedNodePlayerPresent
              ? '⚔ 进入战前指挥台（亲临 3D / 快速演算 / 撤退）'
              : '📡 裁定前线战事（越级 3D 指挥 / 委任演算）' }}
          </button>
        </div>
        <div v-else-if="selectedNodeContested && selectedNodeIntel !== 'fog'" class="sv2-remote-clash-note" data-remote-clash-note>
          📡 双方主力正于「{{ selectedSystem.name }}」星域对峙（非你直辖战区，启动实时推演后将由前线提督自主开战并播报军报）。
        </div>
        <div v-if="selectedNodeHasRadarEnemy" class="sv2-radar-contact-row" data-radar-contact>
          <span>📡 监测到敌方舰队跃迁热源</span>
          <b>编制未知</b>
        </div>
        <div v-for="fl in visibleSelectedNodeFleets" :key="fl.id" class="sv2-mini-fleet" :class="fl.faction">
          <b>{{ fl.name }}</b>
          <span>{{ totalShips(fl.composition).toLocaleString() }} 艘</span>
        </div>
      </div>

      <!-- 快捷发兵 / 参谋献策（按职权严格隔离！） -->
      <div v-if="canControlActiveFleet && selectedSystem.id !== activeFleetNodeId" class="sv2-dispatch-box">
        <button class="sv2-btn gold w-full" @click="dispatchActiveFleetTo(selectedSystem.id)">
          ➤ 命令【{{ activeFleetName }}】跃迁进军「{{ selectedSystem.name }}」
        </button>
      </div>
      <div v-else-if="authority.canProposeToSuperior && servingFleet && selectedSystem.id !== servingFleet.currentNodeId" class="sv2-dispatch-box">
        <button class="sv2-btn gold w-full" :disabled="ap <= 0" @click="doProposeToSuperior(selectedSystem.id)">
          💡 向司令【{{ servingFleet.admiral.name }}】献策进军「{{ selectedSystem.name }}」(-1 AP)
        </button>
      </div>

      <!-- 据点与防区政务快捷入口（深度政务、三大基地与 3D 船坞均在据点六大部门内展开，星图保持清爽！） -->
      <div v-if="selectedSystem.owner === playerFaction && selectedSystem.kind !== 'empty'" class="sv2-ap-box">
        <template v-if="canGovernSelectedNode">
          <div class="sv2-sec-label">驻地/防区据点（剩余 AP {{ ap }}/{{ maxAp }}）</div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            <button class="sv2-btn gold w-full" data-enter-hq-hub @click="openHeadquarters('hub')">
              🏛 进入「{{ selectedSystem.name }}」据点 · 六大部门大厅
            </button>
            <button
              v-if="activeIncident && activeIncident.nodeId === selectedSystem.id"
              class="sv2-btn w-full"
              @click="openOrTriggerPlanetIncident"
            >
              ⚡ 立即处置本星系突发急报！
            </button>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
              <button class="sv2-btn" @click="openHeadquarters('chancellery')">
                🏛 总督府/军务省
              </button>
              <button class="sv2-btn" @click="openHeadquarters('shipyard')">
                ⚓ 3D 星际船坞
              </button>
            </div>
          </div>
        </template>
        <div v-else class="sv2-scope-note">
          📌 非本人管辖防区：当前任「{{ authority.officeTitle }}」，可点底部「🏛 进入据点大厅」返回「{{ sysName(career?.garrisonNodeId ?? 56) }}」办理军政。
        </div>
      </div>

      <!-- 伊谢尔伦要塞专属：主炮「雷神之锤」与液态金属受击演习控制台 -->
      <div v-if="viewMode === 'orbit' && activePlanet?.landmark === 'iserlohn'" class="sv2-ap-box">
        <div class="sv2-sec-label">伊谢尔伦要塞 · 超巨型粒子主炮与流体装甲</div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button
            class="sv2-btn thor w-full"
            :class="{ firing: thorFiring }"
            :disabled="thorFiring"
            @click="fireIserlohnThorHammer"
          >
            <span>⚡ {{ thorFiring ? thorLabel : '启动雷神之锤（Thor Hammer）齐射演出' }}</span>
            <i v-if="thorFiring" class="sv2-thor-prog" :style="{ width: Math.round(thorProgress * 100) + '%' }"></i>
          </button>
          <button
            class="sv2-btn w-full"
            :class="{ active: fortressHitDemoActive }"
            @click="triggerFortressHitDemo"
          >
            🛡 {{ fortressHitDemoActive ? '敌火齐射模拟中 · 液态金属波纹荡漾' : '模拟敌火受击 · 检视液态金属波纹荡漾' }}
          </button>
        </div>
      </div>

      <!-- 海尼森/巴拉特专属：「女神的首饰」12 卫星防御网 + 杨威利奇策冰块突袭控制台 -->
      <div v-if="viewMode === 'orbit' && activePlanet?.landmark === 'artemis_necklace'" class="sv2-ap-box">
        <div class="sv2-sec-label">海尼森轨道防御系统 · 女神的首饰（12 联迎击卫星）</div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button
            class="sv2-btn artemis w-full"
            :class="{ firing: artemisFiring }"
            :disabled="artemisFiring || yangIceFiring"
            @click="fireArtemisNecklaceDrill"
          >
            <span>✦ {{ artemisFiring ? artemisLabel : '启动 12 卫星全向迎击演习' }}</span>
            <i v-if="artemisFiring" class="sv2-artemis-prog" :style="{ width: Math.round(artemisProgress * 100) + '%' }"></i>
          </button>
          <button
            class="sv2-btn thor w-full"
            :class="{ firing: yangIceFiring }"
            :disabled="yangIceFiring || artemisFiring"
            @click="fireYangIceAssault"
          >
            <span>🧊 {{ yangIceFiring ? yangIceLabel : '杨威利奇策 · 12 冰块同步摧毁演出' }}</span>
            <i v-if="yangIceFiring" class="sv2-thor-prog" :style="{ width: Math.round(yangIceProgress * 100) + '%' }"></i>
          </button>
          <button class="sv2-btn w-full" :class="{ active: artemisInspect }" :disabled="yangIceFiring" @click="toggleArtemisCloseup">
            {{ artemisInspect ? '↩ 切回海尼森低轨全景' : '🔍 切换 1 号迎击卫星近景特写' }}
          </button>
        </div>
      </div>

      <!-- 布朗胥百克 / 秃鹰之城专属：经典老版 OVA 45km 要塞与「秃鹰之钩（100埃 740兆瓦超X光炮）」控制台 -->
      <div v-if="viewMode === 'orbit' && activePlanet?.landmark === 'geiersburg'" class="sv2-ap-box">
        <div class="sv2-sec-label">秃鹰之城（帝国要塞 · 45km · 16,000舰）</div>
        <div class="sv2-fezzan-info">
          主炮「秃鹰之钩（Geierklaue）」：<b>100埃 · 740兆瓦超X光炮</b>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button
            class="sv2-btn geier w-full"
            :class="{ firing: geierFiring }"
            :disabled="geierFiring"
            @click="fireGeiersburgCannon"
          >
            <span>⚡ {{ geierFiring ? geierLabel : '启动秃鹰之钩（超X光炮）五段演出' }}</span>
            <i v-if="geierFiring" class="sv2-geier-prog" :style="{ width: Math.round(geierProgress * 100) + '%' }"></i>
          </button>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
            <button class="sv2-btn" :class="{ active: geierInspect === 'capsule' }" @click="toggleGeiersburgCloseup('capsule')">
              {{ geierInspect === 'capsule' ? '↩ 返回全景' : '🛰 胶囊舱与泊港井' }}
            </button>
            <button class="sv2-btn" :class="{ active: geierInspect === 'meridian' }" @click="toggleGeiersburgCloseup('meridian')">
              {{ geierInspect === 'meridian' ? '↩ 返回全景' : '🧭 侧视跨极主脊' }}
            </button>
          </div>
          <button class="sv2-btn w-full" :class="{ active: geierInspect === 'cannon' }" @click="toggleGeiersburgCloseup('cannon')">
            {{ geierInspect === 'cannon' ? '↩ 切回秃鹰之城英雄全景' : '🔍 检视「秃鹰之钩」阶梯主炮垒' }}
          </button>
          <button class="sv2-btn w-full" :class="{ active: fortressHitDemoActive }" @click="triggerFortressHitDemo">
            🛡 {{ fortressHitDemoActive ? '敌火齐射模拟中 · 液态波纹+装甲护盾' : '模拟敌火受击 · 检视液态波纹与护盾' }}
          </button>
        </div>
      </div>

      <!-- 费沙自治领专属中立外交（仅 T3 购情报 / T4 借道大外交解锁） -->
      <div v-if="selectedSystem.landmark === 'fezzan'" class="sv2-ap-box">
        <div class="sv2-sec-label">费沙自治领 · 暗流商贸与回廊外交</div>
        <div class="sv2-fezzan-info">
          我方回廊通行权：<b>{{ hasFezzanPassage ? '已授权畅通' : '未授权（封锁）' }}</b>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button
            v-if="!hasFezzanPassage && authority.canConductNationalFezzan"
            class="sv2-btn gold w-full"
            :disabled="ap <= 0"
            @click="doPlanetAction('fezzan_deal')"
          >
            消耗 1 AP · 签订费沙借道密约
          </button>
          <button
            v-if="authority.canBuyFezzanIntel || authority.canConductNationalFezzan"
            class="sv2-btn w-full"
            @click="openFezzanCouncil('fezzan')"
          >
            💎 {{ authority.canConductNationalFezzan ? '进入费沙黑市 / 情报 / 战时借贷中枢' : '进入费沙商馆采购敌军绝密军情' }}
          </button>
          <div v-else class="sv2-scope-note">
            🔒 费沙外交与黑市情报仅独立提督（T3）以上军官可接触；基层军官请使用「情报工作」侦察前线。
          </div>
        </div>
      </div>
    </aside>

    <!-- 底部「驻地据点六大部门直达坞」（统一收编全部政务/船坞/演训/情报/官邸/战史入口，清爽清晰！） -->
    <nav v-if="viewMode === 'galaxy'" class="sv2-command-dock" :data-dock-tier="authority.tier">
      <div class="sv2-dock-role">
        <span class="sv2-dock-badge" :class="'t' + authority.tier">{{ authority.tierCode }}</span>
        <b>{{ sysName(career?.garrisonNodeId ?? 56) }}据点</b>
      </div>

      <button class="sv2-dock-btn gold" data-dock-hq-hub @click="openHeadquarters('hub')">
        <span>🏛</span>
        <b>六大部门大厅</b>
      </button>

      <button class="sv2-dock-btn cyan" data-dock-shipyard @click="openHeadquarters('shipyard')">
        <span>⚓</span>
        <b>3D 星际船坞</b>
      </button>

      <button class="sv2-dock-btn" data-dock-ops @click="openHeadquarters('operations')">
        <span>⚔</span>
        <b>作战演训室</b>
      </button>

      <button class="sv2-dock-btn" data-dock-intel @click="openHeadquarters('intelligence')">
        <span>🛰</span>
        <b>情报与费沙</b>
      </button>

      <button class="sv2-dock-btn" data-dock-social @click="openHeadquarters('mansions')">
        <span>🏡</span>
        <b>军官官邸</b>
      </button>

      <button class="sv2-dock-btn" data-dock-profile @click="openHeadquarters('archives')">
        <span>📜</span>
        <b>战史履历</b>
      </button>

      <button class="sv2-dock-btn cyan" @click="focusGarrison">
        <span>🔭</span>
        <b>低轨实景</b>
      </button>
    </nav>
    <div v-else class="sv2-hint-bar">
      鼠标拖拽旋转行星轨道视角 ｜ 右侧投入月度 AP 实时观看都会灯网、空间站与船坞生长 ｜ 点击上方切换「晨昏线 / 昼景 / 夜景灯网」
    </div>

    <!-- Toast 提示 -->
    <div v-if="toastText" class="sv2-toast">{{ toastText }}</div>

    <!-- 遭遇战自动暂停弹窗：亲临 TacticalV2 或 自动演算 -->
    <div v-if="pendingEncounter" class="sv2-modal-mask" data-encounter-modal>
      <div class="sv2-enc-card" :class="pendingEncounter.involvement">
        <div class="sv2-enc-kicker">
          {{ pendingEncounter.involvement === 'frontline_mandatory'
            ? `⚔ 正面接敌 · 强制参战 · ${pendingEncounter.triggeredDateLabel}`
            : `📡 最高统帅部前线急电 · ${pendingEncounter.triggeredDateLabel}` }}
        </div>
        <div class="sv2-enc-title">{{ pendingEncounter.nodeName }}星域遭遇战</div>
        <div class="sv2-enc-banner" :class="pendingEncounter.involvement" data-encounter-banner>
          <template v-if="pendingEncounter.involvement === 'frontline_mandatory'">
            你所在的 <b>{{ pendingEncounter.playerFleetLabel }}</b> 已在「{{ pendingEncounter.nodeName }}」与敌军主力进入射界，战斗已无法回避！请即刻下达作战指令：
          </template>
          <template v-else>
            前线「{{ pendingEncounter.nodeName }}」敌我主力已正式交火！你作为最高统帅统筹全军，可选择越级亲临 3D 指挥，或委任前线提督自主决战：
          </template>
        </div>
        <div class="sv2-enc-map">
          战场地图：<b>{{ pendingEncounter.mapId === 'iserlohn' ? '伊谢尔伦要塞回廊（含雷神之锤！）' : (pendingEncounter.mapId === 'geiersburg' ? '秃鹰之城要塞防线（含秃鹰之钩超X光炮！）' : (pendingEncounter.mapId === 'artemis_necklace' ? '海尼森轨道防线（女神的首饰 12 卫星阵！）' : '动态随机立体星域')) }}</b>
        </div>
        <div class="sv2-enc-sides">
          <div class="sv2-enc-side empire">
            <div class="sv2-enc-side-head">银河帝国参战（{{ encEmpireFleets.length }} 支）</div>
            <div v-for="fl in encEmpireFleets" :key="fl.id" class="sv2-enc-fl">
              <img :src="resolveOfficerPortrait(fl.admiral)" class="sv2-enc-avatar" alt="" />
              <div>
                <b>{{ fl.admiral.name }}</b>
                <small>{{ fl.admiral.flagshipName || '旗舰' }} · {{ totalShips(fl.composition).toLocaleString() }}艘</small>
              </div>
            </div>
          </div>
          <div class="sv2-enc-vs">VS</div>
          <div class="sv2-enc-side alliance">
            <div class="sv2-enc-side-head">自由行星同盟参战（{{ encAllianceFleets.length }} 支）</div>
            <div v-for="fl in encAllianceFleets" :key="fl.id" class="sv2-enc-fl">
              <img :src="resolveOfficerPortrait(fl.admiral)" class="sv2-enc-avatar" alt="" />
              <div>
                <b>{{ fl.admiral.name }}</b>
                <small>{{ fl.admiral.flagshipName || '旗舰' }} · {{ totalShips(fl.composition).toLocaleString() }}艘</small>
              </div>
            </div>
          </div>
        </div>
        <div class="sv2-enc-actions">
          <button class="sv2-btn gold big" data-enc-enter-3d @click="enterTacticalV2Battle">
            {{ pendingEncounter.involvement === 'frontline_mandatory'
              ? '★ 亲临舰桥 · 进入 3D 舰队决战'
              : '★ 越级亲临指挥 · 接管 3D 决战' }}
          </button>
          <button class="sv2-btn big" data-enc-auto-resolve @click="autoResolveBattle">
            {{ pendingEncounter.involvement === 'frontline_mandatory'
              ? '⚡ 委任快速演算（跳过 3D 自动结算）'
              : '⚡ 委任前线提督自主决战（快速演算）' }}
          </button>
        </div>
        <!-- 4EX 正统战略撤退行（仅本人在场遭遇战展示：有退路且具指挥权可带损撤退，随军副官/背水绝境给出明确军规说明） -->
        <div v-if="pendingEncounter.involvement === 'frontline_mandatory'" class="sv2-enc-retreat-row">
          <button
            v-if="pendingEncounter.canRetreat"
            class="sv2-btn sv2-enc-retreat-btn"
            data-enc-retreat
            @click="retreatFromBattle"
          >
            🏳 战略撤退至「{{ pendingEncounter.retreatTargetNodeName }}」（脱离接触 · 殿后战损约 10% · 士气 -16）
          </button>
          <div v-else class="sv2-enc-retreat-locked" data-enc-retreat-locked>
            🔒 不可撤退：{{ pendingEncounter.retreatBlockedReason }}
          </div>
        </div>
        <!-- 仅开局首月未启动推演前，允许先暂缓看一眼星图/整编副官；点击启动实时推演即强制弹回，绝不可跳过！ -->
        <div v-if="pendingEncounter.canDeferToMap" class="sv2-enc-defer-row">
          <button type="button" class="sv2-enc-defer-btn" data-enc-defer @click="deferBattleToMap">
            暂缓开火 · 先检视星图与舰队整编（点击「结束本月·启动实时推演」即强制交战）
          </button>
        </div>
      </div>
    </div>

    <!-- 剧本、阵营与主角模式选择弹窗（支持 4 剧本 + 自定义人物出战 + 多角色共存） -->
    <div v-if="showNewCampaignModal" class="sv2-modal-mask" @click.self="showNewCampaignModal = false">
      <div class="sv2-enc-card sv2-setup-card">
        <div class="sv2-enc-title">选择银河大战略剧本与主角</div>
        <div class="sv2-sc-list">
          <button
            v-for="sc in SCENARIOS"
            :key="sc.id"
            class="sv2-sc-btn"
            :class="{ active: pickScenarioId === sc.id }"
            @click="pickScenarioId = sc.id"
          >
            <b>{{ sc.name }} <em v-if="sc.recommendedForCustom" class="sv2-rec-tag">推荐自建人物</em></b>
            <small>{{ sc.subtitle }}</small>
          </button>
        </div>

        <div class="sv2-fac-pick">
          <button class="sv2-btn" :class="{ gold: pickFaction === 'empire' }" @click="setPickFaction('empire')">效忠银河帝国</button>
          <button class="sv2-btn" :class="{ active: pickFaction === 'alliance' }" @click="setPickFaction('alliance')">效忠自由行星同盟</button>
        </div>

        <div class="sv2-protag-box">
          <div class="sv2-protag-head">
            <span>选择出战主角</span>
            <button class="sv2-btn mini gold" @click="openCreatorFromSetup">+ 创建/管理自定义人物（{{ customOfficers.length }}）</button>
          </div>
          <div class="sv2-protag-list">
            <button
              class="sv2-protag-chip"
              :class="{ active: pickCustomOfficerId === null }"
              @click="pickCustomOfficerId = null"
            >
              <b>原著默认主角</b>
              <small>{{ pickFaction === 'empire' ? (pickScenarioId === 'academy_793' ? '缪拉（少尉）' : '莱因哈特') : (pickScenarioId === 'academy_793' ? '敏兹（少尉）' : '杨威利') }}</small>
            </button>
            <button
              v-for="co in factionCustomOfficers"
              :key="co.id"
              class="sv2-protag-chip"
              :class="{ active: pickCustomOfficerId === co.id }"
              @click="pickCustomOfficerId = co.id"
            >
              <img :src="resolveOfficerPortrait(co)" class="sv2-chip-ava" alt="" />
              <span>
                <b>{{ co.name }}</b>
                <small>{{ co.startingRank }} · {{ co.flagshipName }}</small>
              </span>
            </button>
          </div>
          <label class="sv2-checkbox-row">
            <input v-model="pickIncludeRoster" type="checkbox" />
            <span>启用「多自建人物库同局共存」（其余自建角色将作为同僚/敌将登场）</span>
          </label>
        </div>

        <div class="sv2-enc-actions">
          <button class="sv2-btn gold big" @click="confirmStartNewCampaign">★ 开启新征程</button>
          <button class="sv2-btn" @click="showNewCampaignModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- M4 星球突发事件链抉择弹窗 -->
    <div v-if="showIncidentModal && activeIncident" class="sv2-modal-mask" @click.self="showIncidentModal = false">
      <div class="sv2-enc-card sv2-inc-card">
        <div class="sv2-enc-kicker">
          📜 星球治理突发急报 · {{ activeIncident.dateLabel }} · {{ activeIncident.nodeName }}
        </div>
        <div class="sv2-enc-title">{{ activeIncident.title }}</div>
        <p class="sv2-inc-desc">{{ activeIncident.description }}</p>
        <div class="sv2-inc-choices">
          <button
            v-for="ch in activeIncident.choices"
            :key="ch.id"
            class="sv2-inc-btn"
            @click="choosePlanetIncident(ch.id)"
          >
            <div class="sv2-inc-ch-top">
              <b>➤ {{ ch.label }}</b>
              <span v-if="ch.bonusTag" class="sv2-bonus-pill">{{ ch.bonusTag }}</span>
            </div>
            <small>{{ ch.hint }}</small>
          </button>
        </div>
        <div class="sv2-enc-actions" style="margin-top: 12px;">
          <button class="sv2-btn mini" @click="showIncidentModal = false">暂缓处置（稍后从顶部急报按钮打开）</button>
        </div>
      </div>
    </div>

    <!-- M3 历史引力 + IF 分岔重大转折弹窗 -->
    <div v-if="pendingHistoryEvent" class="sv2-modal-mask">
      <div class="sv2-enc-card sv2-hist-card" :class="pendingHistoryEvent.resolvedBranch">
        <div class="sv2-enc-kicker">
          {{ pendingHistoryEvent.resolvedBranch === 'if_fork' ? '✦ 历史 IF 分岔触发 · 银河命运改写' : '◆ 历史引力转折节点' }} · {{ pendingHistoryEvent.eraLabel }}
        </div>
        <div class="sv2-enc-title">{{ pendingHistoryEvent.title }}</div>
        <div v-if="pendingHistoryEvent.forkReason" class="sv2-fork-banner">
          ⚡ 分岔诱因：{{ pendingHistoryEvent.forkReason }}
        </div>
        <p class="sv2-inc-desc">{{ pendingHistoryEvent.description }}</p>
        <div class="sv2-inc-choices">
          <button
            v-for="ch in pendingHistoryEvent.choices"
            :key="ch.id"
            class="sv2-inc-btn"
            :class="{ fork: ch.branchKind === 'if_fork' }"
            @click="chooseHistoryEvent(ch.id)"
          >
            <div class="sv2-inc-ch-top">
              <b>{{ ch.branchKind === 'if_fork' ? '✦ ' : '◆ ' }}{{ ch.label }}</b>
            </div>
            <small>{{ ch.hint }}</small>
          </button>
        </div>
      </div>
    </div>

    <!-- T1 基层尉官 → T2 申请调任主力舰队幕僚弹窗 -->
    <div v-if="showStaffTransferModal" class="sv2-modal-mask" @click.self="showStaffTransferModal = false">
      <div class="sv2-enc-card sv2-inc-card">
        <div class="sv2-enc-kicker">🎖 军部人事调令 · T1 基层尉官 → T2 舰队幕僚</div>
        <div class="sv2-enc-title">申请调任主力舰队参谋副官</div>
        <p class="sv2-inc-desc">
          满足「累计功勋 ≥ 260 / 晋升上尉 / 持 1 封上司举荐信」任一条件即可消耗 1 AP 调入停泊中的己方主力舰队担任正式参谋副官，随名将出征并解锁「向司令献策」与「随军参战」权限！
        </p>
        <div v-if="!canApplyStaffTransferNow" class="sv2-scope-note" style="margin-bottom:10px;">
          🔒 当前资历尚缺（当前功勋 {{ career?.merits ?? 0 }}/260 · 军衔 {{ career?.rankName }} · 举荐信 {{ career?.recommendations ?? 0 }}）。请先完成上司军令、基层实战或向直属长官求举荐信！
        </div>
        <div class="sv2-transfer-list">
          <div v-for="fl in dockedTransferTargets" :key="fl.id" class="sv2-transfer-row">
            <img :src="resolveOfficerPortrait(fl.admiral)" class="sv2-enc-avatar" alt="" />
            <div class="sv2-transfer-info">
              <b>{{ fl.name }} · 司令 {{ fl.admiral.name }}（{{ fl.admiral.rankName }}）</b>
              <small>驻泊：{{ sysName(fl.currentNodeId) }} · {{ totalShips(fl.composition).toLocaleString() }}艘 · 现副官 {{ fl.staff.length }}/5</small>
            </div>
            <button
              class="sv2-btn mini gold"
              :disabled="!canApplyStaffTransferNow || ap <= 0"
              @click="confirmStaffTransfer(fl.id)"
            >
              申请调入 (-1 AP)
            </button>
          </div>
        </div>
        <div class="sv2-enc-actions" style="margin-top:14px;">
          <button class="sv2-btn" @click="showStaffTransferModal = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- M3 官邸生涯 / 人脉拜师 / 历史分岔三合一中心 -->
    <CareerHubModal
      v-if="showCareerHub && career"
      :initial-tab="careerHubTab"
      :career="career"
      :authority="authority"
      :garrison-name="sysName(career.garrisonNodeId)"
      :relations="relations"
      :get-social-access="getSocialAccessOf"
      :recent-dialogues="recentDialogues"
      :social-busy="socialBusy"
      :social-busy-name="socialBusyName"
      :node-name-of="sysName"
      :history-forks="historyForks"
      :ap="ap"
      :max-ap="maxAp"
      @close="showCareerHub = false"
      @visit="onVisitOfficer"
      @train="onTrainWithMentor"
      @recommend="onRequestRecommendation"
    />

    <!-- M3 自定义人物档案库与建角器 -->
    <CustomOfficerCreator
      v-if="showCustomCreator"
      @close="showCustomCreator = false"
      @saved="onCustomOfficerSaved"
      @launch="onLaunchWithCustomOfficer"
    />

    <!-- 4EX 正统舰队幕僚 · 最多 5 名副官编制与任免台 -->
    <FleetStaffModal
      v-if="staffModalFleet && staffModalReport"
      :fleet="staffModalFleet"
      :report="staffModalReport"
      :candidates="staffModalCandidates"
      :can-manage="staffModalCanManage"
      :station-name="sysName(staffModalFleet.currentNodeId)"
      :node-name-of="sysName"
      @close="staffModalFleetId = null"
      @assign="onAssignStaff"
      @remove="onRemoveStaff"
    />

    <!-- 副官悬浮伴随组件（默认 DeepSeek 2D 百变桌宠「深深」106段透明动画，可一键切换 3D 全息副官） -->
    <HoloAdjutantWidget
      v-if="!showHqHub && !showCareerHub && !showSaveLoadModal && !showFezzanCouncil && !pendingEncounter && !winnerFaction"
      :faction="playerFaction"
      :view-mode="viewMode"
      :date-label="dateLabel"
      :treasury="playerTreasury"
      :items="holoBriefingItems"
      :live-dispatch-text="holoLiveText"
      :live-dispatch-seq="holoLiveSeq"
      @action="onHoloBriefingAction"
    />

    <!-- 驻地/帝都六大部门据点枢纽（三国志8式据点设施 × 3D 星际船坞舰队整编厅） -->
    <HeadquartersHubModal
      v-if="showHqHub"
      :engine="engine"
      :authority="authority"
      :initial-department="hqInitialDept"
      :initial-fleet-id="hqInitialFleetId"
      :revision="hqRevision"
      :social-busy="socialBusy"
      :social-busy-name="socialBusyName"
      @close="showHqHub = false"
      @changed="onHqChanged"
      @open-incident="openIncidentFromHq"
      @open-saveload="openSaveLoadFromHq"
      @ensign-mission="launchEnsignMissionFromHq"
      @visit-officer="onVisitOfficer"
      @train-mentor="onTrainWithMentor"
      @request-rec="onRequestRecommendation"
      @engage-node="engageFromHq"
    />

    <!-- 战略 V2 多槽位存读档与 JSON 备份中枢 -->
    <SaveLoadV2Modal
      v-if="showSaveLoadModal"
      mode="manage"
      :engine="engine"
      @close="showSaveLoadModal = false"
      @loaded="onSaveDataLoaded"
    />

    <!-- 费沙暗流商贸 · 统帅部军议中枢 -->
    <FezzanCouncilModal
      v-if="showFezzanCouncil && career"
      :initial-tab="fezzanCouncilTab"
      :player-faction="playerFaction"
      :treasury="playerTreasury"
      :enemy-treasury="enemyTreasury"
      :enemy-fleets="enemyIntelFleets"
      :fezzan="fezzanState"
      :career="career"
      :authority="authority"
      :relations="relations"
      :ap="ap"
      :max-ap="maxAp"
      :node-name-of="sysName"
      :on-fezzan-action="onExecuteFezzanAction"
      :on-council-proposal="onSubmitCouncilProposal"
      @close="showFezzanCouncil = false"
    />

    <!-- 统一银河大结局 · 银河英雄传终局战史结算 -->
    <div v-if="winnerFaction" class="sv2-modal-mask">
      <div class="sv2-enc-card sv2-ending-card">
        <div class="sv2-enc-kicker">GALACTIC CHRONICLE · 终局战史铭刻</div>
        <div class="sv2-enc-title">
          ★ {{ winnerFaction === 'empire' ? '银河帝国统一全银河！' : '自由行星同盟胜利凯旋！' }} ★
        </div>
        <div class="sv2-ending-hero" v-if="career">
          <img :src="resolveOfficerPortrait(career.admiral)" class="sv2-ending-ava" alt="" />
          <div class="sv2-ending-meta">
            <b>{{ career.admiral.name }} · 终局军衔「{{ career.rankName }}」</b>
            <small>
              落幕日期：{{ dateLabel }} · 历战 {{ career.battlesFought ?? 0 }} 场（胜 {{ career.victories ?? 0 }} / 败 {{ career.defeats ?? 0 }}）
              · 服役 {{ career.totalMonthsServed ?? 0 }} 个月 · 累计功勋 {{ career.merits.toLocaleString() }}
            </small>
            <small>
              我方版图：{{ playerSystemCount }}/59 星系 · 习得名将特技 {{ career.learnedSkills.length }} 项 · 改写 IF 历史分岔 {{ ifForkCount }} 处
            </small>
          </div>
        </div>
        <div v-if="historyForks.length > 0" class="sv2-ending-forks">
          <div class="sv2-sec-label">本局历史转折与 IF 改写编年</div>
          <div v-for="hf in historyForks.slice(-5)" :key="hf.eventId" class="sv2-ending-fork-row">
            <span class="sv2-fork-tag" :class="hf.branch">{{ hf.branch === 'if_fork' ? 'IF 改写' : '正史' }}</span>
            <b>{{ hf.dateLabel }} · {{ hf.title }}</b>
            <small>{{ hf.summary }}</small>
          </div>
        </div>
        <div class="sv2-enc-actions">
          <button class="sv2-btn gold" @click="showSaveLoadModal = true">💾 保存终局纪念档</button>
          <button class="sv2-btn gold" @click="goSetupLobby">再开一局</button>
          <button class="sv2-btn" @click="goTitle">返回标题</button>
        </div>
      </div>
    </div>

    <WikiBrowserModal v-if="showWiki" @close="showWiki = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useGameStore } from '../../store/gameStore';
import { useSettingsStore } from '../../store/settingsStore';
import { superweaponAudio } from '../../services/SuperweaponAudio';
import type { FactionSchemeKey } from '../../config/factionThemes';
import type { AdmiralStats7 } from '../../game/brainV2/types';
import { setActiveBattlePayload, totalLoreShipsOf, type LoreFleetComposition } from '../../game/tacticalV2/battleBridgeV2';
import { GalaxyMap3D, type GalaxyCameraPreset, type ProjectedRegionLabel, type ProjectedSystemLabel } from '../../game/strategicV2/GalaxyMap3D';
import { PlanetOrbitStage3D, type PlanetLightingMode } from '../../game/strategicV2/PlanetOrbitStage3D';
import { getOrCreateCampaignV2, restoreCampaignFromSaveV2, startNewCampaignV2 } from '../../game/strategicV2/campaignSessionV2';
import { autosaveCampaignV2 } from '../../game/strategicV2/saveStoreV2';
import { customOfficerState, type CustomOfficerRecord } from '../../game/strategicV2/customOfficerStore';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import { computeFleetEffectiveReport } from '../../game/strategicV2/fleetStaffSystem';
import type {
  AuthorityProfile,
  SocialAccessDecision,
  StrategicIntelLevel,
} from '../../game/strategicV2/authoritySystemV2';
import type { StrategicV2Engine } from '../../game/strategicV2/strategicEngineV2';
import {
  STRATEGIC_V2_SCENARIOS,
  type ChronicleEntryV2,
  type CouncilProposalKind,
  type DepartmentId,
  type FezzanActionKind,
  type FezzanDiplomacyV2,
  type GalacticRegion,
  type HistoryEventNodeV2,
  type HistoryForkRecordV2,
  type OfficerRelationV2,
  type PendingEncounterV2,
  type PlanetIncidentV2,
  type PlayerCareerSnapshot,
  type SocialDialogueLogEntry,
  type StarSystemV2,
  type StrategicClockMode,
  type StrategicFleetV2,
  type StrategicOwner,
  type StrategicScenarioOption,
  type StrategicV2SaveData,
  type StrategicV2SaveMeta,
  type SuperiorDirectiveV2,
} from '../../game/strategicV2/types';
import type { V2Faction } from '../../game/tacticalV2/types';
import WikiBrowserModal from '../wiki/WikiBrowserModal.vue';
import CustomOfficerCreator from './CustomOfficerCreator.vue';
import CareerHubModal from './CareerHubModal.vue';
import FleetStaffModal from './FleetStaffModal.vue';
import SaveLoadV2Modal from './SaveLoadV2Modal.vue';
import FezzanCouncilModal from './FezzanCouncilModal.vue';
import HeadquartersHubModal from './HeadquartersHubModal.vue';
import HoloAdjutantWidget, { type HoloBriefingItem } from './HoloAdjutantWidget.vue';

const store = useGameStore() as any;
const settings = useSettingsStore() as any;
const viewportRef = ref<HTMLElement | null>(null);
const orbitViewportRef = ref<HTMLElement | null>(null);

const SCENARIOS = STRATEGIC_V2_SCENARIOS;

let engine: StrategicV2Engine = getOrCreateCampaignV2();
let galaxy3D: GalaxyMap3D | null = null;
let orbit3D: PlanetOrbitStage3D | null = null;
let rafId = 0;
let lastTs = 0;

const viewMode = ref<'galaxy' | 'orbit'>('galaxy');
const galaxyPreset = ref<GalaxyCameraPreset>('oblique');
const orbitLightMode = ref<PlanetLightingMode>('terminator');
const thorFiring = ref(false);
const thorLabel = ref('发射雷神之锤');
const thorProgress = ref(0);
const artemisFiring = ref(false);
const artemisLabel = ref('女神的首饰 · 迎击演习');
const artemisProgress = ref(0);
const artemisInspect = ref(false);
const yangIceFiring = ref(false);
const yangIceLabel = ref('杨威利奇策 · 冰块突袭摧毁');
const yangIceProgress = ref(0);
const geierFiring = ref(false);
const geierLabel = ref('发射秃鹰之钩（超X光炮）');
const geierProgress = ref(0);
const geierInspect = ref<'none' | 'cannon' | 'capsule' | 'meridian'>('none');
const fortressHitDemoActive = ref(false);

// 响应式镜像
const dateLabel = ref(engine.getDateLabel());
const clockMode = ref<StrategicClockMode>(engine.clockMode);
const ap = ref(engine.ap);
const maxAp = ref(engine.maxAp);
const realtimePaused = ref(engine.realtimePaused);
const realtimeSpeed = ref<1 | 2 | 4>(engine.realtimeSpeed);
const playerFaction = ref<V2Faction>(engine.playerFaction);
const playerTreasury = ref(engine.treasury[engine.playerFaction]);
const playerSystemCount = ref(0);
const career = ref<PlayerCareerSnapshot | null>(null);
const fleets = ref<StrategicFleetV2[]>([]);
const systems = ref<StarSystemV2[]>([]);
const chronicle = ref<ChronicleEntryV2[]>([]);
const pendingEncounter = ref<PendingEncounterV2 | null>(null);
const winnerFaction = ref<V2Faction | null>(null);
const projectedLabels = shallowRef<ProjectedSystemLabel[]>([]);
const projectedRegions = shallowRef<ProjectedRegionLabel[]>([]);
const selectedNodeId = ref<number | null>(engine.career.garrisonNodeId);
const selectedPlanetId = ref<string>('');
const activeFleetId = ref<string | null>(null);

const toastText = ref('');
let toastTimer: number | null = null;
const showNewCampaignModal = ref(false);
const showWiki = ref(false);
const showCustomCreator = ref(false);
const staffModalFleetId = ref<string | null>(null);
const staffVersion = ref(0);
const showCareerHub = ref(false);
const careerHubTab = ref<'profile' | 'social' | 'history'>('profile');
const showIncidentModal = ref(false);
const showSaveLoadModal = ref(false);
const showFezzanCouncil = ref(false);
const fezzanCouncilTab = ref<'fezzan' | 'council'>('fezzan');
const fezzanState = ref<FezzanDiplomacyV2>({ ...engine.fezzan });
const enemyTreasury = ref(engine.treasury[engine.playerFaction === 'empire' ? 'alliance' : 'empire']);
const pickScenarioId = ref<StrategicScenarioOption['id']>(engine.scenarioId);
const pickFaction = ref<V2Faction>(engine.playerFaction);
const pickCustomOfficerId = ref<number | null>(null);
const pickIncludeRoster = ref(true);

const relations = ref<OfficerRelationV2[]>([]);
const activeIncident = ref<PlanetIncidentV2 | null>(null);
const pendingHistoryEvent = ref<HistoryEventNodeV2 | null>(null);
const historyForks = ref<HistoryForkRecordV2[]>([]);
const authority = ref<AuthorityProfile>(engine.getAuthorityProfile());
const intelMap = ref<Record<number, StrategicIntelLevel>>(engine.getStrategicIntelMap());
const recentDialogues = ref<SocialDialogueLogEntry[]>([]);
const activeDirective = ref<SuperiorDirectiveV2 | null>(null);
const socialBusy = ref(false);
const socialBusyName = ref('');
const showSystemMenu = ref(false);
const showStaffTransferModal = ref(false);
const showAllyFleetsDrawer = ref(false);
const showHqHub = ref(false);
const hqInitialDept = ref<DepartmentId>('hub');
const hqInitialFleetId = ref<string | null>(null);
const hqRevision = ref(0);

const customOfficers = computed(() => customOfficerState.officers);
const factionCustomOfficers = computed(() =>
  customOfficerState.officers.filter((o) => o.faction === pickFaction.value),
);

const controllableFleets = computed(() => {
  void staffVersion.value;
  return fleets.value
    .filter((f) => engine.canPlayerControlFleet(f.id))
    .sort((a, b) => (b.admiral.id === career.value?.admiral.id ? 1 : 0) - (a.admiral.id === career.value?.admiral.id ? 1 : 0));
});
const alliedAiFleets = computed(() => {
  void staffVersion.value;
  return fleets.value.filter((f) => f.faction === playerFaction.value && !engine.canPlayerControlFleet(f.id));
});
const servingFleet = computed(() =>
  career.value?.dutyRole === 'staff' && career.value.servingFleetId
    ? (fleets.value.find((f) => f.id === career.value?.servingFleetId) ?? null)
    : null,
);
const dockedTransferTargets = computed(() =>
  fleets.value.filter((f) => f.faction === playerFaction.value && !f.march),
);
const selectedSystem = computed(() => systems.value.find((s) => s.id === selectedNodeId.value) ?? null);
const activePlanet = computed(() => {
  const sys = selectedSystem.value;
  if (!sys || !sys.planets || sys.planets.length === 0) return null;
  return sys.planets.find((p) => p.id === selectedPlanetId.value)
    ?? sys.planets.find((p) => p.id === sys.primaryPlanetId)
    ?? sys.planets[0];
});
const selectedNodeIntel = computed<StrategicIntelLevel>(() =>
  selectedNodeId.value !== null ? (intelMap.value[selectedNodeId.value] ?? 'fog') : 'fog',
);
const selectedNodeFleets = computed(() =>
  selectedNodeId.value !== null
    ? fleets.value.filter((f) => !f.march && f.currentNodeId === selectedNodeId.value)
    : [],
);
const visibleSelectedNodeFleets = computed(() => {
  void staffVersion.value;
  return selectedNodeFleets.value.filter((f) => engine.isFleetVisibleToPlayer(f));
});
const selectedNodeHasRadarEnemy = computed(() =>
  selectedNodeIntel.value === 'radar'
  && selectedNodeFleets.value.some((f) => f.faction !== playerFaction.value),
);
const selectedNodeContested = computed(() => {
  const fls = selectedNodeFleets.value;
  return fls.some((f) => f.faction === 'empire') && fls.some((f) => f.faction === 'alliance');
});
const selectedNodePlayerPresent = computed(() => {
  void staffVersion.value;
  return selectedNodeId.value !== null && engine.isPlayerPresentAtNode(selectedNodeId.value);
});
const canEngageSelectedNode = computed(() => {
  void staffVersion.value;
  return selectedNodeId.value !== null && engine.canPlayerEngageNode(selectedNodeId.value);
});
const canGovernSelectedNode = computed(() => {
  void staffVersion.value;
  return selectedNodeId.value !== null && engine.canPlayerGovernNode(selectedNodeId.value);
});
const canReconSelectedNode = computed(() => {
  const sys = selectedSystem.value;
  if (!sys || sys.owner === playerFaction.value) return false;
  const lvl = selectedNodeIntel.value;
  if (lvl === 'full') return false;
  if (lvl === 'radar') return true;
  return sys.connections.some((cid) => intelMap.value[cid] === 'radar' || intelMap.value[cid] === 'full');
});
const activeFleet = computed(() => fleets.value.find((f) => f.id === activeFleetId.value) ?? null);
const canControlActiveFleet = computed(() => {
  void staffVersion.value;
  return Boolean(activeFleetId.value && engine.canPlayerControlFleet(activeFleetId.value));
});
const canApplyStaffTransferNow = computed(() =>
  authority.value.canApplyStaffTransfer
  && Boolean(career.value && (career.value.merits >= 260 || career.value.recommendations >= 1 || career.value.rankIndex >= 3)),
);
const activeFleetNodeId = computed(() => activeFleet.value?.currentNodeId ?? -1);
const activeFleetName = computed(() => activeFleet.value?.name ?? '');
const hasFezzanPassage = computed(() =>
  playerFaction.value === 'empire' ? fezzanState.value.empirePassage : fezzanState.value.alliancePassage,
);
const ifForkCount = computed(() => historyForks.value.filter((h) => h.branch === 'if_fork').length);
const enemyIntelFleets = computed(() =>
  fleets.value
    .filter((f) => f.faction !== playerFaction.value)
    .map((f) => ({
      id: f.id,
      name: f.name,
      currentNodeId: f.currentNodeId,
      march: f.march ? { toNodeId: f.march.toNodeId } : null,
      shipCount: totalLoreShipsOf(f.composition),
    }))
    .sort((a, b) => b.shipCount - a.shipCount),
);

const encEmpireFleets = computed(() =>
  (pendingEncounter.value?.empireFleetIds ?? [])
    .map((id) => fleets.value.find((f) => f.id === id))
    .filter((f): f is StrategicFleetV2 => !!f),
);
const encAllianceFleets = computed(() =>
  (pendingEncounter.value?.allianceFleetIds ?? [])
    .map((id) => fleets.value.find((f) => f.id === id))
    .filter((f): f is StrategicFleetV2 => !!f),
);

function totalShips(c: LoreFleetComposition): number { return totalLoreShipsOf(c); }
function sysName(id: number): string { return engine.getSystem(id)?.name ?? `#${id}`; }
function ownerCn(o: StrategicOwner): string { return o === 'empire' ? '银河帝国领' : (o === 'alliance' ? '自由行星同盟领' : '中立星域'); }
function regionCn(r: GalacticRegion): string {
  switch (r) {
    case 'iserlohn_corridor': return '伊谢尔伦回廊';
    case 'fezzan_corridor': return '费沙回廊';
    case 'alliance_arm': return '银河内旋臂';
    case 'empire_arm': return '银河外旋臂';
    case 'solar_frontier': return '太阳系边陲';
  }
}
function hexCss(hex: number): string {
  return '#' + hex.toString(16).padStart(6, '0');
}
function prosperityStageLabel(eco: number): string {
  if (eco >= 85) return '璀璨星际大都会';
  if (eco >= 60) return '腹地成形 · 都会灯网';
  if (eco >= 32) return '支路拓展 · 殖民重镇';
  return '初生聚落 · 边陲开发';
}

const holoLiveText = ref('');
const holoLiveSeq = ref(0);

function showToast(msg: string) {
  toastText.value = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastText.value = ''; }, 3200);
  // 同步推送至 3D 全息副官实时回执
  holoLiveText.value = msg;
  holoLiveSeq.value += 1;
}

const holoBriefingItems = computed<HoloBriefingItem[]>(() => {
  void hqRevision.value;
  const list: HoloBriefingItem[] = [];
  const fac = playerFaction.value;
  const rankAddr = authority.value.tier >= 4 ? '元帅阁下' : (authority.value.tier >= 3 ? '提督阁下' : '长官');

  // 1) 敌我正面交战/接敌警报（区分本人在场强制迎战 vs 最高统帅前线急电）
  const contestedNodes = systems.value.filter((s) => engine.isNodeContested(s.id) && engine.canPlayerEngageNode(s.id));
  for (const cn of contestedNodes.slice(0, 2)) {
    const isPresentHere = engine.isPlayerPresentAtNode(cn.id);
    list.push({
      id: `contest_${cn.id}`,
      level: 'alert',
      tag: isPresentHere ? '强制接敌' : '前线急电',
      title: isPresentHere ? `「${cn.name}」星域正面接敌！` : `前线「${cn.name}」爆发主力遭遇！`,
      body: isPresentHere
        ? `${rankAddr}，我军已在「${cn.name}」与敌军进入射界！开启实时推演即强制开战，您可即刻进入战前指挥台选择亲临 3D、快速演算或撤退。`
        : `${rankAddr}，前线「${cn.name}」双方主力已正面接敌，启动推演即全面交火，请裁定是否越级亲临指挥或委任前线提督迎战。`,
      mood: 'alert',
      actionLabel: isPresentHere ? '进入战前指挥台' : '裁定前线战事',
      actionType: 'open_encounter',
      actionNodeId: cn.id,
    });
  }

  // 2) 星球突发急报未处置
  if (activeIncident.value) {
    const incNode = sysName(activeIncident.value.nodeId);
    list.push({
      id: `incident_${activeIncident.value.id}`,
      level: 'alert',
      tag: '政务急报',
      title: `「${incNode}」${activeIncident.value.title}`,
      body: `${rankAddr}，驻地传来紧急突发事件，尚待您亲自批示处置，逾期可能影响星系治安与民心。`,
      mood: 'alert',
      actionLabel: '立即处置急报',
      actionType: 'open_incident',
    });
  }

  // 3) 上司军令尚未完成
  if (activeDirective.value && !activeDirective.value.completed) {
    list.push({
      id: `directive_${activeDirective.value.id}`,
      level: 'warn',
      tag: '本月军令',
      title: activeDirective.value.title,
      body: `${activeDirective.value.issuerName}签发：${activeDirective.value.description}（完成后获功勋 +${activeDirective.value.rewardMerits}）。`,
      mood: 'report',
      actionLabel: '前往执行',
      actionType: 'open_directive',
    });
  }

  // 4) 月度行动点尚未分配提醒
  if (clockMode.value === 'monthly_ap' && ap.value > 0) {
    list.push({
      id: `ap_${ap.value}_${dateLabel.value}`,
      level: 'warn',
      tag: '待办提醒',
      title: `本月尚余 ${ap.value}/${maxAp.value} 点行动点未分配`,
      body: `${rankAddr}，推进实时推演前，可先进入据点六大部门巡查星系基建、赴 3D 船坞整编主力舰队，或登门拜会同袍长官。`,
      mood: 'talk',
      actionLabel: '进入六大部门',
      actionType: 'open_hq',
    });
  }

  // 5) 兵工厂造船排产与预备舰库简报
  const myOrders = engine.shipbuildOrders.filter((o) => o.faction === fac);
  const myDoctrine = engine.monthlyDoctrine[fac];
  if (myOrders.length > 0) {
    const first = myOrders[0];
    list.push({
      id: `build_${first.id}`,
      level: 'info',
      tag: '军工简报',
      title: `兵工厂在建订单 ${myOrders.length} 批`,
      body: `「${first.nodeName}」造船坞正在建造 ${first.count.toLocaleString()} 艘新舰（预计剩余 ${first.monthsRemaining} 个月竣工入库）。`,
      mood: 'report',
      actionLabel: '检视 3D 船坞',
      actionType: 'open_shipyard',
    });
  } else if (myDoctrine) {
    list.push({
      id: `doctrine_${myDoctrine.monthKey}`,
      level: 'info',
      tag: '统帅方针',
      title: `本月总方针：${myDoctrine.strategyTitle}`,
      body: `${myDoctrine.objectiveText}`,
      mood: 'talk',
      actionLabel: '作战本部',
      actionType: 'open_operations',
    });
  }

  // 6) 默认常驻简报（确保永远有内容可交互）
  if (list.length === 0) {
    list.push({
      id: 'standby',
      level: 'info',
      tag: '全息值守',
      title: '银河通讯网运行正常',
      body: `${rankAddr}，当前我方领星 ${playerSystemCount.value}/59 座，全军通讯与后勤链路平稳。您可随时拖拽旋转检视全息终端或下达调兵指令。`,
      mood: 'idle',
      actionLabel: '3D 船坞整编',
      actionType: 'open_shipyard',
    });
  }
  return list;
});

function onHoloBriefingAction(item: HoloBriefingItem) {
  switch (item.actionType) {
    case 'open_incident':
      openOrTriggerPlanetIncident();
      break;
    case 'open_hq':
      openHeadquarters('hub');
      break;
    case 'open_shipyard':
      openHeadquarters('shipyard');
      break;
    case 'open_operations':
      openHeadquarters('operations');
      break;
    case 'open_directive':
      focusDirectiveTarget();
      break;
    case 'focus_node':
      if (item.actionNodeId !== undefined) {
        if (viewMode.value === 'orbit') exitOrbitView();
        selectStarNode(item.actionNodeId);
        galaxy3D?.focusNode(item.actionNodeId, 260);
      }
      break;
    case 'open_encounter':
      if (item.actionNodeId !== undefined) {
        if (viewMode.value === 'orbit') exitOrbitView();
        selectStarNode(item.actionNodeId);
        if (engine.engageContestedNode(item.actionNodeId)) {
          syncFromEngine();
        }
      }
      break;
  }
}

function syncFromEngine() {
  dateLabel.value = engine.getDateLabel();
  clockMode.value = engine.clockMode;
  ap.value = engine.ap;
  maxAp.value = engine.maxAp;
  realtimePaused.value = engine.realtimePaused;
  realtimeSpeed.value = engine.realtimeSpeed;
  playerFaction.value = engine.playerFaction;
  playerTreasury.value = engine.treasury[engine.playerFaction];
  enemyTreasury.value = engine.treasury[engine.playerFaction === 'empire' ? 'alliance' : 'empire'];
  fezzanState.value = { ...engine.fezzan };
  hqRevision.value += 1;
  playerSystemCount.value = engine.systems.filter((s) => s.owner === engine.playerFaction).length;
  career.value = {
    ...engine.career,
    admiral: { ...engine.career.admiral, stats: { ...engine.career.admiral.stats }, tags: [...engine.career.admiral.tags] },
    learnedSkills: [...engine.career.learnedSkills],
  };
  fleets.value = engine.fleets.map((f) => ({
    ...f,
    staff: (f.staff || []).map((s) => ({ ...s, stats: { ...s.stats }, tags: [...s.tags] })),
    staffNames: [...(f.staffNames || [])],
    composition: { ...f.composition },
    march: f.march ? { ...f.march } : null,
  }));
  staffVersion.value += 1;
  systems.value = engine.systems.map((s) => ({ ...s }));
  chronicle.value = [...engine.chronicle];
  relations.value = engine.relations.map((r) => ({ ...r, admiral: { ...r.admiral } }));
  activeIncident.value = engine.activeIncident ? { ...engine.activeIncident } : null;
  pendingHistoryEvent.value = engine.pendingHistoryEvent ? { ...engine.pendingHistoryEvent } : null;
  historyForks.value = [...engine.historyForks];
  pendingEncounter.value = engine.pendingEncounter ? { ...engine.pendingEncounter } : null;
  winnerFaction.value = engine.winnerFaction;
  authority.value = engine.getAuthorityProfile();
  intelMap.value = engine.getStrategicIntelMap();
  recentDialogues.value = [...engine.recentDialogues];
  activeDirective.value = engine.activeDirective ? { ...engine.activeDirective } : null;

  // 严格按职权绑定 activeFleetId：T1 少尉 / T2 幕僚绝不自动绑定莱因哈特等他人主力舰队！
  if (activeFleetId.value && !engine.canPlayerControlFleet(activeFleetId.value)) {
    activeFleetId.value = null;
  }
  if (!activeFleetId.value) {
    const controllable = engine.getControllableFleets();
    const firstMine = controllable.find((f) => f.admiral.id === engine.career.admiral.id) ?? controllable[0];
    if (firstMine) activeFleetId.value = firstMine.id;
  }
}

function selectStarNode(nodeId: number) {
  selectedNodeId.value = nodeId;
  const sys = engine.getSystem(nodeId);
  selectedPlanetId.value = sys?.primaryPlanetId ?? '';
  if (galaxy3D) galaxy3D.selectedNodeId = nodeId;
  if (activeFleetId.value) {
    const fl = engine.fleets.find((f) => f.id === activeFleetId.value);
    if (fl) {
      const path = engine.findPath(fl.currentNodeId, nodeId, fl.faction);
      galaxy3D?.updatePreviewPath(path ? [fl.currentNodeId, ...path] : null);
    }
  }
}

function focusSelectedOnGalaxy() {
  if (selectedNodeId.value === null) return;
  galaxy3D?.focusNode(selectedNodeId.value, selectedNodeId.value === 99 ? 235 : 260);
}

function selectSystemPlanet(planetId: string) {
  selectedPlanetId.value = planetId;
  if (viewMode.value === 'orbit' && orbit3D && selectedNodeId.value !== null) {
    const sys = engine.getSystem(selectedNodeId.value);
    if (sys) orbit3D.syncSystem(sys, engine.getFleetsAtNode(sys.id), planetId);
  }
}

function selectFleet(fid: string) {
  activeFleetId.value = fid;
  const fl = engine.fleets.find((f) => f.id === fid);
  if (fl) {
    selectedNodeId.value = fl.currentNodeId;
    galaxy3D?.focusNode(fl.currentNodeId);
  }
}

function dispatchActiveFleetTo(targetNodeId: number) {
  if (!activeFleetId.value || !engine.canPlayerControlFleet(activeFleetId.value)) {
    if (authority.value.tier <= 2) {
      showToast(`当前任「${authority.value.officeTitle}」，无权直接调动主力舰队。`);
    }
    return;
  }
  const res = engine.orderFleetMove(activeFleetId.value, targetNodeId);
  if (!res.ok) {
    showToast(res.reason || '无法下达出征');
    return;
  }
  const fl = engine.fleets.find((f) => f.id === activeFleetId.value);
  if (fl?.march) {
    galaxy3D?.updatePreviewPath([fl.march.fromNodeId, ...fl.march.path]);
  }
  showToast(`已下达跃迁指令！点击顶部「启动实时行军」或按 Space 推进战局`);
  syncFromEngine();
}

function doPlanetAction(act: 'develop_economy' | 'patrol_security' | 'expand_industry' | 'fortify_defense' | 'fezzan_deal') {
  if (selectedNodeId.value === null) return;
  const res = engine.performPlanetAction(selectedNodeId.value, act);
  showToast(res.message);
  syncFromEngine();
  galaxy3D?.syncClusterColorsAndProsperity();
  const sys = engine.getSystem(selectedNodeId.value);
  if (sys && orbit3D) orbit3D.syncSystem(sys, engine.getFleetsAtNode(sys.id), selectedPlanetId.value || sys.primaryPlanetId);
}

function doReinforce(fid: string) {
  const res = engine.reinforceFleet(fid);
  showToast(res.message);
  syncFromEngine();
}

function fleetPowerBonus(fl: StrategicFleetV2): number {
  return computeFleetEffectiveReport(fl.admiral, fl.staff || []).powerBonusPct;
}

const staffModalFleet = computed(() => {
  void staffVersion.value;
  if (!staffModalFleetId.value) return null;
  return fleets.value.find((f) => f.id === staffModalFleetId.value) ?? null;
});
const staffModalReport = computed(() => {
  void staffVersion.value;
  if (!staffModalFleetId.value) return null;
  return engine.getFleetStaffReport(staffModalFleetId.value);
});
const staffModalCandidates = computed(() => {
  void staffVersion.value;
  if (!staffModalFleetId.value) return [];
  return engine.getAvailableStaffCandidates(staffModalFleetId.value);
});
const staffModalCanManage = computed(() => {
  void staffVersion.value;
  if (!staffModalFleetId.value) return false;
  return engine.canManageFleetStaff(staffModalFleetId.value);
});

function openFleetStaffModal(fleetId: string) {
  staffModalFleetId.value = fleetId;
  activeFleetId.value = fleetId;
}

function onAssignStaff(officerId: number) {
  if (!staffModalFleetId.value) return;
  const res = engine.assignStaffToFleet(staffModalFleetId.value, officerId);
  showToast(res.message);
  syncFromEngine();
}

function onRemoveStaff(officerId: number) {
  if (!staffModalFleetId.value) return;
  const res = engine.removeStaffFromFleet(staffModalFleetId.value, officerId);
  showToast(res.message);
  syncFromEngine();
}

function enterRealtimeFlow() {
  engine.startCampaignRealtime();
  syncFromEngine();
}
function togglePause() { engine.toggleRealtimePause(); syncFromEngine(); }
function setSpeed(sp: 1 | 2 | 4) { engine.realtimeSpeed = sp; syncFromEngine(); }
function setGalaxyPreset(p: GalaxyCameraPreset) {
  galaxyPreset.value = p;
  galaxy3D?.setPreset(p);
}
function focusGarrison() {
  const nid = selectedNodeId.value ?? engine.career.garrisonNodeId;
  enterPlanetCloseup(nid);
}
async function enterPlanetCloseup(nid: number, planetId?: string) {
  selectedNodeId.value = nid;
  const sys = engine.getSystem(nid);
  selectedPlanetId.value = planetId || sys?.primaryPlanetId || '';
  viewMode.value = 'orbit';
  await nextTick();
  if (!orbitViewportRef.value) return;
  if (!orbit3D) {
    orbit3D = new PlanetOrbitStage3D(orbitViewportRef.value);
  } else {
    orbit3D.resize();
  }
  orbit3D.setLightingMode(orbitLightMode.value);
  if (sys) orbit3D.syncSystem(sys, engine.getFleetsAtNode(nid), selectedPlanetId.value);
}
function exitOrbitView() {
  superweaponAudio.stopAll(0.14);
  viewMode.value = 'galaxy';
  nextTick(() => galaxy3D?.resize());
}
function setOrbitLight(mode: PlanetLightingMode) {
  orbitLightMode.value = mode;
  orbit3D?.setLightingMode(mode);
}

function fireIserlohnThorHammer() {
  if (!orbit3D) return;
  if (orbit3D.triggerThorHammer()) {
    thorFiring.value = true;
    thorLabel.value = '1/6 · 主炮反应炉预热 · 流体装甲解禁';
    showToast('⚡ 伊谢尔伦主炮「雷神之锤（Thor Hammer）」进入发射序列');
  }
}

function fireArtemisNecklaceDrill() {
  if (!orbit3D) return;
  if (orbit3D.triggerArtemisDrill()) {
    artemisFiring.value = true;
    artemisLabel.value = '1/6 · 镜面力场偏折来袭激光 · 装甲零损伤';
    showToast('✦ 海尼森防御网「女神的首饰」启动 22.8 秒攻防迎击实演');
  }
}

function toggleArtemisCloseup() {
  if (!orbit3D) return;
  artemisInspect.value = orbit3D.toggleArtemisInspect();
}

function fireYangIceAssault() {
  if (!orbit3D) return;
  if (orbit3D.triggerYangIceAssault()) {
    yangIceFiring.value = true;
    yangIceLabel.value = '1/4 · 杨威利奇策 · 12 块推进冰块全速加速突袭！';
    showToast('🧊 杨威利奇策启动：12 块巨型推进冰块正以亚光速扑向「女神的首饰」！');
  }
}

function fireGeiersburgCannon() {
  if (!orbit3D) return;
  if (orbit3D.triggerGeiersburgCannon()) {
    geierFiring.value = true;
    geierLabel.value = '1/5 · 炮膛光圈解锁 · 100埃反应炉上线';
    showToast('⚡ 秃鹰之城主炮「秃鹰之钩（Geierklaue）」启动 740兆瓦超X光炮序列');
  }
}

function toggleGeiersburgCloseup(mode: 'cannon' | 'capsule' | 'meridian' = 'cannon') {
  if (!orbit3D) return;
  geierInspect.value = orbit3D.toggleGeiersburgInspect(mode);
}

function triggerFortressHitDemo() {
  if (!orbit3D) return;
  if (orbit3D.triggerFortressHitDemo()) {
    fortressHitDemoActive.value = true;
    showToast(
      activePlanet.value?.landmark === 'geiersburg'
        ? '🛡 秃鹰之城开启模拟受击演习：黑曜液态金属波纹 + 六角装甲护盾偏折！'
        : '🛡 伊谢尔伦开启模拟受击演习：液态水银表层同心波纹荡漾！',
    );
  }
}

function enterTacticalV2Battle() {
  const payload = engine.buildEncounterPayload();
  if (!payload) return;
  setActiveBattlePayload(payload);
  store.gameState = 'v2sandbox';
}

function autoResolveBattle() {
  const rep = engine.autoResolvePendingEncounter();
  if (rep) {
    showToast(`${rep.sectorName}快速结算完成：${rep.playerVictory ? '我军大捷！' : '战局失利，残部撤整'}`);
  }
  syncFromEngine();
}

function retreatFromBattle() {
  const res = engine.retreatFromPendingEncounter();
  showToast(res.message);
  if (res.ok && engine.getPlayerDirectFleet()) {
    selectedNodeId.value = engine.getPlayerDirectFleet()!.currentNodeId;
  }
  syncFromEngine();
  galaxy3D?.syncClusterColorsAndProsperity();
}

function deferBattleToMap() {
  if (engine.deferPendingEncounter()) {
    showToast('已暂缓开火先行检视星图；点击「结束本月·启动实时推演」将强制开战');
    syncFromEngine();
  }
}

function openCareerHub(tab: 'profile' | 'social' | 'history') {
  careerHubTab.value = tab;
  showCareerHub.value = true;
}

function openFezzanCouncil(tab: 'fezzan' | 'council') {
  fezzanCouncilTab.value = tab;
  showFezzanCouncil.value = true;
}

function onExecuteFezzanAction(action: FezzanActionKind) {
  const res = engine.executeFezzanAction(action);
  showToast(res.message);
  syncFromEngine();
  galaxy3D?.syncClusterColorsAndProsperity();
  return res;
}

function onSubmitCouncilProposal(kind: CouncilProposalKind) {
  const res = engine.submitCouncilProposal(kind);
  showToast(res.message);
  syncFromEngine();
  galaxy3D?.syncClusterColorsAndProsperity();
  return res;
}

function bindAutoSaveHook(eng: StrategicV2Engine) {
  eng.onAutoSaveNeeded = () => {
    autosaveCampaignV2(eng);
  };
}

function onSaveDataLoaded(data: StrategicV2SaveData, meta: StrategicV2SaveMeta) {
  showSaveLoadModal.value = false;
  exitOrbitView();
  engine = restoreCampaignFromSaveV2(data);
  bindAutoSaveHook(engine);
  rebuildGalaxyRenderer();
  selectedNodeId.value = engine.career.garrisonNodeId;
  activeFleetId.value = null;
  syncFromEngine();
  showToast(`已载入存档「${meta.label}」（${meta.dateLabel}）`);
}

function setPickFaction(f: V2Faction) {
  pickFaction.value = f;
  if (pickCustomOfficerId.value !== null) {
    const stillMatch = customOfficerState.officers.some((o) => o.id === pickCustomOfficerId.value && o.faction === f);
    if (!stillMatch) pickCustomOfficerId.value = null;
  }
}

function openCreatorFromSetup() {
  showNewCampaignModal.value = false;
  showCustomCreator.value = true;
}

function onCustomOfficerSaved(off: CustomOfficerRecord) {
  showToast(`已保存自定义军官「${off.name}」至人物库！`);
}

function onLaunchWithCustomOfficer(off: CustomOfficerRecord) {
  showCustomCreator.value = false;
  pickFaction.value = off.faction;
  pickCustomOfficerId.value = off.id;
  if (off.startingRank === '少尉' || off.startingRank === '少校') {
    pickScenarioId.value = 'academy_793';
  }
  confirmStartNewCampaign();
  showToast(`★ 自定义军官【${off.name}】正式履任，开启改写银河历史之旅！`);
}

function openOrTriggerPlanetIncident() {
  if (!selectedSystem.value) return;
  if (!engine.activeIncident || engine.activeIncident.nodeId !== selectedSystem.value.id) {
    const created = engine.triggerGarrisonIncident(selectedSystem.value.id);
    if (!created) {
      showToast('仅可在己方宜居殖民星系触发治理急报。');
      return;
    }
    syncFromEngine();
  }
  showIncidentModal.value = true;
}

function choosePlanetIncident(choiceId: string) {
  const res = engine.resolvePlanetIncident(choiceId);
  showIncidentModal.value = false;
  showToast(res.message);
  syncFromEngine();
  galaxy3D?.syncClusterColorsAndProsperity();
  if (selectedNodeId.value !== null && orbit3D) {
    const sys = engine.getSystem(selectedNodeId.value);
    if (sys) orbit3D.syncSystem(sys, engine.getFleetsAtNode(sys.id), selectedPlanetId.value || sys.primaryPlanetId);
  }
}

function chooseHistoryEvent(choiceId: string) {
  const res = engine.resolveHistoryEvent(choiceId);
  showToast(res.message);
  syncFromEngine();
  galaxy3D?.syncClusterColorsAndProsperity();
}

function getSocialAccessOf(admiralId: number): SocialAccessDecision {
  void staffVersion.value;
  return engine.getSocialAccess(admiralId);
}

function focusGarrisonOnMap() {
  const nid = engine.career.garrisonNodeId;
  selectStarNode(nid);
  galaxy3D?.focusNode(nid, 310);
}

function focusDirectiveTarget() {
  const dir = engine.activeDirective;
  if (!dir) return;
  if (dir.kind === 'combat_patrol') {
    launchEnsignMission('patrol_pirates');
    return;
  }
  if (dir.kind === 'flank_escort') {
    launchEnsignMission('flank_escort');
    return;
  }
  selectStarNode(dir.targetNodeId);
  galaxy3D?.focusNode(dir.targetNodeId, 300);
  showToast(`已定位军令目标「${dir.targetNodeName}」，请在右侧面板执行对应行动！`);
}

function openReconTarget() {
  const intel = engine.getStrategicIntelMap();
  const cur = selectedNodeId.value !== null ? engine.getSystem(selectedNodeId.value) : null;
  if (cur && cur.owner !== engine.playerFaction && intel[cur.id] === 'radar') {
    runReconOnSelected();
    return;
  }
  const radarTarget = engine.systems.find((s) => s.owner !== engine.playerFaction && intel[s.id] === 'radar');
  if (radarTarget) {
    selectStarNode(radarTarget.id);
    galaxy3D?.focusNode(radarTarget.id, 320);
    showToast(`已定位前线哨戒目标「${radarTarget.name}」，点击右侧「展开情报工作侦察」即可破雾！`);
  } else {
    showToast('当前无可侦察的前线未知星系。');
  }
}

function runReconOnSelected() {
  if (selectedNodeId.value === null) return;
  const res = engine.runReconIntelligence(selectedNodeId.value);
  showToast(res.message);
  syncFromEngine();
}

function openStaffTransferModal() {
  showStaffTransferModal.value = true;
}

function confirmStaffTransfer(fleetId: string) {
  const res = engine.applyForStaffTransfer(fleetId);
  showToast(res.message);
  if (res.ok) showStaffTransferModal.value = false;
  syncFromEngine();
}

function doProposeToSuperior(targetNodeId: number) {
  const res = engine.proposeToSuperior(targetNodeId);
  showToast(res.message);
  syncFromEngine();
}

function sendTelegramToAlly(allyFleetId: string) {
  if (selectedNodeId.value === null) {
    showToast('请先在星图点击一个目标星系，再向友军发协同电报。');
    return;
  }
  const res = engine.sendAllyCoordinationTelegram(allyFleetId, selectedNodeId.value);
  showToast(res.message);
  syncFromEngine();
}

async function onVisitOfficer(admiralId: number) {
  if (socialBusy.value) return;
  const target = relations.value.find((r) => r.admiral.id === admiralId);
  socialBusy.value = true;
  socialBusyName.value = target?.admiral.name ?? '军官';
  try {
    const res = await engine.visitOfficer(admiralId);
    showToast(res.message);
    syncFromEngine();
  } finally {
    socialBusy.value = false;
    socialBusyName.value = '';
  }
}

async function onTrainWithMentor(admiralId: number, statKey: keyof AdmiralStats7) {
  if (socialBusy.value) return;
  const target = relations.value.find((r) => r.admiral.id === admiralId);
  socialBusy.value = true;
  socialBusyName.value = target?.admiral.name ?? '名将';
  try {
    const res = await engine.trainWithMentor(admiralId, statKey);
    showToast(res.message);
    syncFromEngine();
  } finally {
    socialBusy.value = false;
    socialBusyName.value = '';
  }
}

async function onRequestRecommendation(admiralId: number) {
  if (socialBusy.value) return;
  const target = relations.value.find((r) => r.admiral.id === admiralId);
  socialBusy.value = true;
  socialBusyName.value = target?.admiral.name ?? '名将';
  try {
    const res = await engine.requestRecommendation(admiralId);
    showToast(res.message);
    syncFromEngine();
  } finally {
    socialBusy.value = false;
    socialBusyName.value = '';
  }
}

function launchEnsignMission(kind: 'patrol_pirates' | 'flank_escort') {
  const payload = engine.buildEnsignMissionPayload(kind);
  if (!payload) {
    showToast('本月行动点不足或正处于伤愈休整期。');
    return;
  }
  syncFromEngine();
  setActiveBattlePayload(payload);
  store.gameState = 'v2sandbox';
}

function confirmStartNewCampaign() {
  exitOrbitView();
  engine = startNewCampaignV2({
    scenarioId: pickScenarioId.value,
    playerFaction: pickFaction.value,
    customOfficerId: pickCustomOfficerId.value,
    includeCustomRoster: pickIncludeRoster.value,
  });
  bindAutoSaveHook(engine);
  showNewCampaignModal.value = false;
  showIncidentModal.value = false;
  rebuildGalaxyRenderer();
  selectedNodeId.value = engine.career.garrisonNodeId;
  activeFleetId.value = null;
  syncFromEngine();
}

function engageSelectedContestedNode() {
  if (selectedNodeId.value === null) return;
  if (engine.engageContestedNode(selectedNodeId.value)) {
    syncFromEngine();
  }
}

function openHeadquarters(dept: DepartmentId = 'hub', fleetId?: string) {
  hqInitialDept.value = dept;
  hqInitialFleetId.value = fleetId ?? activeFleetId.value ?? null;
  showHqHub.value = true;
}

function onHqChanged(msg: string) {
  syncFromEngine();
  staffVersion.value += 1;
  galaxy3D?.syncClusterColorsAndProsperity();
  if (msg) showToast(msg);
}

function openIncidentFromHq() {
  showHqHub.value = false;
  openOrTriggerPlanetIncident();
}

function openSaveLoadFromHq() {
  showHqHub.value = false;
  showSaveLoadModal.value = true;
}

function launchEnsignMissionFromHq(kind: 'patrol_pirates' | 'flank_escort') {
  showHqHub.value = false;
  launchEnsignMission(kind);
}

function engageFromHq(nodeId: number) {
  showHqHub.value = false;
  if (engine.engageContestedNode(nodeId)) {
    syncFromEngine();
  }
}

function goSetupLobby() {
  exitOrbitView();
  store.gameState = 'strategyV2Setup';
}

function goTitle() { store.gameState = 'title'; }

function rebuildGalaxyRenderer() {
  galaxy3D?.dispose();
  if (!viewportRef.value) return;
  const scheme = (settings.factionColorScheme ?? 'default') as FactionSchemeKey;
  galaxy3D = new GalaxyMap3D(viewportRef.value, engine, {
    schemeKey: scheme,
    onSelectNode: (nodeId) => {
      selectedNodeId.value = nodeId;
      const sys = engine.getSystem(nodeId);
      selectedPlanetId.value = sys?.primaryPlanetId ?? '';
      if (activeFleetId.value) {
        const fl = engine.fleets.find((f) => f.id === activeFleetId.value);
        if (fl) {
          const path = engine.findPath(fl.currentNodeId, nodeId, fl.faction);
          galaxy3D?.updatePreviewPath(path ? [fl.currentNodeId, ...path] : null);
        }
      }
    },
    onRightClickNode: (nodeId) => {
      dispatchActiveFleetTo(nodeId);
    },
    onDoubleClickNode: (nodeId) => {
      enterPlanetCloseup(nodeId);
    },
  });
  galaxy3D.selectedNodeId = selectedNodeId.value;
}

function onKeyDown(e: KeyboardEvent) {
  if (e.code === 'Escape' && viewMode.value === 'orbit') {
    exitOrbitView();
    return;
  }
  if (e.code === 'Space' && !showNewCampaignModal.value && !pendingEncounter.value && !showSaveLoadModal.value && !showFezzanCouncil.value && !showHqHub.value) {
    e.preventDefault();
    togglePause();
  }
}
function onResize() {
  galaxy3D?.resize();
  orbit3D?.resize();
}

onMounted(() => {
  engine = getOrCreateCampaignV2();
  bindAutoSaveHook(engine);
  rebuildGalaxyRenderer();
  syncFromEngine();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  let uiAccum = 0;
  lastTs = performance.now();
  const loop = (now: number) => {
    const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    engine.stepRealtime(dtSec);
    if (viewMode.value === 'orbit' && orbit3D) {
      orbit3D.render(dtSec);
      const ts = orbit3D.getThorStatus();
      if (thorFiring.value !== ts.active) thorFiring.value = ts.active;
      if (thorLabel.value !== ts.label) thorLabel.value = ts.label;
      thorProgress.value = ts.progress;

      const as = orbit3D.getArtemisStatus();
      if (artemisFiring.value !== as.active) artemisFiring.value = as.active;
      if (artemisLabel.value !== as.label) artemisLabel.value = as.label;
      if (artemisInspect.value !== as.inspectMode) artemisInspect.value = as.inspectMode;
      artemisProgress.value = as.progress;

      const ys = orbit3D.getYangIceStatus();
      if (yangIceFiring.value !== ys.active) yangIceFiring.value = ys.active;
      if (yangIceLabel.value !== ys.label) yangIceLabel.value = ys.label;
      yangIceProgress.value = ys.progress;

      const gs = orbit3D.getGeiersburgStatus();
      if (geierFiring.value !== gs.active) geierFiring.value = gs.active;
      if (geierLabel.value !== gs.label) geierLabel.value = gs.label;
      if (geierInspect.value !== gs.inspectMode) geierInspect.value = gs.inspectMode;
      geierProgress.value = gs.progress;

      const demoOn = orbit3D.isFortressHitDemoActive();
      if (fortressHitDemoActive.value !== demoOn) fortressHitDemoActive.value = demoOn;
    } else if (galaxy3D) {
      projectedLabels.value = galaxy3D.render(dtSec);
      projectedRegions.value = galaxy3D.projectedRegions;
    }
    uiAccum += dtSec;
    const syncInterval = engine.clockMode === 'campaign_realtime' ? 0.14 : 0.60;
    if (uiAccum >= syncInterval) {
      uiAccum = 0;
      syncFromEngine();
      if (viewMode.value === 'orbit' && orbit3D && selectedNodeId.value !== null) {
        const s = engine.getSystem(selectedNodeId.value);
        if (s) orbit3D.syncSystem(s, engine.getFleetsAtNode(s.id), selectedPlanetId.value || s.primaryPlanetId);
      }
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
});

watch(
  () => [settings.sfxEnabled, settings.sfxVolume] as const,
  ([en, vol]) => {
    superweaponAudio.syncSettings(Boolean(en), Number(vol));
  },
  { immediate: true },
);

onUnmounted(() => {
  superweaponAudio.stopAll(0.10);
  cancelAnimationFrame(rafId);
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('resize', onResize);
  orbit3D?.dispose();
  orbit3D = null;
  galaxy3D?.dispose();
  galaxy3D = null;
});
</script>

<style scoped>
.sv2-root {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: #030712;
  color: #e2e8f0;
  overflow: hidden;
  font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif;
}
.sv2-viewport { position: absolute; inset: 0; }
.sv2-regions-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 4; }
.sv2-region-tag {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform;
  text-align: center;
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
}
.sv2-region-title {
  font-size: 14.5px;
  font-weight: 800;
  letter-spacing: 0.22em;
  text-shadow: 0 2px 10px rgba(2, 6, 16, 0.96), 0 0 18px rgba(2, 6, 16, 0.85);
}
.sv2-region-sub {
  font-size: 10.5px;
  letter-spacing: 0.12em;
  opacity: 0.84;
  margin-top: 2px;
  text-shadow: 0 1px 8px rgba(2, 6, 16, 0.98), 0 0 12px rgba(2, 6, 16, 0.85);
}
.sv2-region-tag.iserlohn .sv2-region-title { color: #93c5fd; }
.sv2-region-tag.iserlohn .sv2-region-sub { color: #bae6fd; }
.sv2-region-tag.fezzan .sv2-region-title { color: #6ee7b7; }
.sv2-region-tag.fezzan .sv2-region-sub { color: #fde68a; }
.sv2-region-tag.sargasso .sv2-region-title { color: #fda4af; font-size: 13.5px; letter-spacing: 0.24em; }
.sv2-region-tag.sargasso .sv2-region-sub { color: #fecdd3; opacity: 0.82; }
.sv2-region-tag.alliance .sv2-region-title { color: rgba(147, 218, 255, 0.86); font-size: 16.5px; }
.sv2-region-tag.alliance .sv2-region-sub { color: rgba(186, 230, 253, 0.68); }
.sv2-region-tag.empire .sv2-region-title { color: rgba(253, 224, 146, 0.88); font-size: 16.5px; }
.sv2-region-tag.empire .sv2-region-sub { color: rgba(254, 240, 138, 0.68); }
.sv2-region-tag.solar .sv2-region-title { color: #fde68a; font-size: 13px; }
.sv2-region-tag.solar .sv2-region-sub { color: #93c5fd; }

.sv2-labels-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 6; }
.sv2-orbit-bar {
  position: fixed; top: 96px; left: 16px; max-width: calc(100% - 392px); z-index: 25;
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  background: rgba(6, 13, 28, 0.86); border: 1px solid rgba(56, 189, 248, 0.34);
  border-radius: 9px; padding: 8px 14px; backdrop-filter: blur(8px);
}
.sv2-orbit-stage-pill { font-size: 13.5px; color: #cbd5e1; }
.sv2-orbit-stage-pill b { color: #fef08a; margin-right: 4px; }
.sv2-orbit-lights { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.sv2-btn.thor {
  position: relative;
  overflow: hidden;
  border-color: rgba(56, 189, 248, 0.72);
  background: linear-gradient(135deg, rgba(14, 116, 144, 0.55), rgba(37, 99, 235, 0.45));
  color: #e0f2fe;
  font-weight: 700;
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.28);
}
.sv2-thor-prog {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2.5px;
  background: linear-gradient(90deg, #38bdf8, #fde047, #ffffff);
  box-shadow: 0 0 8px #7dd3fc;
  pointer-events: none;
  transition: width 0.1s linear;
}
.sv2-btn.artemis {
  position: relative;
  overflow: hidden;
  border-color: rgba(192, 132, 252, 0.72);
  background: linear-gradient(135deg, rgba(14, 116, 144, 0.52), rgba(126, 34, 206, 0.45));
  color: #f0f9ff;
  font-weight: 700;
  box-shadow: 0 0 12px rgba(168, 85, 247, 0.28);
}
.sv2-btn.artemis:hover:not(:disabled) {
  border-color: #e9d5ff;
  background: linear-gradient(135deg, rgba(6, 182, 212, 0.65), rgba(147, 51, 234, 0.62));
  box-shadow: 0 0 18px rgba(192, 132, 252, 0.55);
}
.sv2-btn.artemis.firing {
  border-color: #f0abfc;
  background: linear-gradient(135deg, rgba(8, 145, 178, 0.8), rgba(147, 51, 234, 0.75));
  color: #fff;
  box-shadow: 0 0 22px rgba(217, 70, 239, 0.65);
}
.sv2-artemis-prog {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2.5px;
  background: linear-gradient(90deg, #67e8f9, #e879f9, #ffffff);
  box-shadow: 0 0 8px #e879f9;
  pointer-events: none;
  transition: width 0.1s linear;
}
.sv2-btn.thor:hover:not(:disabled) {
  border-color: #bae6fd;
  background: linear-gradient(135deg, rgba(2, 132, 199, 0.72), rgba(59, 130, 246, 0.65));
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.55);
}
.sv2-btn.thor.firing {
  border-color: #fde047;
  background: linear-gradient(135deg, rgba(30, 64, 175, 0.8), rgba(14, 165, 233, 0.72));
  color: #fff;
  box-shadow: 0 0 20px rgba(96, 165, 250, 0.72);
}

.sv2-star-lbl {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 5px;
  font-size: 13px;
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
  background: rgba(5, 11, 24, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.28);
  color: #e2e8f0;
}
.sv2-star-lbl.empire { border-color: rgba(216, 178, 106, 0.50); color: #fef08a; }
.sv2-star-lbl.alliance { border-color: rgba(56, 189, 248, 0.50); color: #bae6fd; }
.sv2-star-lbl.neutral { border-color: rgba(52, 211, 153, 0.50); color: #a7f3d0; }
.sv2-star-lbl.capital { font-weight: 800; font-size: 14.5px; background: rgba(8, 16, 34, 0.90); }
.sv2-star-lbl.selected { border-color: #fde047; box-shadow: 0 0 10px rgba(253, 224, 71, 0.5); }
.sv2-star-lbl.encounter { border-color: #ef4444; background: rgba(127, 29, 29, 0.88); color: #fecaca; }
.sv2-lbl-fleet { font-size: 12px; font-weight: 700; padding: 0 5px; border-radius: 3px; background: rgba(15, 23, 42, 0.92); color: #cbd5e1; }
.sv2-lbl-fleet.mine { background: rgba(251, 191, 36, 0.25); color: #fde047; }
.sv2-lbl-alert { font-size: 12px; font-weight: 800; color: #fca5a5; }
.sv2-lbl-crisis { font-size: 12px; font-weight: 900; color: #ef4444; }

.sv2-topbar {
  position: fixed; top: 10px; left: 12px; right: 12px; z-index: 20;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  pointer-events: none;
}
.sv2-officer-box, .sv2-clock-box, .sv2-top-actions {
  pointer-events: auto;
  background: rgba(6, 13, 28, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 10px;
  padding: 8px 14px;
  backdrop-filter: blur(8px);
}
.sv2-officer-box { display: flex; align-items: center; gap: 12px; }
.sv2-officer-box.empire { border-color: rgba(216, 178, 106, 0.5); }
.sv2-officer-box.alliance { border-color: rgba(56, 189, 248, 0.5); }
.sv2-officer-avatar { width: 44px; height: 54px; object-fit: cover; border-radius: 6px; }
.sv2-officer-top { display: flex; align-items: center; gap: 7px; font-size: 15.5px; }
.sv2-rank-pill { font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(251, 191, 36, 0.18); color: #fde047; }
.sv2-fac-pill { font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
.sv2-fac-pill.empire { background: rgba(216, 178, 106, 0.2); color: #f6d38b; }
.sv2-fac-pill.alliance { background: rgba(56, 189, 248, 0.2); color: #7dd3fc; }
.sv2-officer-sub { display: flex; gap: 12px; font-size: 13px; color: #94a3b8; margin-top: 3px; }
.sv2-officer-sub b { color: #f8fafc; }

.sv2-clock-box { text-align: center; display: flex; flex-direction: column; gap: 5px; }
.sv2-date { font-size: 16.5px; font-weight: 800; letter-spacing: 0.08em; color: #f8fafc; }
.sv2-clock-controls { display: flex; align-items: center; gap: 7px; justify-content: center; }
.sv2-mode-chip { font-size: 13px; padding: 3px 10px; border-radius: 999px; font-weight: 700; }
.sv2-mode-chip.monthly_ap { background: rgba(56, 189, 248, 0.18); color: #7dd3fc; }
.sv2-mode-chip.campaign_realtime { background: rgba(74, 222, 128, 0.18); color: #86efac; }
.sv2-top-actions { display: flex; gap: 7px; align-items: center; }

.sv2-left-drawer {
  position: fixed; top: 96px; left: 12px; bottom: 68px; width: clamp(310px, 22%, 368px); z-index: 15;
  display: flex; flex-direction: column; gap: 9px; pointer-events: none;
}
.sv2-fleet-list, .sv2-chronicle {
  pointer-events: auto;
  background: rgba(6, 13, 28, 0.86);
  border: 1px solid rgba(148, 163, 184, 0.26);
  border-radius: 10px;
  padding: 12px;
  backdrop-filter: blur(8px);
}
.sv2-fleet-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.sv2-chronicle { flex: 1; min-height: 180px; max-height: 320px; display: flex; flex-direction: column; }
.sv2-panel-head {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 14px; font-weight: 700; color: #7dd3fc; margin-bottom: 7px;
}
.sv2-hint-gold { font-size: 12px; color: #fde047; }

.sv2-fleet-card {
  display: flex; gap: 9px; padding: 9px; border-radius: 8px;
  background: rgba(15, 23, 42, 0.68); border: 1px solid rgba(148, 163, 184, 0.20); cursor: pointer;
}
.sv2-fleet-card.active { border-color: #fde047; background: rgba(251, 191, 36, 0.11); }
.sv2-fl-avatar { width: 40px; height: 50px; object-fit: cover; border-radius: 5px; flex-shrink: 0; }
.sv2-fl-body { flex: 1; min-width: 0; }
.sv2-fl-top { display: flex; justify-content: space-between; font-size: 14px; }
.sv2-fl-ships { color: #fde047; font-weight: 700; }
.sv2-fl-sub { display: flex; justify-content: space-between; font-size: 12px; color: #94a3b8; margin-top: 3px; }
.sv2-fl-status { display: flex; justify-content: space-between; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 5px; font-size: 12px; }
.sv2-tag { padding: 2px 7px; border-radius: 4px; font-size: 12px; }
.sv2-tag.march { background: rgba(56, 189, 248, 0.22); color: #7dd3fc; }
.sv2-tag.idle { background: rgba(148, 163, 184, 0.16); color: #cbd5e1; }
.sv2-tag.warn { background: rgba(248, 113, 113, 0.2); color: #fca5a5; }
.sv2-inline-btn {
  padding: 3px 8px; font-size: 12px; font-weight: 600; border-radius: 5px; border: 1px solid rgba(74, 222, 128, 0.45);
  background: rgba(22, 101, 52, 0.42); color: #86efac; cursor: pointer;
}

.sv2-log-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
.sv2-log-row { font-size: 13px; line-height: 1.48; padding: 4px 7px; border-left: 2.5px solid #475569; color: #e2e8f0; }
.sv2-log-row.victory { border-left-color: #4ade80; color: #bbf7d0; }
.sv2-log-row.battle { border-left-color: #f87171; color: #fecaca; }
.sv2-log-row.alert { border-left-color: #fb923c; color: #fed7aa; }
.sv2-log-row.politics { border-left-color: #34d399; color: #a7f3d0; }
.sv2-log-date { color: #94a3b8; margin-right: 6px; font-size: 12px; }

.sv2-right-drawer {
  position: fixed; top: 96px; right: 12px; bottom: 68px; width: clamp(326px, 23%, 384px); overflow-y: auto; z-index: 15;
  background: rgba(6, 13, 28, 0.88);
  border: 1px solid rgba(56, 189, 248, 0.32);
  border-radius: 10px; padding: 14px; backdrop-filter: blur(8px);
  display: flex; flex-direction: column; gap: 11px;
}
.sv2-sys-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.sv2-sys-head-btns { display: flex; flex-direction: column; gap: 5px; flex-shrink: 0; }
.sv2-sys-title { font-size: 17.5px; font-weight: 800; color: #f8fafc; display: flex; align-items: center; gap: 7px; }
.sv2-tier-badge { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: rgba(56, 189, 248, 0.22); color: #7dd3fc; }
.sv2-sys-sub { font-size: 13px; color: #94a3b8; margin-top: 3px; }
.sv2-star-meta { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: #cbd5e1; margin-top: 4px; }
.sv2-star-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; box-shadow: 0 0 6px currentColor; }

.sv2-planets-box { display: flex; flex-direction: column; gap: 5px; }
.sv2-planets-list { display: flex; flex-direction: column; gap: 5px; max-height: 205px; overflow-y: auto; padding-right: 2px; }
.sv2-planet-row {
  display: flex; align-items: center; gap: 9px; width: 100%; text-align: left;
  padding: 7px 9px; border-radius: 7px; cursor: pointer;
  background: rgba(15, 23, 42, 0.65); border: 1px solid rgba(148, 163, 184, 0.20);
  color: #e2e8f0; transition: border-color 0.14s, background 0.14s;
}
.sv2-planet-row:hover { border-color: rgba(56, 189, 248, 0.55); background: rgba(30, 41, 59, 0.8); }
.sv2-planet-row.active { border-color: #fde047; background: rgba(251, 191, 36, 0.14); }
.sv2-pl-orb {
  width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; position: relative;
  box-shadow: inset -2px -2px 3px rgba(0,0,0,0.5), 0 0 5px rgba(255,255,255,0.22);
}
.sv2-pl-orb.ringed::after {
  content: ''; position: absolute; left: -4px; right: -4px; top: 4px; height: 3px;
  border: 1px solid rgba(254, 240, 138, 0.85); border-radius: 50%; transform: rotate(-18deg);
}
.sv2-pl-orb.fort { border-radius: 2px; transform: rotate(45deg); }
.sv2-pl-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.sv2-pl-info b { font-size: 13.5px; color: #f8fafc; display: flex; align-items: center; gap: 5px; }
.sv2-pl-info small { font-size: 12px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv2-pl-moon { font-style: normal; font-size: 11px; padding: 0 5px; border-radius: 3px; background: rgba(147, 197, 253, 0.22); color: #bae6fd; }
.sv2-pl-orbit { font-size: 12px; color: #64748b; font-weight: 700; }
.sv2-ok { color: #4ade80; }
.sv2-warn { color: #f87171; }

.sv2-metrics-grid { display: flex; flex-direction: column; gap: 6px; }
.sv2-metric { display: grid; grid-template-columns: 42px 1fr 34px; align-items: center; gap: 8px; font-size: 13px; }
.sv2-bar { height: 7px; background: rgba(30, 41, 59, 0.9); border-radius: 999px; overflow: hidden; }
.sv2-bar i { display: block; height: 100%; background: linear-gradient(90deg, #0284c7, #38bdf8); }
.sv2-bar.sec i { background: linear-gradient(90deg, #16a34a, #4ade80); }
.sv2-bar.ind i { background: linear-gradient(90deg, #d97706, #fbbf24); }
.sv2-bar.def i { background: linear-gradient(90deg, #7c3aed, #a78bfa); }
.sv2-bar.mor i { background: linear-gradient(90deg, #0d9488, #2dd4bf); }

.sv2-sec-label { font-size: 13px; font-weight: 700; color: #7dd3fc; margin-bottom: 6px; }
.sv2-node-fleets { display: flex; flex-direction: column; gap: 5px; }
.sv2-mini-fleet {
  display: flex; justify-content: space-between; font-size: 13px; padding: 6px 9px; border-radius: 6px;
  background: rgba(15, 23, 42, 0.75);
}
.sv2-mini-fleet.empire { border-left: 3px solid #d8b26a; }
.sv2-mini-fleet.alliance { border-left: 3px solid #38bdf8; }

.sv2-ap-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.sv2-ap-btn {
  text-align: left; padding: 8px 10px; border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.28); background: rgba(15, 23, 42, 0.74);
  color: #e2e8f0; cursor: pointer; display: flex; flex-direction: column; gap: 3px;
}
.sv2-ap-btn:hover:not(:disabled) { border-color: #38bdf8; background: rgba(56, 189, 248, 0.14); }
.sv2-ap-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.sv2-ap-btn b { font-size: 13.5px; }
.sv2-ap-btn small { font-size: 12px; color: #94a3b8; }
.sv2-fezzan-info { font-size: 13px; color: #a7f3d0; margin-bottom: 6px; }

.sv2-hint-bar {
  position: fixed; bottom: 10px; left: 50%; transform: translateX(-50%); z-index: 15;
  font-size: 13px; color: #cbd5e1; background: rgba(5, 11, 24, 0.86);
  padding: 5px 16px; border-radius: 999px; border: 1px solid rgba(148, 163, 184, 0.22); white-space: nowrap;
}
.sv2-hint-bar b { color: #fde047; }

.sv2-toast {
  position: fixed; top: 98px; left: 50%; transform: translateX(-50%); z-index: 40;
  padding: 9px 18px; border-radius: 999px; background: rgba(12, 24, 48, 0.95);
  border: 1px solid #38bdf8; color: #e0f2fe; font-size: 14px; font-weight: 700;
}

.sv2-modal-mask {
  position: fixed; inset: 0; z-index: 60; background: rgba(2, 6, 18, 0.78);
  backdrop-filter: blur(5px); display: flex; align-items: center; justify-content: center; padding: 18px;
}
.sv2-enc-card {
  width: 660px; max-width: 94%; max-height: 92%; overflow-y: auto; background: rgba(8, 16, 34, 0.96);
  border: 1px solid rgba(251, 191, 36, 0.5); border-radius: 12px; padding: 22px 26px;
  text-align: center; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
}
.sv2-enc-kicker { font-size: 11px; color: #fca5a5; letter-spacing: 0.08em; margin-bottom: 4px; }
.sv2-enc-title { font-size: 20px; font-weight: 800; color: #fef08a; margin-bottom: 6px; }
.sv2-enc-map { font-size: 12px; color: #bae6fd; margin-bottom: 14px; }
.sv2-enc-sides { display: grid; grid-template-columns: 1fr 40px 1fr; gap: 10px; align-items: center; margin-bottom: 18px; }
.sv2-enc-side { text-align: left; padding: 10px; border-radius: 8px; background: rgba(15, 23, 42, 0.75); }
.sv2-enc-side.empire { border: 1px solid rgba(216, 178, 106, 0.45); }
.sv2-enc-side.alliance { border: 1px solid rgba(56, 189, 248, 0.45); }
.sv2-enc-side-head { font-size: 11px; font-weight: 700; margin-bottom: 6px; color: #cbd5e1; }
.sv2-enc-fl { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; font-size: 12px; }
.sv2-enc-fl small { display: block; font-size: 10px; color: #94a3b8; }
.sv2-enc-avatar { width: 30px; height: 37px; object-fit: cover; border-radius: 4px; }
.sv2-enc-vs { font-size: 16px; font-weight: 900; color: #fde047; }
.sv2-enc-actions { display: flex; justify-content: center; gap: 12px; flex-wrap: wrap; }

.sv2-sc-list { display: flex; flex-direction: column; gap: 8px; margin: 14px 0; text-align: left; }
.sv2-sc-btn {
  padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(15, 23, 42, 0.72); color: #e2e8f0; cursor: pointer; display: flex; flex-direction: column; gap: 2px;
}
.sv2-sc-btn.active { border-color: #fde047; background: rgba(251, 191, 36, 0.14); }
.sv2-sc-btn small { font-size: 11px; color: #94a3b8; }
.sv2-fac-pick { display: flex; justify-content: center; gap: 10px; margin-bottom: 16px; }

.sv2-btn {
  padding: 7px 14px; border-radius: 7px; border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.86); color: #e2e8f0; font-size: 13.5px; font-weight: 600; cursor: pointer;
}
.sv2-btn:hover { border-color: #38bdf8; color: #fff; }
.sv2-btn.mini { padding: 5px 10px; font-size: 12.5px; }
.sv2-btn.big { padding: 11px 18px; font-size: 14.5px; }
.sv2-btn.gold { border-color: #fbbf24; background: rgba(217, 119, 6, 0.25); color: #fef08a; }
.sv2-btn.geier {
  position: relative; overflow: hidden;
  border-color: rgba(167, 139, 250, 0.72);
  background: linear-gradient(135deg, rgba(76, 29, 149, 0.62), rgba(49, 46, 129, 0.68));
  color: #f3e8ff;
}
.sv2-btn.geier:hover:not(:disabled) { border-color: #c4b5fd; box-shadow: 0 0 14px rgba(139, 92, 246, 0.45); }
.sv2-btn.geier.firing { border-color: #e9d5ff; color: #ffffff; cursor: wait; }
.sv2-geier-prog {
  position: absolute; left: 0; bottom: 0; height: 3px;
  background: linear-gradient(90deg, #8b5cf6, #e9d5ff);
  transition: width 0.14s linear;
}
.sv2-btn.active { border-color: #38bdf8; background: rgba(56, 189, 248, 0.22); color: #e0f2fe; }
.sv2-btn.danger { border-color: rgba(248, 113, 113, 0.45); color: #fca5a5; }
.sv2-btn.alert-pulse {
  border-color: #f59e0b;
  background: rgba(217, 119, 6, 0.34);
  color: #fef08a;
  box-shadow: 0 0 12px rgba(245, 158, 11, 0.42);
}
.sv2-officer-box.clickable { cursor: pointer; transition: border-color 0.16s, box-shadow 0.16s; }
.sv2-officer-box.clickable:hover { border-color: #fde047; box-shadow: 0 0 14px rgba(251, 191, 36, 0.25); }
.sv2-skill-count { color: #34d399; font-weight: 700; }

.sv2-ensign-box {
  pointer-events: auto;
  background: linear-gradient(155deg, rgba(16, 28, 52, 0.90), rgba(8, 16, 34, 0.90));
  border: 1px solid rgba(245, 196, 81, 0.44);
  border-radius: 9px;
  padding: 9px 10px;
  backdrop-filter: blur(8px);
}
.sv2-ensign-sub { font-size: 13px; color: #cbd5e1; margin-bottom: 8px; }
.sv2-ensign-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }

.sv2-setup-card { width: 720px; max-height: 92%; overflow-y: auto; text-align: left; }
.sv2-rec-tag {
  font-style: normal; font-size: 10px; padding: 1px 6px; margin-left: 6px;
  border-radius: 99px; background: rgba(52, 211, 153, 0.20); color: #6ee7b7;
}
.sv2-protag-box {
  margin: 0 0 14px; padding: 10px 12px; border-radius: 8px;
  background: rgba(15, 23, 42, 0.65); border: 1px solid rgba(148, 163, 184, 0.22);
}
.sv2-protag-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 700; color: #fde68a; margin-bottom: 8px; }
.sv2-protag-list { display: flex; flex-wrap: wrap; gap: 7px; max-height: 120px; overflow-y: auto; }
.sv2-protag-chip {
  display: flex; align-items: center; gap: 7px; padding: 6px 9px; border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.28); background: rgba(15, 23, 42, 0.85);
  color: #e2e8f0; cursor: pointer; text-align: left;
}
.sv2-protag-chip.active { border-color: #fde047; background: rgba(245, 196, 81, 0.16); }
.sv2-protag-chip b { display: block; font-size: 12px; }
.sv2-protag-chip small { display: block; font-size: 10px; color: #94a3b8; }
.sv2-chip-ava { width: 28px; height: 35px; object-fit: cover; border-radius: 4px; }
.sv2-checkbox-row {
  display: flex; align-items: center; gap: 7px; margin-top: 9px;
  font-size: 11px; color: #cbd5e1; cursor: pointer;
}

.sv2-inc-card, .sv2-hist-card { width: 650px; text-align: left; }
.sv2-hist-card.if_fork { border-color: #f5c451; box-shadow: 0 0 36px rgba(245, 196, 81, 0.24); }
.sv2-fork-banner {
  margin: 8px 0; padding: 7px 10px; border-radius: 6px;
  background: rgba(245, 196, 81, 0.14); border: 1px solid rgba(245, 196, 81, 0.42);
  color: #fef08a; font-size: 12px; font-weight: 700;
}
.sv2-inc-desc { font-size: 13px; color: #e2e8f0; line-height: 1.65; margin: 10px 0 14px; }
.sv2-inc-choices { display: flex; flex-direction: column; gap: 8px; }
.sv2-inc-btn {
  text-align: left; padding: 10px 13px; border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.30); background: rgba(15, 23, 42, 0.80);
  color: #f8fafc; cursor: pointer; transition: border-color 0.15s, background 0.15s;
}
.sv2-inc-btn:hover { border-color: #38bdf8; background: rgba(56, 189, 248, 0.14); }
.sv2-inc-btn.fork { border-color: rgba(245, 196, 81, 0.50); background: rgba(245, 196, 81, 0.10); }
.sv2-inc-btn.fork:hover { border-color: #fde047; background: rgba(245, 196, 81, 0.20); }
.sv2-inc-ch-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; }
.sv2-inc-btn small { display: block; margin-top: 3px; font-size: 11px; color: #94a3b8; }
.sv2-bonus-pill {
  font-size: 10px; padding: 1px 7px; border-radius: 99px;
  background: rgba(52, 211, 153, 0.20); color: #6ee7b7; font-weight: 700;
}
.sv2-fl-staff {
  font-size: 10px;
  color: #93c5fd;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sv2-staff-role-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 99px;
  background: rgba(56, 189, 248, 0.20);
  border: 1px solid rgba(56, 189, 248, 0.45);
  color: #bae6fd;
}
.sv2-inline-btn.staff {
  border-color: rgba(56, 189, 248, 0.48);
  color: #bae6fd;
  background: rgba(14, 165, 233, 0.16);
}
.sv2-inline-btn.staff:hover {
  border-color: #f5c451;
  color: #fef08a;
  background: rgba(245, 196, 81, 0.18);
}
.sv2-contested-cta {
  padding: 8px 9px;
  margin-bottom: 6px;
  border-radius: 7px;
  background: linear-gradient(135deg, rgba(153, 27, 27, 0.45), rgba(120, 53, 15, 0.42));
  border: 1px solid rgba(248, 113, 113, 0.65);
}
.sv2-contested-msg {
  font-size: 11px;
  font-weight: 800;
  color: #fecaca;
  margin-bottom: 6px;
}
.sv2-enc-banner {
  margin: 8px 0 10px;
  padding: 9px 12px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.55;
  text-align: left;
  background: rgba(153, 27, 27, 0.34);
  border: 1px solid rgba(248, 113, 113, 0.52);
  color: #fee2e2;
}
.sv2-enc-banner.supreme_remote {
  background: rgba(14, 116, 144, 0.24);
  border-color: rgba(56, 189, 248, 0.48);
  color: #e0f2fe;
}
.sv2-enc-retreat-row {
  margin-top: 9px;
}
.sv2-enc-retreat-btn {
  width: 100%;
  padding: 8px 12px;
  border-color: rgba(251, 191, 36, 0.48);
  background: rgba(120, 53, 15, 0.34);
  color: #fde68a;
  font-size: 12px;
  font-weight: 700;
}
.sv2-enc-retreat-btn:hover {
  border-color: rgba(253, 224, 71, 0.82);
  background: rgba(146, 64, 14, 0.52);
}
.sv2-enc-retreat-locked {
  padding: 7px 11px;
  border-radius: 6px;
  font-size: 11.5px;
  color: #94a3b8;
  background: rgba(15, 23, 42, 0.72);
  border: 1px dashed rgba(148, 163, 184, 0.32);
}
.sv2-enc-defer-row {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 163, 184, 0.16);
}
.sv2-enc-defer-btn {
  background: transparent;
  border: none;
  color: #94a3b8;
  font-size: 11.5px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.sv2-enc-defer-btn:hover {
  color: #e2e8f0;
}
.sv2-ending-card { width: min(720px, 94%); max-height: 92%; overflow-y: auto; }
.sv2-ending-hero {
  display: flex;
  gap: 14px;
  align-items: center;
  margin: 12px 0;
  padding: 12px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(245, 196, 81, 0.35);
}
.sv2-ending-ava {
  width: 64px;
  height: 80px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid rgba(245, 196, 81, 0.5);
  flex-shrink: 0;
}
.sv2-ending-meta { display: flex; flex-direction: column; gap: 4px; text-align: left; }
.sv2-ending-meta b { font-size: 15px; color: #fef08a; }
.sv2-ending-meta small { font-size: 12px; color: #cbd5e1; }
.sv2-ending-forks {
  margin: 8px 0 14px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sv2-ending-fork-row {
  padding: 7px 10px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.22);
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sv2-ending-fork-row small { color: #94a3b8; }
.sv2-fork-tag {
  display: inline-block;
  width: fit-content;
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 4px;
  margin-bottom: 2px;
}
.sv2-fork-tag.if_fork { background: rgba(192, 132, 252, 0.22); color: #e9d5ff; }
.sv2-fork-tag.canon { background: rgba(56, 189, 248, 0.20); color: #bae6fd; }
.sv2-lbl-radar {
  font-size: 11.5px; font-weight: 700; padding: 0 5px; border-radius: 3px;
  background: rgba(245, 158, 11, 0.25); color: #fde68a; border: 1px solid rgba(251, 191, 36, 0.45);
}
.sv2-tier-pill {
  font-size: 12px; font-weight: 800; padding: 2px 8px; border-radius: 99px;
  background: rgba(56, 189, 248, 0.20); border: 1px solid rgba(56, 189, 248, 0.48); color: #bae6fd;
}
.sv2-tier-pill.t3 { background: rgba(245, 196, 81, 0.20); border-color: rgba(251, 191, 36, 0.55); color: #fef08a; }
.sv2-tier-pill.t4 { background: rgba(219, 39, 119, 0.24); border-color: rgba(244, 114, 182, 0.62); color: #fbcfe8; }
.sv2-officer-office { font-size: 13px; color: #bae6fd; margin-top: 2px; font-weight: 600; }
.sv2-cam-group { display: flex; gap: 4px; }
.sv2-menu-wrap { position: relative; }
.sv2-sys-popover {
  position: absolute; top: 38px; right: 0; min-width: 186px; z-index: 45;
  display: flex; flex-direction: column; gap: 5px; padding: 7px;
  border-radius: 8px; background: rgba(8, 16, 34, 0.96);
  border: 1px solid rgba(56, 189, 248, 0.45); box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
}
.sv2-sys-popover button {
  text-align: left; padding: 8px 11px; border-radius: 6px; border: 1px solid transparent;
  background: transparent; color: #e2e8f0; font-size: 13.5px; cursor: pointer;
}
.sv2-sys-popover button:hover { background: rgba(56, 189, 248, 0.16); border-color: rgba(56, 189, 248, 0.35); }
.sv2-sys-popover button.danger { color: #fca5a5; }
.sv2-directive-box {
  pointer-events: auto;
  background: linear-gradient(155deg, rgba(16, 28, 56, 0.92), rgba(8, 16, 36, 0.92));
  border: 1px solid rgba(56, 189, 248, 0.52);
  border-radius: 10px; padding: 11px 13px; backdrop-filter: blur(8px);
}
.sv2-directive-box.done { border-color: rgba(74, 222, 128, 0.48); opacity: 0.85; }
.sv2-dir-title { font-size: 14px; font-weight: 800; color: #fef08a; margin-bottom: 5px; }
.sv2-dir-desc { margin: 0 0 8px; font-size: 13px; color: #cbd5e1; line-height: 1.5; }
.sv2-dir-foot { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #94a3b8; }
.sv2-ally-toggle-head {
  display: flex; justify-content: space-between; align-items: center;
  margin-top: 6px; padding: 8px 10px; border-radius: 7px; cursor: pointer;
  background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(148, 163, 184, 0.24);
  font-size: 13px; font-weight: 700; color: #93c5fd;
}
.sv2-ally-mini-card {
  padding: 8px 10px; border-radius: 7px;
  background: rgba(15, 23, 42, 0.58); border: 1px solid rgba(148, 163, 184, 0.18);
}
.sv2-fog-box {
  padding: 12px; border-radius: 8px;
  background: rgba(15, 23, 42, 0.78); border: 1px dashed rgba(148, 163, 184, 0.36);
}
.sv2-fog-title { font-size: 14px; font-weight: 800; color: #fde68a; margin-bottom: 5px; }
.sv2-fog-desc { margin: 0 0 10px; font-size: 13px; color: #cbd5e1; line-height: 1.55; }
.sv2-radar-contact-row {
  display: flex; justify-content: space-between; align-items: center;
  padding: 7px 10px; border-radius: 6px; font-size: 13px;
  background: rgba(245, 158, 11, 0.16); border: 1px solid rgba(251, 191, 36, 0.42); color: #fde68a;
}
.sv2-remote-clash-note {
  padding: 9px 11px; border-radius: 7px; font-size: 13px; line-height: 1.5;
  background: rgba(30, 41, 59, 0.85); border: 1px solid rgba(148, 163, 184, 0.32); color: #cbd5e1;
}
.sv2-scope-note {
  padding: 9px 11px; border-radius: 7px; font-size: 13px; line-height: 1.52;
  background: rgba(15, 23, 42, 0.72); border: 1px dashed rgba(148, 163, 184, 0.32); color: #94a3b8;
}
.sv2-command-dock {
  position: fixed; bottom: 10px; left: 50%; transform: translateX(-50%); z-index: 22;
  display: flex; align-items: center; gap: 6px; padding: 7px 12px;
  border-radius: 12px; background: rgba(6, 13, 28, 0.92);
  border: 1px solid rgba(56, 189, 248, 0.40); backdrop-filter: blur(10px);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.65);
  white-space: nowrap; max-width: calc(100% - 24px); overflow-x: auto;
}
.sv2-dock-role {
  display: flex; align-items: center; gap: 6px; padding: 0 10px 0 4px;
  border-right: 1px solid rgba(148, 163, 184, 0.25); font-size: 13px; color: #cbd5e1;
  white-space: nowrap; flex-shrink: 0;
}
.sv2-dock-badge {
  font-size: 12px; font-weight: 900; padding: 2px 7px; border-radius: 5px;
  background: rgba(56, 189, 248, 0.22); color: #bae6fd;
}
.sv2-dock-badge.t3 { background: rgba(245, 196, 81, 0.24); color: #fef08a; }
.sv2-dock-badge.t4 { background: rgba(219, 39, 119, 0.28); color: #fbcfe8; }
.sv2-dock-btn {
  display: inline-flex; align-items: center; gap: 5px; padding: 7px 12px;
  border-radius: 8px; border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.85); color: #e2e8f0; font-size: 13.5px; cursor: pointer;
  white-space: nowrap; flex-shrink: 0;
  transition: all 0.14s ease;
}
.sv2-dock-btn:hover { border-color: #38bdf8; background: rgba(56, 189, 248, 0.18); transform: translateY(-1px); }
.sv2-dock-btn.gold { border-color: rgba(251, 191, 36, 0.55); background: rgba(217, 119, 6, 0.22); color: #fef08a; }
.sv2-dock-btn.cyan { border-color: rgba(56, 189, 248, 0.50); color: #bae6fd; }
.sv2-transfer-list { display: flex; flex-direction: column; gap: 7px; max-height: 290px; overflow-y: auto; }
.sv2-transfer-row {
  display: flex; align-items: center; gap: 10px; padding: 8px 10px;
  border-radius: 8px; background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(148, 163, 184, 0.24);
}
.sv2-transfer-info { flex: 1; min-width: 0; text-align: left; }
.sv2-transfer-info b { display: block; font-size: 12px; color: #f8fafc; }
.sv2-transfer-info small { font-size: 10.5px; color: #94a3b8; }
.w-full { width: 100%; }
</style>
