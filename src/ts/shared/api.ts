/**
 * PACU Signal Gap Analyzer - API Request/Response Types
 */

// ============ API 响应结构 ============

/** 通用 API 响应 */
export interface APIResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/** 患者列表响应 */
export interface PatientListResponse {
  patients: string[];
  count: number;
}

/** 分析请求 */
export interface AnalyzeRequest {
  patient_id: string;
  lambda?: number;
  L?: number;
}

/** 告警列表响应 */
export interface AlertListResponse {
  alerts: import('./types').SPCAlert[];
  count: number;
  latest_update: string;
}

/** WebSocket 推送消息 */
export interface WebSocketMessage {
  type: 'alert' | 'analysis_complete' | 'heartbeat' | 'error';
  payload: unknown;
  timestamp: string;
}

/** 新告警推送 */
export interface AlertPushPayload {
  patient_id: string;
  alert: import('./types').SPCAlert;
}

/** 分析完成推送 */
export interface AnalysisCompletePayload {
  patient_id: string;
  gap_score: number;
  gap_severity_level: string;
}
