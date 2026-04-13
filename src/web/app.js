/**
 * PACU Signal Gap Analyzer - Web 可视化看板主入口
 * 协调各组件，连接后端 API 和 WebSocket
 */

(function () {
  'use strict';

  // 状态
  let currentPatientId = null;
  let patientList = null;
  let signalChart = null;
  let spcChart = null;
  let gapTimeline = null;
  let alertPanel = null;
  let ws = null;
  let wsReconnectAttempts = 0;

  // DOM 元素
  const connectionStatus = document.getElementById('connection-status');
  const currentTimeEl = document.getElementById('current-time');
  const patientInfoEl = document.getElementById('patient-info');
  const vitalSelector = document.getElementById('vital-selector');

  /** 更新当前时间显示 */
  function updateTime() {
    const now = new Date();
    currentTimeEl.textContent = now.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  /** 初始化患者列表 */
  function initPatientList() {
    patientList = new window.PatientList({
      onPatientSelect: onPatientSelect
    });
    patientList.refresh();
  }

  /** 患者选中回调 */
  async function onPatientSelect(patientId) {
    currentPatientId = patientId;
    await loadPatientData(patientId);
  }

  /** 加载患者数据并更新所有视图 */
  async function loadPatientData(patientId) {
    const apiBase = window.PACU_CONSTANTS?.API_BASE || '';

    try {
      // 并行获取患者摘要和分析结果
      const [summaryRes, gapsRes] = await Promise.all([
        fetch(`${apiBase}/api/patients/summary`),
        fetch(`${apiBase}/api/gaps/${patientId}`)
      ]);

      if (!gapsRes.ok) throw new Error(`HTTP ${gapsRes.status}`);
      const summary = await summaryRes.json();
      const gapsJson = await gapsRes.json();
      const report = gapsJson.data;
      const summaryData = summary.data || [];

      // 找到当前患者信息
      const patientInfo = summaryData.find(p => p.patient_id === patientId);

      // 更新患者信息卡片
      updatePatientInfo(patientInfo, report);

      // 更新图表
      if (signalChart) await signalChart.loadPatient(patientId);
      if (spcChart) await spcChart.loadPatient(patientId);

      // 更新断点时间线
      if (gapTimeline) gapTimeline.setData(report);

      // 更新整改建议
      updateRecommendations(report.recommendations || []);

    } catch (err) {
      console.error('[App] 加载患者数据失败:', err);
    }
  }

  /** 更新患者信息卡片 */
  function updatePatientInfo(info, report) {
    if (!patientInfoEl) return;

    patientInfoEl.style.display = 'flex';
    patientInfoEl.style.flexDirection = 'column';

    const idEl = document.getElementById('info-patient-id');
    const scenarioEl = document.getElementById('info-scenario');
    const gapScoreEl = document.getElementById('info-gap-score');
    const gapCountEl = document.getElementById('info-gap-count');
    const alertCountEl = document.getElementById('info-alert-count');
    const severityEl = document.getElementById('info-severity');

    if (idEl) idEl.textContent = report?.patient_id || '--';
    if (scenarioEl) {
      scenarioEl.textContent = window.PACU_CONSTANTS?.SCENARIO_LABELS?.[report?.scenario] || report?.scenario || '--';
    }
    if (gapScoreEl) gapScoreEl.textContent = report?.gap_score != null ? report.gap_score.toFixed(1) : '--';
    if (gapCountEl) gapCountEl.textContent = String(report?.gap_points?.length ?? 0);
    if (alertCountEl) alertCountEl.textContent = String(report?.spc_alerts?.length ?? 0);
    if (severityEl) severityEl.textContent = report?.gap_severity_level || '--';

    // 设置严重程度颜色
    if (gapScoreEl && report?.gap_score != null) {
      const score = report.gap_score;
      if (score >= 8) gapScoreEl.style.color = '#c92a2a';
      else if (score >= 6) gapScoreEl.style.color = '#ff6b6b';
      else if (score >= 4) gapScoreEl.style.color = '#fcc419';
      else if (score >= 2) gapScoreEl.style.color = '#94d82d';
      else gapScoreEl.style.color = '#51cf66';
    }
  }

  /** 更新整改建议面板 */
  function updateRecommendations(recommendations) {
    const container = document.getElementById('recommendations');
    if (!container) return;

    if (!recommendations || recommendations.length === 0) {
      container.innerHTML = '<div class="recommendations-empty">暂无建议</div>';
      return;
    }

    container.innerHTML = recommendations.map(r => `
      <div class="recommendation-item">${escapeHtml(r)}</div>
    `).join('');
  }

  /** 初始化图表 */
  function initCharts() {
    signalChart = new window.SignalChart('signal-chart');
    spcChart = new window.SPCChart('spc-chart');
    gapTimeline = new window.GapTimeline('gap-timeline');
  }

  /** 初始化告警面板 */
  function initAlertPanel() {
    alertPanel = new window.AlertPanel('alert-list');
    loadAllAlerts();
  }

  /** 加载所有告警 */
  async function loadAllAlerts() {
    try {
      const apiBase = window.PACU_CONSTANTS?.API_BASE || '';
      const res = await fetch(`${apiBase}/api/alerts`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (alertPanel) alertPanel.setData(json.data?.alerts || []);
    } catch (err) {
      console.error('[App] 加载告警失败:', err);
    }
  }

  /** 初始化生命体征选择器 */
  function initVitalSelector() {
    if (!vitalSelector) return;
    vitalSelector.querySelectorAll('.vital-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        vitalSelector.querySelectorAll('.vital-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const vital = btn.dataset.vital;
        if (signalChart) signalChart.setVital(vital);
        if (spcChart) spcChart.setVital(vital);
      });
    });
  }

  /** 初始化刷新按钮 */
  function initRefreshButton() {
    const btn = document.getElementById('btn-refresh-patients');
    if (btn) {
      btn.addEventListener('click', () => {
        patientList.refresh();
        loadAllAlerts();
      });
    }
  }

  /** 初始化 WebSocket 连接 */
  function initWebSocket() {
    const wsUrl = window.PACU_CONSTANTS?.WS_URL;
    if (!wsUrl) return;

    try {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('[WS] 已连接');
        updateConnectionStatus(true);
        wsReconnectAttempts = 0;
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          handleWebSocketMessage(msg);
        } catch (e) {
          console.error('[WS] 解析消息失败:', e);
        }
      };

      ws.onerror = (err) => {
        console.error('[WS] 错误:', err);
        updateConnectionStatus(false);
      };

      ws.onclose = () => {
        console.log('[WS] 连接关闭');
        updateConnectionStatus(false);
        scheduleReconnect();
      };

    } catch (err) {
      console.error('[WS] 连接失败:', err);
      updateConnectionStatus(false);
      scheduleReconnect();
    }
  }

  /** 处理 WebSocket 消息 */
  function handleWebSocketMessage(msg) {
    switch (msg.type) {
      case 'analysis_complete':
        // 某患者分析完成，刷新列表
        if (patientList) patientList.refresh();
        // 如果是当前患者，重新加载
        if (msg.patient_id === currentPatientId) {
          loadPatientData(currentPatientId);
        }
        break;

      case 'new_alert':
        // 新告警
        if (alertPanel && msg.alert) {
          alertPanel.addAlert(msg.alert);
        }
        break;

      default:
        console.log('[WS] 未知消息类型:', msg.type);
    }
  }

  /** 更新连接状态显示 */
  function updateConnectionStatus(connected) {
    if (!connectionStatus) return;
    if (connected) {
      connectionStatus.classList.add('connected');
      connectionStatus.querySelector('.text').textContent = '已连接';
    } else {
      connectionStatus.classList.remove('connected');
      connectionStatus.querySelector('.text').textContent = '未连接';
    }
  }

  /** 计划重连 */
  function scheduleReconnect() {
    const maxAttempts = window.PACU_CONSTANTS?.WS_MAX_RECONNECT_ATTEMPTS || 10;
    if (wsReconnectAttempts >= maxAttempts) {
      console.log('[WS] 达到最大重连次数，停止重连');
      return;
    }

    const interval = window.PACU_CONSTANTS?.WS_RECONNECT_INTERVAL || 3000;
    wsReconnectAttempts++;
    console.log(`[WS] ${interval}ms 后尝试重连 (${wsReconnectAttempts}/${maxAttempts})`);
    setTimeout(initWebSocket, interval);
  }

  /** HTML 转义 */
  function escapeHtml(str) {
    if (str == null) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
  }

  /** 初始化 */
  function init() {
    // 更新时间
    updateTime();
    setInterval(updateTime, 1000);

    // 初始化组件
    initPatientList();
    initCharts();
    initAlertPanel();
    initVitalSelector();
    initRefreshButton();

    // 初始化 WebSocket
    initWebSocket();

    console.log('[App] PACU Signal Gap 可视化看板已初始化');
  }

  // DOM 加载完成后初始化
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
