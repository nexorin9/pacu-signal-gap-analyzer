/**
 * PACU Signal Gap Analyzer - 前端常量配置
 */

const CONSTANTS = {
  // API 配置
  API_BASE: window.location.origin,
  WS_URL: `ws://${window.location.host}/ws`,

  // 生命体征配置
  VITALS: {
    heart_rate: { label: '心率', unit: 'bpm', color: '#ff6b6b', normalRange: [60, 100] },
    systolic_bp: { label: '收缩压', unit: 'mmHg', color: '#ffa94d', normalRange: [90, 140] },
    diastolic_bp: { label: '舒张压', unit: 'mmHg', color: '#ffd43b', normalRange: [60, 90] },
    spo2: { label: 'SpO₂', unit: '%', color: '#69db7c', normalRange: [95, 100] },
    etco2: { label: 'EtCO₂', unit: 'mmHg', color: '#74c0fc', normalRange: [35, 45] },
    resp_rate: { label: '呼吸率', unit: '/min', color: '#b197fc', normalRange: [12, 20] },
    temp: { label: '体温', unit: '°C', color: '#f06595', normalRange: [36.0, 37.5] }
  },

  // 严重程度颜色
  SEVERITY_COLORS: {
    0: '#51cf66',  // 正常 - 绿色
    1: '#94d82d',  // 轻微 - 浅绿
    2: '#fcc419',  // 轻度 - 黄色
    3: '#ff922b',  // 中度 - 橙色
    4: '#ff6b6b',  // 重度 - 红色
    5: '#c92a2a'   // 极端 - 深红
  },

  // 严重程度标签
  SEVERITY_LABELS: ['正常', '轻微', '轻度', '中度', '重度', '极端'],

  // 场景标签
  SCENARIO_LABELS: {
    normal: '正常',
    mild: '轻度',
    moderate: '中度',
    severe: '重度',
    extreme: '极端',
    transfer_delay: '转运延迟',
    unknown: '未知'
  },

  // 分页配置
  PAGE_SIZE: 50,

  // 图表配置
  CHART: {
    padding: 40,
    gridColor: 'rgba(255,255,255,0.1)',
    axisColor: 'rgba(255,255,255,0.5)',
    textColor: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    lineWidth: 2,
    pointRadius: 3,
    gapMarkerRadius: 6
  },

  // WebSocket 重连间隔（毫秒）
  WS_RECONNECT_INTERVAL: 3000,
  WS_MAX_RECONNECT_ATTEMPTS: 10
};

// 导出给全局使用
window.PACU_CONSTANTS = CONSTANTS;
