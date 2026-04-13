/**
 * PACU Signal Gap Analyzer - Shared TypeScript Type Definitions
 * 与 Python 层数据结构对齐
 */

// ============ 基础类型 ============

/** 生命体征数据 */
export interface VitalSign {
  heart_rate: number;
  systolic_bp: number;
  diastolic_bp: number;
  spo2: number;
  etco2: number;
  resp_rate: number;
  temp: number;
  timestamp: string;
}

/** 气道评估 */
export interface AirwayAssessment {
  type: string;
  position: string;
  secretion: string;
  异常描述: string;
}

/** 皮肤评估 */
export interface SkinAssessment {
  color: string;
  temperature: string;
  integrity: string;
  异常描述: string;
}

/** 静脉通路 */
export interface IVAccess {
  位置: string;
  类型: string;
  通畅度: string;
  液体: string;
}

/** 引流管 */
export interface Drain {
  类型: string;
  位置: string;
  通畅度: string;
  引流量: number;
}

/** 关键体征值 */
export interface CriticalValues {
  heart_rate: number;
  systolic_bp: number;
  diastolic_bp: number;
  spo2: number;
  resp_rate: number;
  temp: number;
  etco2: number;
}

/** 入室评估 */
export interface AdmissionAssessment {
  pain_score: number;
  critical_values: CriticalValues;
  consciousness: string;
  airway: AirwayAssessment;
  skin: SkinAssessment;
  iv_access: IVAccess[];
  drains: Drain[];
}

// ============ 手术室监护记录 ============

/** 手术室监护记录 */
export interface PatientMonitorRecord {
  patient_id: string;
  surgery_type: string;
  anesthesia_type: string;
  scenario: string;
  start_time: string;
  duration_seconds: number;
  sampling_rate_hz: number;
  data_points: number;
  records: Record<string, unknown>[];
}

// ============ PACU 护理记录 ============

/** PACU护理记录 */
export interface PACURecord {
  patient_id: string;
  pacu_admission_time: string;
  scenario: string;
  admission_assessment: AdmissionAssessment;
}

/** 患者完整数据 */
export interface PatientData {
  patient_id: string;
  monitor_record?: PatientMonitorRecord;
  pacu_record?: PACURecord;
}

// ============ 断点检测 ============

/** 断点信息 */
export interface GapPoint {
  index: number;
  timestamp: string;
  vital_name: string;
  vital_name_cn: string;
  severity: number;
  description: string;
  value_before: number | null;
  value_after: number | null;
}

// ============ SPC 告警 ============

/** SPC告警类型 */
export type AlertType = 'upper' | 'lower' | 'both';

/** SPC告警 */
export interface SPCAlert {
  timestamp_idx: number;
  timestamp: string;
  vital_name: string;
  vital_name_cn: string;
  value: number;
  ewma_value: number;
  upper_limit: number;
  lower_limit: number;
  alert_type: AlertType;
  severity: number;
  description: string;
}

// ============ 分析报告 ============

/** 分析汇总信息 */
export interface GapSummary {
  patient_id: string;
  scenario: string;
  analysis_time: string;
  gap_count: number;
  spc_alert_count: number;
  critical_spc_alerts: number;
  gap_score: number;
  gap_severity_level: string;
  recommendation_count: number;
}

/** PACU信息瓶颈分析报告 */
export interface GapReport {
  patient_id: string;
  scenario: string;
  analysis_time: string;
  gap_points: GapPoint[];
  spc_alerts: SPCAlert[];
  gap_score: number;
  gap_severity_level: string;
  recommendations: string[];
  summary: GapSummary;
}

// ============ 患者列表项 ============

/** 患者列表项（简要信息） */
export interface PatientListItem {
  patient_id: string;
  scenario: string;
  gap_score: number;
  gap_severity_level: string;
  analysis_time?: string;
}

// ============ 场景类型 ============

/** 场景类型 */
export type Scenario = 'normal' | 'mild' | 'moderate' | 'severe' | 'extreme' | 'transfer_delay';

/** 严重程度级别 */
export type SeverityLevel = '正常' | '轻微' | '轻度' | '中度' | '重度' | '极端';
