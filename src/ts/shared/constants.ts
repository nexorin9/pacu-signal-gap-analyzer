/**
 * PACU Signal Gap Analyzer - Constants and Default Values
 */

// ============ 生命体征列表 ============

/** 生命体征名称列表（与 Python 层 VITAL_NAMES 对齐） */
export const VITAL_NAMES = [
  'heart_rate',
  'systolic_bp',
  'diastolic_bp',
  'spo2',
  'etco2',
  'resp_rate',
  'temp'
] as const;

/** 生命体征中文名称映射 */
export const VITAL_NAMES_CN: Record<string, string> = {
  heart_rate: '心率',
  systolic_bp: '收缩压',
  diastolic_bp: '舒张压',
  spo2: '血氧饱和度',
  etco2: '呼气末二氧化碳',
  resp_rate: '呼吸频率',
  temp: '体温'
};

// ============ 严重程度阈值 ============

/** 严重程度级别阈值（与 Python 层 _score_to_level 对齐） */
export const SEVERITY_THRESHOLDS = {
  正常: 1,
  轻微: 3,
  轻度: 5,
  中度: 7,
  重度: 9,
  极端: 10
} as const;

/** 告警严重程度阈值 */
export const ALERT_SEVERITY_THRESHOLD = 4;

// ============ SPC 参数默认值 ============

/** EWMA 控制图默认参数 */
export const SPC_DEFAULTS = {
  lambda: 0.3,      // 平滑参数
  L: 3.0,          // 控制限系数
  windowSize: 30   // 统计窗口大小
} as const;

// ============ API 配置 ============

/** API 服务器默认配置 */
export const API_DEFAULTS = {
  host: process.env.HOST || '0.0.0.0',
  port: parseInt(process.env.PORT || '3000', 10),
  dataDir: process.env.DATA_DIR || './data',
  outputDir: process.env.OUTPUT_DIR || './data/output'
} as const;

// ============ WebSocket 配置 ============

/** WebSocket 默认配置 */
export const WS_DEFAULTS = {
  heartbeatInterval: 30000,  // 30秒心跳间隔
  maxReconnectAttempts: 5,
  reconnectDelay: 1000
} as const;

// ============ 文件路径 ============

/** 数据文件路径模板 */
export const DATA_FILE_PATTERNS = {
  monitorRecord: (dataDir: string, patientId: string) =>
    `${dataDir}/${patientId}_or_signal.json`,
  pacuRecord: (dataDir: string, patientId: string) =>
    `${dataDir}/${patientId}_pacu_record.json`,
  analysisResult: (dataDir: string, patientId: string) =>
    `${dataDir}/${patientId}_analysis.json`
} as const;

// ============ CLI 输出颜色 ============

/** Check if terminal supports color output */
export function supportsColor(): boolean {
  const noColor = process.env.NO_COLOR;
  if (noColor !== undefined) return false;
  const term = process.env.TERM;
  if (term === 'dumb') return false;
  return true;
}

/** CLI 彩色输出颜色代码 */
export const CLI_COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m'
} as const;

/** Get color code safely - returns empty string if color not supported */
export function getColorCode(colorKey: keyof typeof CLI_COLORS): string {
  if (!supportsColor()) return '';
  return CLI_COLORS[colorKey] || CLI_COLORS.reset;
}

/** 严重程度对应的颜色 */
export const SEVERITY_COLORS: Record<string, keyof typeof CLI_COLORS> = {
  '正常': 'green',
  '轻微': 'cyan',
  '轻度': 'yellow',
  '中度': 'magenta',
  '重度': 'red',
  '极端': 'red'
} as const;
