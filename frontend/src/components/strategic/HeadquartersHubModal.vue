<template>
  <div class="hq-mask" @click.self="emit('close')">
    <div class="hq-shell" :class="playerFaction" data-hq-hub>
      <!-- 顶部据点横幅与部门面包屑 -->
      <header class="hq-header">
        <div class="hq-loc">
          <div class="hq-kicker">
            {{ isEmp ? 'GALACTIC EMPIRE · 帝国军政据点枢纽' : 'FREE PLANETS ALLIANCE · 同盟军政据点枢纽' }}
            · {{ garrisonName }}星港
          </div>
          <div class="hq-title-row">
            <h2>{{ currentDeptTitle }}</h2>
            <span class="hq-tier-pill" :class="'t' + authority.tier">{{ authority.tierCode }} · {{ authority.officeTitle }}</span>
          </div>
        </div>

        <div class="hq-resources">
          <span class="hq-res-chip">行动点 <b>AP {{ ap }}/{{ maxAp }}</b></span>
          <span v-if="authority.canAccessTreasury" class="hq-res-chip gold">国库 <b>{{ treasury.toLocaleString() }}</b></span>
          <span class="hq-res-chip cyan">预备舰库 <b>{{ totalReserve.toLocaleString() }} 艘</b></span>
          <button v-if="activeDept !== 'hub'" type="button" class="hq-btn" data-hq-back-hub @click="activeDept = 'hub'">
            🏛 返回六大部门
          </button>
          <button type="button" class="hq-btn danger" data-hq-close @click="emit('close')">
            ✕ 返回银河星图
          </button>
        </div>
      </header>

      <!-- 快速部门切换导览栏（身处任意部门时一键横切） -->
      <nav v-if="activeDept !== 'hub'" class="hq-subnav">
        <button
          v-for="d in DEPARTMENTS"
          :key="d.id"
          type="button"
          class="hq-nav-pill"
          :class="{ active: activeDept === d.id }"
          :data-hq-nav="d.id"
          @click="activeDept = d.id"
        >
          {{ d.icon }} {{ isEmp ? d.empireName.split('·')[0].trim() : d.allianceName.split('·')[0].trim() }}
        </button>
      </nav>

      <!-- ==================== 入口视图：六大部门据点大厅 ==================== -->
      <div v-if="activeDept === 'hub'" class="hq-body hq-hub-view">
        <!-- 顶部：统帅部本月战役总方针（AI域①） + 个人军令速览 -->
        <div class="hq-banner-grid">
          <div class="hq-doctrine-card" v-if="myDoctrine">
            <div class="hq-doc-top">
              <span>📡 {{ isEmp ? '帝国最高统帅部' : '同盟统合作战本部' }} · 本月战役总方针</span>
              <span class="hq-ai-tag" :class="myDoctrine.source">{{ myDoctrine.source === 'llm' ? 'AI 战略总脑' : '兵棋推演' }}</span>
            </div>
            <div class="hq-doc-title">《{{ myDoctrine.strategyTitle }}》 · 签发：{{ myDoctrine.supremeName }}</div>
            <p class="hq-doc-text">{{ myDoctrine.objectiveText }}</p>
          </div>
          <div class="hq-doctrine-card" v-else>
            <div class="hq-doc-top"><span>📡 最高统帅部战情通报</span></div>
            <div class="hq-doc-title">{{ garrisonName }}星港全员战备中</div>
            <p class="hq-doc-text">选择下方任一军政部门进入办理本月政务、舰队 3D 整编、作战演训、情报侦察或官邸拜访。</p>
          </div>

          <div class="hq-brief-card">
            <div class="hq-doc-top">
              <span>🎖 当前身位与本月焦点</span>
              <b>{{ career.admiral.name }} · {{ career.rankName }}</b>
            </div>
            <p class="hq-doc-text">{{ authority.dutyBrief }}</p>
            <div v-if="activeDirective && !activeDirective.completed" class="hq-dir-inline">
              <span>📌 本月军令：<b>{{ activeDirective.title }}</b>（赏功 +{{ activeDirective.rewardMerits }}）</span>
            </div>
          </div>
        </div>

        <!-- 六大部门入口大卡片（三国志8式据点设施导览） -->
        <div class="hq-dept-grid">
          <button
            v-for="d in DEPARTMENTS"
            :key="d.id"
            type="button"
            class="hq-dept-card"
            :class="d.accent"
            :data-hq-dept="d.id"
            @click="activeDept = d.id"
          >
            <div class="hq-dept-head">
              <span class="hq-dept-icon">{{ d.icon }}</span>
              <div class="hq-dept-titles">
                <strong>{{ isEmp ? d.empireName : d.allianceName }}</strong>
                <small>{{ isEmp ? d.empireSub : d.allianceSub }}</small>
              </div>
              <span v-if="deptBadge(d.id)" class="hq-dept-badge">{{ deptBadge(d.id) }}</span>
            </div>
            <div class="hq-dept-bullets">
              <span v-for="(b, idx) in deptTierBullets(d.id)" :key="idx" class="hq-bullet">{{ b }}</span>
            </div>
            <div class="hq-dept-foot">
              <span>进入部门 →</span>
            </div>
          </button>
        </div>
      </div>

      <!-- ==================== 部门 ①：总督府 / 军务省·三长官大楼 ==================== -->
      <div v-else-if="activeDept === 'chancellery'" class="hq-body hq-two-col">
        <div class="hq-col">
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>🏛 管辖星系内政与战略三大基地建设</strong>
              <select v-model.number="govNodeId" class="hq-select sm">
                <option v-for="s in governableSystems" :key="s.id" :value="s.id">
                  {{ s.name }}（繁{{ s.economy }} / 治{{ s.security }} / 工{{ s.industry }} / 防{{ s.defense }}）
                </option>
              </select>
            </div>
            <div v-if="govSystem" class="hq-gov-box">
              <div class="hq-stat-strip">
                <span>繁荣 <b>{{ govSystem.economy }}</b></span>
                <span>治安 <b>{{ govSystem.security }}</b></span>
                <span>工业 <b>{{ govSystem.industry }}</b></span>
                <span>城防 <b>{{ govSystem.defense }}</b></span>
                <span>民心 <b>{{ govSystem.morale }}</b></span>
              </div>

              <button
                v-if="hasGovIncident"
                type="button"
                class="hq-btn gold w-full"
                style="margin-bottom:8px;"
                @click="emit('open-incident')"
              >
                ⚡ 处置「{{ govSystem.name }}」本月突发政务急报！
              </button>

              <div class="hq-action-grid">
                <button type="button" class="hq-act-btn" :disabled="ap <= 0" @click="doPlanetAct('develop_economy')">
                  <b>星港商贸开发</b><small>繁荣+ · 推动都会演进 (-1AP)</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0" @click="doPlanetAct('patrol_security')">
                  <b>巡逻肃清治安</b><small>治安+ · 解除海盗红警 (-1AP)</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0" @click="doPlanetAct('expand_industry')">
                  <b>轨道船坞扩建</b><small>工业+ · 提升产舰基数 (-1AP)</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0" @click="doPlanetAct('fortify_defense')">
                  <b>部署防御卫星</b><small>城防+ · 加固星系防线 (-1AP)</small>
                </button>
              </div>

              <!-- 战略三大基地建设计划（兵工厂 / 防卫基地 / 驻留基地） -->
              <div class="hq-sub-head">🏗 战略三大设施建设（工期 1~2 月竣工）</div>
              <div class="hq-fac-grid">
                <div v-for="fk in FACILITY_KINDS" :key="fk" class="hq-fac-item">
                  <div class="hq-fac-top">
                    <b>{{ FACILITY_SPECS[fk].name }}</b>
                    <span class="hq-lv-pill">Lv.{{ facilityLevelOf(govSystem, fk) }}/{{ FACILITY_SPECS[fk].maxLevel }}</span>
                  </div>
                  <small>{{ FACILITY_SPECS[fk].desc }}</small>
                  <button
                    type="button"
                    class="hq-btn cyan"
                    :disabled="ap <= 0 || facilityLevelOf(govSystem, fk) >= FACILITY_SPECS[fk].maxLevel || (fk === 'arsenal' && authority.tier < 3)"
                    @click="buildFacility(fk)"
                  >
                    {{ facilityLevelOf(govSystem, fk) >= FACILITY_SPECS[fk].maxLevel ? '已满级' : (fk === 'arsenal' && authority.tier < 3 ? '需准将 T3+' : `动工升级 (-1AP · ${FACILITY_SPECS[fk].buildMonths}月)`) }}
                  </button>
                </div>
              </div>

              <div v-if="myFacilityOrders.length > 0" class="hq-queue">
                <div v-for="fo in myFacilityOrders" :key="fo.id" class="hq-q-row">
                  <span>🏗 {{ fo.nodeName }} · {{ FACILITY_SPECS[fo.kind].name }} Lv.{{ fo.targetLevel }}</span>
                  <b>剩余 {{ fo.monthsRemaining }} 月竣工</b>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="hq-col">
          <!-- 上司军令（T1/T2）与人事调任 -->
          <div class="hq-card" v-if="authority.tier <= 2">
            <div class="hq-card-head">
              <strong>📌 本月直属长官军令与人事晋升</strong>
              <span v-if="activeDirective" class="hq-lv-pill">{{ activeDirective.completed ? '已完成' : '执行中' }}</span>
            </div>
            <div v-if="activeDirective" class="hq-dir-box">
              <div class="hq-dir-t">{{ activeDirective.title }}（赏功 +{{ activeDirective.rewardMerits }}）</div>
              <p>{{ activeDirective.description }}</p>
              <small>签发长官：{{ activeDirective.issuerName }}（{{ activeDirective.issuerRank }}）</small>
            </div>
            <div v-if="authority.canApplyStaffTransfer" class="hq-transfer-box">
              <div class="hq-sub-head">🎖 申请调任主力舰队幕僚（T1 → T2）</div>
              <p class="hq-muted">满足「功勋 ≥ 260 / 上尉 / 1封举荐信」任一条件即可调入停泊主力舰队任副官参谋。</p>
              <div v-if="canApplyStaffTransferNow" class="hq-mini-list">
                <div v-for="fl in dockedMyFleets.slice(0, 5)" :key="fl.id" class="hq-q-row">
                  <span><b>{{ fl.name }}</b>（司令：{{ fl.admiral.name }} · 副官 {{ fl.staff.length }}/5）</span>
                  <button type="button" class="hq-btn gold" :disabled="ap <= 0 || fl.staff.length >= 5" @click="applyTransfer(fl.id)">申请调任 (-1AP)</button>
                </div>
              </div>
              <div v-else class="hq-lock">
                🔒 当前资历：功勋 {{ career.merits }}/260 · {{ career.rankName }} · 举荐信 {{ career.recommendations }} 封
              </div>
            </div>
          </div>

          <!-- T4 全国军务财政税率 -->
          <div class="hq-card" v-if="authority.canConductNationalFezzan">
            <div class="hq-card-head">
              <strong>⚖ {{ isEmp ? '军务省' : '国防委员会' }} · 全国战时财政税率</strong>
            </div>
            <div class="hq-tax-row">
              <button type="button" class="hq-act-btn" :class="{ active: currentTax === 'low' }" @click="setTax('low')">
                <b>轻税休养</b><small>税收 -15% · 全境民心回升</small>
              </button>
              <button type="button" class="hq-act-btn" :class="{ active: currentTax === 'normal' }" @click="setTax('normal')">
                <b>标准常税</b><small>财政收入与民生均衡</small>
              </button>
              <button type="button" class="hq-act-btn" :class="{ active: currentTax === 'high' }" @click="setTax('high')">
                <b>战时重税</b><small>税收 +28% · 治安与民心承压</small>
              </button>
            </div>
          </div>

          <!-- T3/T4 统帅部军议提案 -->
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>🏛 统帅部军议提案（每月 1 次 · 接入 AI 群臣辩论评议）</strong>
              <span class="hq-lv-pill">{{ career.councilSubmittedThisMonth ? '本月已议' : '待呈提案' }}</span>
            </div>
            <template v-if="authority.canSubmitCouncil">
              <div class="hq-action-grid">
                <button type="button" class="hq-act-btn" :disabled="ap <= 0 || career.councilSubmittedThisMonth" @click="submitCouncil('offensive_push')">
                  <b>前线攻势作战案</b><small>动员友军主力压境 + 全军士气 +8</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0 || career.councilSubmittedThisMonth" @click="submitCouncil('fortress_bastion')">
                  <b>要塞防线整备案</b><small>首都/要塞/驻地城防 +8 · 治安 +6</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0 || career.councilSubmittedThisMonth" @click="submitCouncil('logistics_surge')">
                  <b>战时特别军费案</b><small>国库增拨 +2,400 · 全军补给 100%</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0 || career.councilSubmittedThisMonth" @click="submitCouncil('intelligence_net')">
                  <b>全星域侦察扩编案</b><small>2 个月敌军动向透视 · 情报 +1</small>
                </button>
              </div>
            </template>
            <div v-else class="hq-lock">
              🔒 需晋升独立提督（准将 T3）后方可正式列席统帅部军议并提交国策提案。
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== 部门 ②：3D 星际船坞 · 舰队整编厅 ==================== -->
      <div v-else-if="activeDept === 'shipyard'" class="hq-body hq-shipyard-view">
        <FleetShipyardPanel
          :engine="engine"
          :authority="authority"
          :initial-fleet-id="initialFleetId"
          :revision="revision"
          @changed="onInnerChanged"
        />
      </div>

      <!-- ==================== 部门 ③：作战参谋室 / 驻军演训场 ==================== -->
      <div v-else-if="activeDept === 'operations'" class="hq-body hq-two-col">
        <div class="hq-col">
          <div class="hq-card">
            <div class="hq-card-head"><strong>⚔ 实战出击、实弹演训与参谋献策</strong></div>

            <!-- 当前正面接敌星域（本人在场强制参战 / 统帅部前线急电） -->
            <div v-if="engageableNodes.length > 0" class="hq-alert-box">
              <div class="hq-sub-head">🔥 前线正面接敌星域（须即刻裁定迎战或撤退）</div>
              <div v-for="sn in engageableNodes" :key="sn.id" class="hq-q-row">
                <span><b>{{ sn.name }}</b> · {{ engine.isPlayerPresentAtNode(sn.id) ? '你所在舰队已与敌军进入射界！' : '双方主力已正面交锋！' }}</span>
                <button type="button" class="hq-btn gold" @click="engageNode(sn.id)">
                  {{ engine.isPlayerPresentAtNode(sn.id) ? '⚔ 进入战前指挥台' : '📡 裁定前线战事' }}
                </button>
              </div>
            </div>

            <!-- T1/T2 基层出击实战 -->
            <div v-if="authority.tier <= 2" class="hq-action-grid" style="margin-bottom:10px;">
              <button type="button" class="hq-act-btn gold" :disabled="ap <= 0 || career.isWoundedOrDemoted" @click="emit('ensign-mission', 'patrol_pirates')">
                <b>⚔ 率哨戒分队清剿海盗</b><small>直连 3D 战术实战 · 赢取实绩军功 (-1AP)</small>
              </button>
              <button type="button" class="hq-act-btn gold" :disabled="ap <= 0 || career.isWoundedOrDemoted" @click="emit('ensign-mission', 'flank_escort')">
                <b>★ 随主力舰队侧翼护航</b><small>随名将编队协同迎敌 · 高额功勋 (-1AP)</small>
              </button>
            </div>

            <!-- T2 舰队幕僚向司令献策 -->
            <div v-if="authority.canProposeToSuperior" class="hq-sub-block">
              <div class="hq-sub-head">💬 幕僚献策：向所属司令「{{ career.superiorName }}」进言作战目标 (-1AP)</div>
              <div class="hq-inline-form">
                <select v-model.number="proposalNodeId" class="hq-select">
                  <option v-for="s in frontlineTargets" :key="s.id" :value="s.id">
                    {{ s.name }}（{{ s.owner === 'empire' ? '帝国领' : (s.owner === 'alliance' ? '同盟领' : '中立') }}）
                  </option>
                </select>
                <button type="button" class="hq-btn gold" :disabled="ap <= 0 || !proposalNodeId" @click="submitStaffProposal">呈递献策</button>
              </div>
            </div>

            <!-- 舰队实弹演训 -->
            <div class="hq-sub-block" v-if="drillableFleets.length > 0">
              <div class="hq-sub-head">🎯 轨道实弹演训（提振士气 +14、补给 +15、功勋 +75）</div>
              <div class="hq-mini-list">
                <div v-for="fl in drillableFleets.slice(0, 6)" :key="fl.id" class="hq-q-row">
                  <span><b>{{ fl.name }}</b> · 士气 {{ fl.morale }}% · 补给 {{ fl.supply }}%</span>
                  <button type="button" class="hq-btn cyan" :disabled="ap <= 0 || Boolean(fl.march)" @click="doDrill(fl.id)">
                    {{ fl.march ? '航行中' : '组织演训 (-1AP)' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="hq-col">
          <!-- T3/T4 跨星系协同「军事作战计划」 -->
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>📋 {{ isEmp ? '统帅作战本部' : '统合作战本部' }} · 跨星系军事作战计划</strong>
            </div>
            <template v-if="authority.tier >= 3">
              <div class="hq-inline-form" style="margin-bottom:8px;">
                <input v-model="opTitle" type="text" class="hq-input" placeholder="作战代号（例：伊谢尔伦强攻作战）" />
                <select v-model.number="opTargetId" class="hq-select sm">
                  <option v-for="s in allNonSelfOrFrontSystems" :key="s.id" :value="s.id">
                    目标：{{ s.name }}（{{ s.owner === 'empire' ? '帝国' : (s.owner === 'alliance' ? '同盟' : '中立') }}）
                  </option>
                </select>
              </div>
              <div class="hq-sub-head">勾选参战停泊舰队（{{ opFleetIds.length }} 支已选）：</div>
              <div class="hq-check-grid">
                <label v-for="fl in dockedMyFleets" :key="fl.id" class="hq-check-item">
                  <input type="checkbox" :value="fl.id" v-model="opFleetIds" />
                  <span>{{ fl.name }} ({{ totalShips(fl).toLocaleString() }}艘)</span>
                </label>
              </div>
              <button
                type="button"
                class="hq-btn gold w-full"
                style="margin-top:8px;"
                :disabled="opFleetIds.length === 0 || !opTargetId"
                @click="createOpPlan"
              >
                📋 登记军事作战计划
              </button>

              <div class="hq-sub-head" style="margin-top:12px;">已立案作战计划（{{ myOpPlans.length }}）</div>
              <div v-if="myOpPlans.length > 0" class="hq-queue">
                <div v-for="p in myOpPlans" :key="p.id" class="hq-q-row">
                  <div>
                    <b>{{ p.title }}</b> → {{ p.targetNodeName }}（{{ p.fleetIds.length }} 支参战）
                    <small class="hq-tag-inline">{{ p.status === 'planned' ? '待发动' : (p.status === 'launched' ? '已出击' : '已撤销') }}</small>
                  </div>
                  <div v-if="p.status === 'planned'" style="display:flex;gap:5px;">
                    <button type="button" class="hq-btn gold" @click="launchOp(p.id)">🚀 立即出击</button>
                    <button type="button" class="hq-btn danger" @click="cancelOp(p.id)">撤销</button>
                  </div>
                </div>
              </div>
              <div v-else class="hq-muted">暂无待发动的协同作战计划。</div>
            </template>
            <div v-else class="hq-lock">
              🔒 需晋升独立提督（准将 T3）或军政最高层（T4）方可向作战本部立案跨星系协同作战计划。
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== 部门 ④：调查局 / 情报部 · 费沙联络处 ==================== -->
      <div v-else-if="activeDept === 'intelligence'" class="hq-body hq-two-col">
        <div class="hq-col">
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>🛰 星域情报侦察工作（揭破战争迷雾 · 3 个月透明）</strong>
            </div>
            <div v-if="reconCandidates.length > 0" class="hq-mini-list">
              <div v-for="s in reconCandidates" :key="s.id" class="hq-q-row">
                <span><b>{{ s.name }}</b> · {{ intelMap[s.id] === 'radar' ? '📡 前线雷达预警' : '🔒 敌腹地迷雾' }}</span>
                <button type="button" class="hq-btn cyan" :disabled="ap <= 0" @click="runRecon(s.id)">派遣侦察 (-1AP)</button>
              </div>
            </div>
            <div v-else class="hq-muted">当前全部前线邻接星系情报已处于明朗状态。</div>

            <div class="hq-sub-head" style="margin-top:12px;">📋 已探明敌军主力清单（严守战争迷雾，共 {{ revealedEnemyFleets.length }} 支可见）</div>
            <div v-if="revealedEnemyFleets.length > 0" class="hq-mini-list">
              <div v-for="ef in revealedEnemyFleets" :key="ef.id" class="hq-q-row">
                <span><b>{{ ef.name }}</b>（{{ ef.admiral.name }} · 驻 {{ sysName(ef.currentNodeId) }}）</span>
                <b style="color:#fca5a5;">{{ totalShips(ef).toLocaleString() }} 艘</b>
              </div>
            </div>
            <div v-else class="hq-muted">敌方腹地舰队均隐匿于战争迷雾中，请展开侦察或经费沙情报网获取全图军情。</div>
          </div>
        </div>

        <div class="hq-col">
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>💎 费沙自治领联络处 · 回廊外交与暗流情报商行</strong>
              <span class="hq-lv-pill">关系 {{ myFezzanRelation }}/100</span>
            </div>
            <div class="hq-stat-strip" style="margin-bottom:10px;">
              <span>费沙回廊：<b>{{ myFezzanPassage ? '已通行' : '未开放' }}</b></span>
              <span>战时国债：<b>{{ myFezzanDebt.toLocaleString() }}</b></span>
              <span>敌军情报透视：<b>{{ fezzan.intelRevealedMonths ?? 0 }} 月</b></span>
            </div>
            <template v-if="authority.canBuyFezzanIntel">
              <div class="hq-action-grid">
                <button type="button" class="hq-act-btn cyan" :disabled="ap <= 0" @click="doFezzan('buy_intel')">
                  <b>购买全银河暗流军情</b><small>3 个月透视敌国全军与国库 (-1AP)</small>
                </button>
                <button type="button" class="hq-act-btn gold" :disabled="ap <= 0 || !authority.canConductNationalFezzan || myFezzanPassage" @click="doFezzan('passage')">
                  <b>缔结费沙回廊借道密约</b><small>{{ myFezzanPassage ? '已开通南方回廊' : (authority.canConductNationalFezzan ? '解锁南方战略奇袭通道 (-1AP)' : '需元帅/三长官 T4') }}</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0 || !authority.canConductNationalFezzan" @click="doFezzan('merchant_loan')">
                  <b>申请费沙商团战时融资</b><small>{{ authority.canConductNationalFezzan ? '即刻注入军费 +4,000 (-1AP)' : '需元帅/三长官 T4' }}</small>
                </button>
                <button type="button" class="hq-act-btn" :disabled="ap <= 0 || !authority.canConductNationalFezzan" @click="doFezzan('bribe_embargo')">
                  <b>斡旋封锁敌国回廊通行</b><small>{{ authority.canConductNationalFezzan ? '中止敌方费沙借道 6 个月 (-1AP)' : '需元帅/三长官 T4' }}</small>
                </button>
              </div>
            </template>
            <div v-else class="hq-lock">
              🔒 费沙暗流商行仅接待准将（T3）以上独立提督与国家最高层（T4）。
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== 部门 ⑤：军官官邸区 · 拜访与沙龙 ==================== -->
      <div v-else-if="activeDept === 'mansions'" class="hq-body hq-mansions-view">
        <div class="hq-mansion-bar">
          <span>请教兵法方向（拜师 -1AP）：</span>
          <div class="hq-stat-pills">
            <button
              v-for="sk in STAT_LIST"
              :key="sk.key"
              type="button"
              class="hq-mini-pill"
              :class="{ active: mentorStat === sk.key }"
              @click="mentorStat = sk.key"
            >{{ sk.label }}</button>
          </div>
          <span v-if="socialBusy" class="hq-busy-pill">⏳ 正在与「{{ socialBusyName }}」会谈中…</span>
        </div>

        <div class="hq-mansion-grid">
          <div v-for="item in accessibleRelations" :key="item.rel.admiral.id" class="hq-rel-card" :class="{ superior: item.rel.isDirectSuperior }">
            <div class="hq-rel-top">
              <img :src="resolveOfficerPortrait(item.rel.admiral)" class="hq-rel-ava" alt="" />
              <div class="hq-rel-info">
                <div class="hq-rel-name">
                  <b>{{ item.rel.admiral.name }}</b>
                  <span class="hq-lv-pill">{{ item.rel.isDirectSuperior ? '直属长官' : item.rel.admiral.rankName }}</span>
                </div>
                <small>{{ item.rel.campLabel }} · 驻 {{ sysName(item.rel.stationNodeId) }} · {{ item.access.reason }}</small>
                <div class="hq-aff-bar"><span>亲密 {{ item.rel.affinity }}/100</span><div class="hq-abar"><i :style="{ width: item.rel.affinity + '%' }"></i></div></div>
              </div>
            </div>
            <p class="hq-quote">{{ item.rel.lastQuote || '「军务之余不妨常来官邸饮茶论战。」' }}</p>
            <div class="hq-rel-actions">
              <button type="button" class="hq-btn" :disabled="ap <= 0 || socialBusy" @click="emit('visit-officer', item.rel.admiral.id)">拜访 (-1AP)</button>
              <button type="button" class="hq-btn cyan" :disabled="ap <= 0 || socialBusy" @click="emit('train-mentor', item.rel.admiral.id, mentorStat)">请教·{{ statLabel(mentorStat) }}</button>
              <button type="button" class="hq-btn gold" :disabled="ap <= 0 || socialBusy || item.rel.affinity < 60" @click="emit('request-rec', item.rel.admiral.id)">求举荐信</button>
            </div>
          </div>
        </div>

        <div v-if="lockedRelations.length > 0" class="hq-locked-sec">
          <div class="hq-sub-head">🔒 高阶名将官邸门禁（需晋升、亲密或长官引荐后方可登门 · {{ lockedRelations.length }} 位）</div>
          <div class="hq-locked-grid">
            <div v-for="item in lockedRelations" :key="item.rel.admiral.id" class="hq-lock-card">
              <img :src="resolveOfficerPortrait(item.rel.admiral)" class="hq-rel-ava sm" alt="" />
              <div>
                <b>{{ item.rel.admiral.name }}（{{ item.rel.admiral.rankName }}）</b>
                <small>{{ item.access.reason }}</small>
              </div>
            </div>
          </div>
        </div>

        <div v-if="recentDialogues.length > 0" class="hq-card" style="margin-top:10px;">
          <div class="hq-card-head"><strong>📖 官邸会谈与军部批复手札（最新 {{ recentDialogues.length }} 条）</strong></div>
          <div class="hq-mini-list">
            <div v-for="d in recentDialogues.slice(0, 6)" :key="d.id" class="hq-dlg-row">
              <div class="hq-dlg-meta">
                <b>{{ d.speakerName }}（{{ d.speakerRank }}）</b>
                <small>{{ d.dateLabel }} · {{ d.source === 'llm' ? `AI (${d.modelLabel || 'LLM'} · ${d.latencyMs || 0}ms)` : '内置人设' }}</small>
              </div>
              <p>{{ d.text }}</p>
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== 部门 ⑥：银河战史档案馆 · 个人履历 ==================== -->
      <div v-else-if="activeDept === 'archives'" class="hq-body hq-two-col">
        <div class="hq-col">
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>🎖 个人履历、七维军政能力与晋升档案</strong>
              <button type="button" class="hq-btn gold" @click="emit('open-saveload')">💾 存读档中枢</button>
            </div>
            <div class="hq-hero-row">
              <img :src="resolveOfficerPortrait(career.admiral)" class="hq-hero-ava" alt="" />
              <div>
                <div class="hq-hero-name">{{ career.admiral.name }} · <span>{{ career.rankName }}</span></div>
                <div class="hq-muted">职务：{{ authority.officeTitle }} · 驻地：{{ garrisonName }}</div>
                <div class="hq-muted">功勋：<b>{{ career.merits.toLocaleString() }}</b> / {{ career.nextRankMerits.toLocaleString() }} · 举荐信 {{ career.recommendations }} 封</div>
                <div class="hq-muted">战绩：历战 {{ career.battlesFought ?? 0 }} 场（胜 {{ career.victories ?? 0 }} / 败 {{ career.defeats ?? 0 }}）· 服役 {{ career.totalMonthsServed ?? 0 }} 个月</div>
              </div>
            </div>
            <div class="hq-stats-7">
              <div v-for="sk in STAT_LIST" :key="sk.key" class="hq-s7-row">
                <span>{{ sk.label }}</span>
                <div class="hq-abar"><i :style="{ width: career.admiral.stats[sk.key] + '%' }"></i></div>
                <b>{{ career.admiral.stats[sk.key] }}</b>
              </div>
            </div>
            <div v-if="career.learnedSkills.length > 0" class="hq-skills-wrap">
              <span class="hq-sub-head">✦ 已习得名将特技：</span>
              <span v-for="sid in career.learnedSkills" :key="sid" class="hq-lv-pill">{{ sid }}</span>
            </div>
          </div>
        </div>

        <div class="hq-col">
          <!-- AI 职责域 ⑤：后世银河战史编年官评注 -->
          <div class="hq-card">
            <div class="hq-card-head">
              <strong>📜 银河战史编年官评注（后世史家视角）</strong>
              <span class="hq-lv-pill">共 {{ warChronicle.length }} 篇</span>
            </div>
            <div class="hq-mini-list">
              <div v-for="wc in warChronicle" :key="wc.id" class="hq-wc-card">
                <div class="hq-dlg-meta">
                  <b>{{ wc.headline }}</b>
                  <small>{{ wc.dateLabel }} · {{ wc.source === 'llm' ? 'AI 战史官' : '编年档案' }}</small>
                </div>
                <p>{{ wc.commentary }}</p>
              </div>
            </div>

            <div class="hq-sub-head" style="margin-top:12px;">✦ 历史引力与 IF 分岔记录（{{ historyForks.length }} 处）</div>
            <div v-if="historyForks.length > 0" class="hq-mini-list">
              <div v-for="hf in historyForks" :key="hf.eventId" class="hq-q-row">
                <div>
                  <b>{{ hf.dateLabel }} · {{ hf.title }}</b>
                  <small style="display:block;color:#94a3b8;">{{ hf.summary }}</small>
                </div>
                <span class="hq-lv-pill">{{ hf.branch === 'if_fork' ? 'IF 改写' : '正史' }}</span>
              </div>
            </div>
            <div v-else class="hq-muted">历史长河尚未触发重大分岔节点。</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { AdmiralStats7 } from '../../game/brainV2/types';
import type { AuthorityProfile, StrategicIntelLevel } from '../../game/strategicV2/authoritySystemV2';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import {
  DEPARTMENT_DIRECTORY,
  deriveDefaultFacilities,
  FACILITY_SPECS,
  totalReserveShips,
} from '../../game/strategicV2/shipyardSystemV2';
import type { StrategicV2Engine } from '../../game/strategicV2/strategicEngineV2';
import type {
  CouncilProposalKind,
  DepartmentId,
  FacilityBuildKind,
  FezzanActionKind,
  StarSystemV2,
  StrategicFleetV2,
  TaxRatePolicy,
} from '../../game/strategicV2/types';
import { totalLoreShipsOf } from '../../game/tacticalV2/battleBridgeV2';
import FleetShipyardPanel from './FleetShipyardPanel.vue';

const props = defineProps<{
  engine: StrategicV2Engine;
  authority: AuthorityProfile;
  initialDepartment?: DepartmentId;
  initialFleetId?: string | null;
  revision: number;
  socialBusy: boolean;
  socialBusyName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed', message: string): void;
  (e: 'open-incident'): void;
  (e: 'open-saveload'): void;
  (e: 'ensign-mission', kind: 'patrol_pirates' | 'flank_escort'): void;
  (e: 'visit-officer', id: number): void;
  (e: 'train-mentor', id: number, stat: keyof AdmiralStats7): void;
  (e: 'request-rec', id: number): void;
  (e: 'engage-node', nodeId: number): void;
}>();

const DEPARTMENTS = DEPARTMENT_DIRECTORY;
const FACILITY_KINDS: readonly FacilityBuildKind[] = ['arsenal', 'defense_base', 'station_base'];
const STAT_LIST: ReadonlyArray<{ key: keyof AdmiralStats7; label: string }> = [
  { key: 'command', label: '统率' },
  { key: 'operations', label: '运营' },
  { key: 'intelligence', label: '情报' },
  { key: 'mobility', label: '机动' },
  { key: 'attack', label: '攻击' },
  { key: 'defense', label: '防御' },
  { key: 'tactics', label: '战术' },
];

const activeDept = ref<DepartmentId>(props.initialDepartment ?? 'hub');
watch(() => props.initialDepartment, (val) => {
  if (val) activeDept.value = val;
});

const playerFaction = computed(() => props.engine.playerFaction);
const isEmp = computed(() => props.engine.playerFaction === 'empire');
const career = computed(() => { void props.revision; return { ...props.engine.career }; });
const ap = computed(() => { void props.revision; return props.engine.ap; });
const maxAp = computed(() => { void props.revision; return props.engine.maxAp; });
const treasury = computed(() => { void props.revision; return props.engine.treasury[props.engine.playerFaction]; });
const totalReserve = computed(() => { void props.revision; return totalReserveShips(props.engine.reservePool[props.engine.playerFaction]); });
const garrisonName = computed(() => {
  void props.revision;
  return props.engine.getSystem(props.engine.career.garrisonNodeId)?.name ?? (isEmp.value ? '瓦尔哈拉' : '巴拉特');
});
const myDoctrine = computed(() => {
  void props.revision;
  const d = props.engine.monthlyDoctrine[props.engine.playerFaction];
  return d ? { ...d } : null;
});
const activeDirective = computed(() => { void props.revision; return props.engine.activeDirective ? { ...props.engine.activeDirective } : null; });
const warChronicle = computed(() => { void props.revision; return [...props.engine.warChronicle]; });
const historyForks = computed(() => { void props.revision; return [...props.engine.historyForks]; });
const recentDialogues = computed(() => { void props.revision; return [...props.engine.recentDialogues]; });
const currentTax = computed(() => { void props.revision; return props.engine.taxPolicy[props.engine.playerFaction]; });
const fezzan = computed(() => { void props.revision; return { ...props.engine.fezzan }; });
const myFezzanRelation = computed(() => isEmp.value ? fezzan.value.empireRelation : fezzan.value.allianceRelation);
const myFezzanPassage = computed(() => isEmp.value ? fezzan.value.empirePassage : fezzan.value.alliancePassage);
const myFezzanDebt = computed(() => (isEmp.value ? fezzan.value.empireDebt : fezzan.value.allianceDebt) ?? 0);

const currentDeptTitle = computed(() => {
  if (activeDept.value === 'hub') {
    return isEmp.value ? `${garrisonName.value} · 帝国军政据点六大部门` : `${garrisonName.value} · 同盟军政据点六大部门`;
  }
  const meta = DEPARTMENTS.find((d) => d.id === activeDept.value);
  return meta ? (isEmp.value ? meta.empireName : meta.allianceName) : '';
});

// ── 部门 ①：治理与基建 ──
const governableSystems = computed(() => {
  void props.revision;
  return props.engine.systems.filter((s) => props.engine.canPlayerGovernNode(s.id));
});
const govNodeId = ref<number>(props.engine.career.garrisonNodeId);
watch(governableSystems, (list) => {
  if (!list.some((s) => s.id === govNodeId.value) && list.length > 0) {
    govNodeId.value = list[0].id;
  }
}, { immediate: true });
const govSystem = computed(() => {
  void props.revision;
  const s = governableSystems.value.find((x) => x.id === govNodeId.value) ?? governableSystems.value[0] ?? null;
  return s ? { ...s } : null;
});
const hasGovIncident = computed(() => {
  void props.revision;
  return Boolean(props.engine.activeIncident && govSystem.value && props.engine.activeIncident.nodeId === govSystem.value.id);
});
const myFacilityOrders = computed(() => {
  void props.revision;
  return props.engine.facilityOrders.filter((o) => o.faction === props.engine.playerFaction);
});
const canApplyStaffTransferNow = computed(() => {
  const c = career.value;
  return c.merits >= 260 || c.rankIndex >= 3 || c.recommendations >= 1;
});

function facilityLevelOf(s: StarSystemV2, kind: FacilityBuildKind): number {
  const f = deriveDefaultFacilities(s);
  return kind === 'arsenal' ? f.arsenalLevel : (kind === 'defense_base' ? f.defenseBaseLevel : f.stationBaseLevel);
}
function doPlanetAct(action: 'develop_economy' | 'patrol_security' | 'expand_industry' | 'fortify_defense') {
  if (!govSystem.value) return;
  const res = props.engine.performPlanetAction(govSystem.value.id, action);
  emit('changed', res.message);
}
function buildFacility(kind: FacilityBuildKind) {
  if (!govSystem.value) return;
  const res = props.engine.startFacilityConstruction(govSystem.value.id, kind);
  emit('changed', res.message);
}
function setTax(rate: TaxRatePolicy) {
  const res = props.engine.setTaxPolicy(rate);
  emit('changed', res.message);
}
function submitCouncil(kind: CouncilProposalKind) {
  const res = props.engine.submitCouncilProposal(kind);
  emit('changed', res.message);
}
function applyTransfer(fleetId: string) {
  const res = props.engine.applyForStaffTransfer(fleetId);
  emit('changed', res.message);
}

// ── 部门 ③：作战演训与协同计划 ──
const dockedMyFleets = computed(() => {
  void props.revision;
  return props.engine.fleets.filter((f) => f.faction === props.engine.playerFaction && !f.march);
});
const drillableFleets = computed(() => {
  void props.revision;
  return props.engine.fleets.filter(
    (f) => f.faction === props.engine.playerFaction && (props.engine.canPlayerControlFleet(f.id) || props.engine.career.servingFleetId === f.id),
  );
});
const engageableNodes = computed(() => {
  void props.revision;
  return props.engine.getContestedNodeIds()
    .filter((nid) => props.engine.canPlayerEngageNode(nid))
    .map((nid) => props.engine.getSystem(nid)!)
    .filter(Boolean);
});
const intelMap = computed<Record<number, StrategicIntelLevel>>(() => { void props.revision; return props.engine.getStrategicIntelMap(); });
const frontlineTargets = computed(() => {
  void props.revision;
  return props.engine.systems.filter((s) => s.owner !== props.engine.playerFaction && intelMap.value[s.id] !== 'fog');
});
const allNonSelfOrFrontSystems = computed(() => {
  void props.revision;
  return props.engine.systems.filter((s) => s.owner !== props.engine.playerFaction).slice(0, 24);
});
const proposalNodeId = ref<number>(frontlineTargets.value[0]?.id ?? 1);
const opTitle = ref('');
const opTargetId = ref<number>(frontlineTargets.value[0]?.id ?? 1);
const opFleetIds = ref<string[]>([]);
const myOpPlans = computed(() => {
  void props.revision;
  return props.engine.operationPlans.filter((p) => p.faction === props.engine.playerFaction);
});

function submitStaffProposal() {
  const res = props.engine.proposeToSuperior(proposalNodeId.value);
  emit('changed', res.message);
}
function doDrill(fleetId: string) {
  const res = props.engine.drillFleet(fleetId);
  emit('changed', res.message);
}
function createOpPlan() {
  const res = props.engine.createJointOperationPlan(opTargetId.value, opFleetIds.value, opTitle.value);
  if (res.ok) {
    opTitle.value = '';
    opFleetIds.value = [];
  }
  emit('changed', res.message);
}
function launchOp(planId: string) {
  const res = props.engine.launchJointOperationPlan(planId);
  emit('changed', res.message);
}
function cancelOp(planId: string) {
  props.engine.cancelJointOperationPlan(planId);
  emit('changed', '已撤销该协同作战计划。');
}
function engageNode(nodeId: number) {
  emit('engage-node', nodeId);
}
function onInnerChanged(msg: string) {
  emit('changed', msg);
}

// ── 部门 ④：情报局与费沙 ──
const reconCandidates = computed(() => {
  void props.revision;
  return props.engine.systems
    .filter((s) => s.owner !== props.engine.playerFaction && s.owner !== 'neutral' && intelMap.value[s.id] !== 'full')
    .sort((a, b) => (intelMap.value[a.id] === 'radar' ? -1 : 1) - (intelMap.value[b.id] === 'radar' ? -1 : 1))
    .slice(0, 12);
});
const revealedEnemyFleets = computed(() => {
  void props.revision;
  return props.engine.fleets.filter((f) => f.faction !== props.engine.playerFaction && props.engine.isFleetVisibleToPlayer(f));
});
function runRecon(nodeId: number) {
  const res = props.engine.runReconIntelligence(nodeId);
  emit('changed', res.message);
}
function doFezzan(action: FezzanActionKind) {
  const res = props.engine.executeFezzanAction(action);
  emit('changed', res.message);
}

// ── 部门 ⑤：官邸区 ──
const mentorStat = ref<keyof AdmiralStats7>('tactics');
const annotatedRelations = computed(() => {
  void props.revision;
  return props.engine.relations.map((rel) => ({
    rel,
    access: props.engine.getSocialAccess(rel.admiral.id),
  }));
});
const accessibleRelations = computed(() => annotatedRelations.value.filter((x) => x.access.accessible));
const lockedRelations = computed(() => annotatedRelations.value.filter((x) => !x.access.accessible));

function statLabel(k: keyof AdmiralStats7): string {
  return STAT_LIST.find((s) => s.key === k)?.label ?? '战术';
}
function totalShips(fl: StrategicFleetV2): number {
  return totalLoreShipsOf(fl.composition);
}
function sysName(id: number): string {
  return props.engine.getSystem(id)?.name ?? `#${id}`;
}

function deptBadge(id: Exclude<DepartmentId, 'hub'>): string {
  void props.revision;
  if (id === 'chancellery') {
    if (props.engine.activeIncident) return '⚡ 突发急报';
    if (activeDirective.value && !activeDirective.value.completed) return '📌 军令待办';
    return '';
  }
  if (id === 'shipyard') {
    const cnt = props.engine.fleets.filter((f) => f.faction === props.engine.playerFaction).length;
    return `⚓ ${cnt} 支现役`;
  }
  if (id === 'operations') {
    if (engageableNodes.value.length > 0) return `🔥 ${engageableNodes.value.length} 处接敌`;
    return props.authority.tier >= 3 ? `📋 ${myOpPlans.value.filter((p) => p.status === 'planned').length} 计划` : '⚔ 实战演训';
  }
  if (id === 'intelligence') {
    return `🛰 ${reconCandidates.value.filter((s) => intelMap.value[s.id] === 'radar').length} 前线可侦`;
  }
  if (id === 'mansions') {
    return `💬 ${accessibleRelations.value.length} 位可拜访`;
  }
  return `📜 ${warChronicle.value.length} 篇战史`;
}

function deptTierBullets(id: Exclude<DepartmentId, 'hub'>): string[] {
  const t = props.authority.tier;
  if (id === 'chancellery') {
    if (t === 1) return ['领交上司军令', '驻地商贸/治安执勤', '申请调任主力幕僚'];
    if (t === 2) return ['直属长官军令', '驻地防务设施', '功勋晋升考核'];
    if (t === 3) return ['防区星系治理', '兵工厂/基地建设', '列席军议提案'];
    return ['全境税率与军费', '全国三大基地建设', '统帅部军议拍板'];
  }
  if (id === 'shipyard') {
    if (t <= 2) return ['3D 舰队编队检视', '查看国家预备舰库', '晋升准将解锁整编'];
    if (t === 3) return ['直辖舰队 3D 整编', '严守军阶编制上限', '5 名副官任免 / 造船'];
    return ['全军 3D 舰种整编', '新建/解散舰队建制', '全国兵工厂紧急造船'];
  }
  if (id === 'operations') {
    if (t === 1) return ['哨戒清剿 3D 实战', '随军侧翼护航', '积累首战军功'];
    if (t === 2) return ['向所属司令献策', '舰队实弹演训', '随主力出征会战'];
    return ['舰队实弹演训', '跨星系协同作战计划', '一键多舰队同步出击'];
  }
  if (id === 'intelligence') {
    if (t <= 2) return ['前线星域侦察破雾', '查阅已探明敌军', '3 个月情报透明'];
    if (t === 3) return ['前线情报侦察', '费沙黑市购军情', '追踪敌主力动向'];
    return ['全星域侦察破雾', '费沙回廊借道密约', '战时融资与外交封锁'];
  }
  if (id === 'mansions') {
    return ['登门拜访长官同袍', '拜师学艺习得特技', '恳求举荐打开高阶门禁'];
  }
  return ['个人七维能力档案', 'AI 银河战史编年官', 'IF 历史分岔与存读档'];
}

function onKey(e: KeyboardEvent) {
  if (e.code === 'Escape') {
    if (activeDept.value !== 'hub') activeDept.value = 'hub';
    else emit('close');
  }
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<style scoped>
.hq-mask {
  position: fixed;
  inset: 0;
  z-index: 48;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(3, 8, 20, 0.78);
  backdrop-filter: blur(8px);
}
.hq-shell {
  width: min(1340px, 96%);
  height: min(860px, 93%);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  overflow: hidden;
  background: linear-gradient(165deg, rgba(9, 17, 36, 0.97), rgba(5, 11, 24, 0.98));
  border: 1px solid rgba(56, 189, 248, 0.42);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.78);
  color: #e2e8f0;
}
.hq-shell.empire { border-color: rgba(245, 196, 81, 0.48); }
.hq-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 18px;
  background: rgba(6, 13, 28, 0.95);
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
}
.hq-kicker { font-size: 11.5px; letter-spacing: 0.14em; color: #94a3b8; font-weight: 700; }
.hq-title-row { display: flex; align-items: center; gap: 10px; margin-top: 2px; flex-wrap: wrap; }
.hq-title-row h2 { margin: 0; font-size: 18px; color: #f8fafc; }
.hq-tier-pill {
  font-size: 12px; font-weight: 800; padding: 2px 10px; border-radius: 99px;
  background: rgba(56, 189, 248, 0.20); color: #bae6fd; border: 1px solid rgba(56, 189, 248, 0.45);
}
.hq-tier-pill.t3 { background: rgba(245, 196, 81, 0.22); color: #fef08a; border-color: rgba(251, 191, 36, 0.55); }
.hq-tier-pill.t4 { background: rgba(219, 39, 119, 0.25); color: #fbcfe8; border-color: rgba(244, 114, 182, 0.55); }
.hq-resources { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hq-res-chip {
  font-size: 13px; padding: 4px 10px; border-radius: 7px;
  background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(148, 163, 184, 0.28); color: #cbd5e1;
}
.hq-res-chip b { color: #f8fafc; }
.hq-res-chip.gold b { color: #fde047; }
.hq-res-chip.cyan b { color: #7dd3fc; }

.hq-subnav {
  display: flex; gap: 6px; padding: 8px 18px; overflow-x: auto;
  background: rgba(10, 19, 38, 0.85); border-bottom: 1px solid rgba(148, 163, 184, 0.18);
}
.hq-nav-pill {
  padding: 6px 12px; border-radius: 7px; font-size: 13px; font-weight: 700; white-space: nowrap;
  border: 1px solid rgba(148, 163, 184, 0.26); background: rgba(15, 23, 42, 0.78); color: #94a3b8; cursor: pointer;
}
.hq-nav-pill.active, .hq-nav-pill:hover {
  border-color: #f5c451; color: #fef08a; background: rgba(245, 196, 81, 0.16);
}

.hq-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 18px;
}
.hq-shipyard-view { overflow: hidden; display: flex; flex-direction: column; }

.hq-banner-grid {
  display: grid; grid-template-columns: 1.25fr 1fr; gap: 12px; margin-bottom: 14px;
}
.hq-doctrine-card, .hq-brief-card {
  padding: 12px 15px; border-radius: 10px;
  background: rgba(13, 24, 46, 0.88); border: 1px solid rgba(56, 189, 248, 0.30);
}
.hq-doc-top { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #93c5fd; margin-bottom: 4px; }
.hq-doc-title { font-size: 15px; font-weight: 800; color: #fef08a; margin-bottom: 4px; }
.hq-doc-text { margin: 0; font-size: 13.5px; color: #cbd5e1; line-height: 1.5; }
.hq-dir-inline {
  margin-top: 8px; padding: 6px 10px; border-radius: 6px; font-size: 13px; color: #fde68a;
  background: rgba(245, 196, 81, 0.14); border: 1px solid rgba(251, 191, 36, 0.38);
}
.hq-ai-tag { font-size: 11.5px; font-weight: 800; padding: 2px 8px; border-radius: 99px; background: rgba(56, 189, 248, 0.22); color: #7dd3fc; }
.hq-ai-tag.llm { background: rgba(168, 85, 247, 0.28); color: #e9d5ff; }

.hq-dept-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 13px;
}
.hq-dept-card {
  text-align: left;
  display: flex; flex-direction: column; justify-content: space-between; gap: 10px;
  padding: 15px; border-radius: 12px; cursor: pointer;
  background: linear-gradient(155deg, rgba(16, 28, 54, 0.92), rgba(9, 17, 34, 0.94));
  border: 1px solid rgba(148, 163, 184, 0.28); color: #f8fafc;
  transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.hq-dept-card:hover {
  transform: translateY(-2px);
  border-color: #f5c451;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
}
.hq-dept-card.gold { border-top: 3px solid #f5c451; }
.hq-dept-card.cyan { border-top: 3px solid #38bdf8; }
.hq-dept-card.red { border-top: 3px solid #f87171; }
.hq-dept-card.emerald { border-top: 3px solid #34d399; }
.hq-dept-card.purple { border-top: 3px solid #c084fc; }
.hq-dept-card.slate { border-top: 3px solid #94a3b8; }
.hq-dept-head { display: flex; align-items: flex-start; gap: 10px; }
.hq-dept-icon { font-size: 26px; line-height: 1; }
.hq-dept-titles { flex: 1; min-width: 0; }
.hq-dept-titles strong { display: block; font-size: 15.5px; color: #f8fafc; margin-bottom: 3px; }
.hq-dept-titles small { display: block; font-size: 12.5px; color: #94a3b8; line-height: 1.4; }
.hq-dept-badge {
  font-size: 11.5px; font-weight: 800; padding: 2px 8px; border-radius: 99px; white-space: nowrap;
  background: rgba(245, 196, 81, 0.22); color: #fef08a; border: 1px solid rgba(251, 191, 36, 0.48);
}
.hq-dept-bullets { display: flex; flex-wrap: wrap; gap: 6px; }
.hq-bullet {
  font-size: 12px; padding: 3px 8px; border-radius: 5px;
  background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148, 163, 184, 0.22); color: #cbd5e1;
}
.hq-dept-foot { font-size: 13px; font-weight: 700; color: #7dd3fc; text-align: right; }

.hq-two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.hq-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.hq-card {
  padding: 14px; border-radius: 10px;
  background: rgba(12, 22, 42, 0.88); border: 1px solid rgba(148, 163, 184, 0.24);
}
.hq-card-head {
  display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
  margin-bottom: 10px; font-size: 15px; color: #fef08a;
}
.hq-sub-head { font-size: 13.5px; font-weight: 800; color: #7dd3fc; margin: 8px 0 6px; }
.hq-stat-strip {
  display: flex; gap: 12px; flex-wrap: wrap; padding: 8px 10px; border-radius: 7px;
  background: rgba(15, 23, 42, 0.85); font-size: 13.5px; color: #94a3b8; margin-bottom: 8px;
}
.hq-stat-strip b { color: #f8fafc; }
.hq-action-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.hq-act-btn {
  text-align: left; padding: 9px 11px; border-radius: 8px; cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.30); background: rgba(15, 23, 42, 0.86); color: #f8fafc;
}
.hq-act-btn:hover:not(:disabled), .hq-act-btn.active { border-color: #f5c451; background: rgba(245, 196, 81, 0.16); }
.hq-act-btn.gold { border-color: rgba(251, 191, 36, 0.52); background: rgba(217, 119, 6, 0.20); }
.hq-act-btn.cyan { border-color: rgba(56, 189, 248, 0.50); background: rgba(14, 165, 233, 0.16); }
.hq-act-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.hq-act-btn b { display: block; font-size: 13.5px; }
.hq-act-btn small { display: block; font-size: 12px; color: #94a3b8; margin-top: 2px; }

.hq-fac-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.hq-fac-item {
  display: flex; flex-direction: column; justify-content: space-between; gap: 6px;
  padding: 9px; border-radius: 8px; background: rgba(15, 23, 42, 0.82); border: 1px solid rgba(148, 163, 184, 0.22);
}
.hq-fac-top { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: #f8fafc; }
.hq-fac-item small { font-size: 11.5px; color: #94a3b8; line-height: 1.4; }
.hq-lv-pill {
  font-size: 11.5px; font-weight: 800; padding: 2px 7px; border-radius: 99px;
  background: rgba(56, 189, 248, 0.20); color: #bae6fd; white-space: nowrap;
}
.hq-tax-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.hq-queue, .hq-mini-list { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.hq-q-row {
  display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 8px 10px; border-radius: 7px; font-size: 13px; color: #e2e8f0;
  background: rgba(15, 23, 42, 0.86); border: 1px solid rgba(148, 163, 184, 0.20);
}
.hq-dir-box {
  padding: 10px 12px; border-radius: 8px; background: rgba(15, 28, 52, 0.9); border: 1px solid rgba(56, 189, 248, 0.38);
}
.hq-dir-t { font-size: 14.5px; font-weight: 800; color: #fef08a; margin-bottom: 4px; }
.hq-dir-box p { margin: 0 0 6px; font-size: 13px; color: #cbd5e1; }
.hq-dir-box small { font-size: 12px; color: #94a3b8; }
.hq-alert-box {
  padding: 10px; border-radius: 8px; margin-bottom: 10px;
  background: rgba(127, 29, 29, 0.32); border: 1px solid rgba(248, 113, 113, 0.55);
}
.hq-inline-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.hq-select, .hq-input {
  flex: 1; min-width: 140px; padding: 7px 10px; border-radius: 7px; font-size: 13px;
  border: 1px solid rgba(148, 163, 184, 0.32); background: rgba(10, 19, 38, 0.94); color: #f8fafc;
}
.hq-check-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; max-height: 170px; overflow-y: auto; }
.hq-check-item {
  display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 6px; font-size: 12.5px;
  background: rgba(15, 23, 42, 0.84); border: 1px solid rgba(148, 163, 184, 0.2); cursor: pointer;
}
.hq-btn {
  padding: 6px 12px; border-radius: 7px; font-size: 13px; font-weight: 700; cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.34); background: rgba(15, 23, 42, 0.9); color: #e2e8f0; white-space: nowrap;
}
.hq-btn:hover:not(:disabled) { border-color: #38bdf8; color: #f8fafc; }
.hq-btn.gold { border-color: rgba(251, 191, 36, 0.65); background: rgba(217, 119, 6, 0.30); color: #fef08a; }
.hq-btn.cyan { border-color: rgba(56, 189, 248, 0.55); background: rgba(14, 165, 233, 0.24); color: #bae6fd; }
.hq-btn.danger { border-color: rgba(248, 113, 113, 0.55); background: rgba(153, 27, 27, 0.35); color: #fecaca; }
.hq-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.hq-lock {
  padding: 10px 12px; border-radius: 8px; font-size: 13px; color: #fde68a;
  background: rgba(120, 53, 15, 0.26); border: 1px dashed rgba(251, 191, 36, 0.45);
}
.hq-muted { font-size: 13px; color: #94a3b8; margin: 4px 0; }
.hq-tag-inline { margin-left: 6px; padding: 1px 6px; border-radius: 4px; background: rgba(56, 189, 248, 0.2); color: #bae6fd; }

.hq-mansion-bar {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px;
  padding: 8px 12px; border-radius: 8px; background: rgba(13, 24, 46, 0.88); font-size: 13.5px;
}
.hq-stat-pills { display: flex; gap: 5px; flex-wrap: wrap; }
.hq-mini-pill {
  padding: 4px 10px; border-radius: 6px; font-size: 12.5px; cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.30); background: rgba(15, 23, 42, 0.85); color: #cbd5e1;
}
.hq-mini-pill.active { border-color: #38bdf8; background: rgba(14, 165, 233, 0.28); color: #e0f2fe; font-weight: 700; }
.hq-busy-pill { margin-left: auto; color: #fde047; font-weight: 700; }
.hq-mansion-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.hq-rel-card {
  padding: 11px 13px; border-radius: 9px;
  background: rgba(13, 23, 44, 0.88); border: 1px solid rgba(148, 163, 184, 0.24);
}
.hq-rel-card.superior { border-color: rgba(251, 191, 36, 0.55); }
.hq-rel-top { display: flex; gap: 10px; margin-bottom: 7px; }
.hq-rel-ava { width: 48px; height: 58px; object-fit: cover; border-radius: 6px; flex-shrink: 0; }
.hq-rel-ava.sm { width: 34px; height: 42px; }
.hq-rel-info { flex: 1; min-width: 0; }
.hq-rel-name { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 14.5px; color: #f8fafc; }
.hq-rel-info small { display: block; font-size: 12px; color: #94a3b8; margin-top: 2px; }
.hq-aff-bar { display: flex; align-items: center; gap: 8px; margin-top: 5px; font-size: 12px; color: #fde68a; }
.hq-abar { flex: 1; height: 6px; border-radius: 4px; background: rgba(30, 41, 59, 0.95); overflow: hidden; }
.hq-abar i { display: block; height: 100%; background: linear-gradient(90deg, #38bdf8, #f5c451); }
.hq-quote { margin: 0 0 8px; font-size: 13.5px; color: #e2e8f0; line-height: 1.5; }
.hq-rel-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.hq-locked-sec { margin-top: 12px; }
.hq-locked-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.hq-lock-card {
  display: flex; align-items: center; gap: 8px; padding: 7px 9px; border-radius: 7px; opacity: 0.72;
  background: rgba(10, 17, 32, 0.85); border: 1px solid rgba(148, 163, 184, 0.16);
}
.hq-lock-card b { display: block; font-size: 13px; color: #cbd5e1; }
.hq-lock-card small { font-size: 11.5px; color: #94a3b8; }

.hq-dlg-row, .hq-wc-card {
  padding: 9px 11px; border-radius: 8px;
  background: rgba(15, 23, 42, 0.86); border-left: 3px solid #f5c451;
}
.hq-dlg-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: #fef08a; margin-bottom: 4px; }
.hq-dlg-meta small { color: #94a3b8; }
.hq-dlg-row p, .hq-wc-card p { margin: 0; font-size: 13.5px; color: #e2e8f0; line-height: 1.55; }

.hq-hero-row { display: flex; gap: 14px; align-items: center; margin-bottom: 12px; }
.hq-hero-ava { width: 64px; height: 78px; object-fit: cover; border-radius: 7px; border: 1px solid rgba(251, 191, 36, 0.5); }
.hq-hero-name { font-size: 17px; font-weight: 800; color: #fef08a; }
.hq-hero-name span { font-size: 13.5px; color: #7dd3fc; }
.hq-stats-7 { display: flex; flex-direction: column; gap: 7px; }
.hq-s7-row { display: grid; grid-template-columns: 48px 1fr 34px; align-items: center; gap: 10px; font-size: 13.5px; }
.hq-skills-wrap { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.w-full { width: 100%; }
</style>
