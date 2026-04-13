/**
 * PACU Signal Gap Analyzer - WebSocket Server
 * 实时推送 SPC 告警到前端看板
 */

import { WebSocket, WebSocketServer as WSWebSocketServer, RawData } from 'ws';
import { Server } from 'http';
import fs from 'fs';
import path from 'path';
import { SPCAlert } from '../shared/types';
import { WS_DEFAULTS } from '../shared/constants';

// ============ 类型定义 ============

/** WebSocket 消息类型 */
export type WSMessageType = 'alert' | 'analysis_complete' | 'heartbeat' | 'error';

/** WebSocket 消息结构 */
export interface WSMessage {
  type: WSMessageType;
  payload: unknown;
  timestamp: string;
}

/** WebSocket 告警消息 */
export interface WSAlertMessage {
  type: 'alert';
  payload: {
    patient_id: string;
    alert: SPCAlert;
  };
  timestamp: string;
}

/** WebSocket 分析完成消息 */
export interface WSAnalysisCompleteMessage {
  type: 'analysis_complete';
  payload: {
    patient_id: string;
    gap_score: number;
    gap_severity_level: string;
  };
  timestamp: string;
}

// ============ WebSocketServer 类 ============

export class WebSocketServer {
  private wss: WSWebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private alertLogPath: string;
  private lastProcessedAlertIndex: number = 0;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private server: Server | null = null;

  constructor(alertLogPath?: string) {
    this.alertLogPath = alertLogPath || path.join(process.cwd(), 'data', 'alerts.json');
  }

  /**
   * 初始化 WebSocket 服务器
   */
  initialize(server: Server): void {
    this.server = server;

    this.wss = new WSWebSocketServer({
      server,
      path: '/ws'
    });

    this.wss.on('connection', (ws: WebSocket, req) => {
      const clientIp = req.socket.remoteAddress;
      console.log(`[WS] 客户端连接: ${clientIp}`);
      this.clients.add(ws);

      // 发送欢迎消息
      this.sendToClient(ws, {
        type: 'heartbeat',
        payload: { message: '已连接到 PACU Signal Gap 实时告警服务' },
        timestamp: new Date().toISOString()
      });

      ws.on('close', () => {
        console.log(`[WS] 客户端断开: ${clientIp}`);
        this.clients.delete(ws);
      });

      ws.on('error', (err) => {
        console.error(`[WS] 客户端错误: ${err.message}`);
        this.clients.delete(ws);
      });

      ws.on('message', (data: RawData) => {
        try {
          const msg = JSON.parse(data.toString());
          this.handleClientMessage(ws, msg);
        } catch {
          // 忽略无效消息
        }
      });
    });

    this.wss.on('error', (err) => {
      console.error('[WS] 服务器错误:', err.message);
    });

    // 启动心跳
    this.startHeartbeat();

    // 启动告警轮询
    this.startAlertPolling();

    console.log('[WS] WebSocket 服务已启动: /ws');
  }

  /**
   * 处理客户端消息
   */
  private handleClientMessage(ws: WebSocket, msg: Record<string, unknown>): void {
    // 客户端可以发送 ping 心跳
    if (msg.type === 'ping') {
      this.sendToClient(ws, {
        type: 'heartbeat',
        payload: { message: 'pong' },
        timestamp: new Date().toISOString()
      });
    }

    // 客户端可以订阅特定患者的告警（预留）
    if (msg.type === 'subscribe' && msg.patient_id) {
      console.log(`[WS] 客户端订阅患者: ${msg.patient_id}`);
      this.sendToClient(ws, {
        type: 'heartbeat',
        payload: { message: `已订阅患者 ${msg.patient_id} 的告警` },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * 启动心跳保活
   */
  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const msg: WSMessage = {
        type: 'heartbeat',
        payload: { timestamp: Date.now() },
        timestamp: new Date().toISOString()
      };

      this.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.ping();
        }
      });
    }, WS_DEFAULTS.heartbeatInterval);
  }

  /**
   * 启动告警轮询机制
   * 定期检查 alerts.json 文件，发现新告警则推送给所有客户端
   */
  private startAlertPolling(): void {
    // 确保 alerts.json 所在目录存在
    const alertsDir = path.dirname(this.alertLogPath);
    if (!fs.existsSync(alertsDir)) {
      fs.mkdirSync(alertsDir, { recursive: true });
    }

    // 初始化 alerts.json
    if (!fs.existsSync(this.alertLogPath)) {
      fs.writeFileSync(this.alertLogPath, JSON.stringify({ alerts: [], last_index: -1 }, null, 2));
    }

    // 每 5 秒轮询一次
    this.pollInterval = setInterval(() => {
      this.checkForNewAlerts();
    }, 5000);
  }

  /**
   * 检查新告警
   */
  private checkForNewAlerts(): void {
    try {
      if (!fs.existsSync(this.alertLogPath)) return;

      const raw = fs.readFileSync(this.alertLogPath, 'utf-8');
      const alertData = JSON.parse(raw) as { alerts: Array<SPCAlert & { patient_id: string }>; last_index: number };

      if (alertData.alerts.length === 0) return;

      // 只处理新增的告警（从 last_index + 1 开始）
      const newAlerts = alertData.alerts.slice(this.lastProcessedAlertIndex + 1);

      for (const alertItem of newAlerts) {
        const wsMsg: WSAlertMessage = {
          type: 'alert',
          payload: {
            patient_id: alertItem.patient_id,
            alert: {
              timestamp_idx: alertItem.timestamp_idx,
              timestamp: alertItem.timestamp,
              vital_name: alertItem.vital_name,
              vital_name_cn: alertItem.vital_name_cn,
              value: alertItem.value,
              ewma_value: alertItem.ewma_value,
              upper_limit: alertItem.upper_limit,
              lower_limit: alertItem.lower_limit,
              alert_type: alertItem.alert_type,
              severity: alertItem.severity,
              description: alertItem.description
            }
          },
          timestamp: new Date().toISOString()
        };

        this.broadcast(wsMsg);
      }

      // 更新已处理的索引
      if (newAlerts.length > 0) {
        this.lastProcessedAlertIndex = alertData.alerts.length - 1;
      }
    } catch (err) {
      // 忽略轮询错误
    }
  }

  /**
   * 广播消息到所有连接的客户端
   */
  broadcast(message: WSMessage | WSAlertMessage | WSAnalysisCompleteMessage): void {
    if (!this.wss) return;

    const msgStr = JSON.stringify(message);

    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msgStr);
      }
    });

    // 日志输出（便于调试）
    if (message.type === 'alert') {
      const alertMsg = message as WSAlertMessage;
      console.log(`[WS] 广播告警: 患者 ${alertMsg.payload.patient_id}, ${alertMsg.payload.alert.vital_name_cn} = ${alertMsg.payload.alert.value}, 严重程度 ${alertMsg.payload.alert.severity}`);
    }
  }

  /**
   * 发送消息到指定客户端
   */
  private sendToClient(ws: WebSocket, message: WSMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  /**
   * 推送分析完成消息
   */
  pushAnalysisComplete(patientId: string, gapScore: number, gapSeverityLevel: string): void {
    const msg: WSAnalysisCompleteMessage = {
      type: 'analysis_complete',
      payload: { patient_id: patientId, gap_score: gapScore, gap_severity_level: gapSeverityLevel },
      timestamp: new Date().toISOString()
    };
    this.broadcast(msg);
    console.log(`[WS] 广播分析完成: 患者 ${patientId}, gap_score = ${gapScore}`);
  }

  /**
   * 添加新告警到追踪队列（供分析完成后调用）
   */
  addAlert(patientId: string, alert: SPCAlert): void {
    try {
      if (!fs.existsSync(this.alertLogPath)) {
        fs.writeFileSync(this.alertLogPath, JSON.stringify({ alerts: [], last_index: -1 }, null, 2));
      }

      const raw = fs.readFileSync(this.alertLogPath, 'utf-8');
      const alertData = JSON.parse(raw) as { alerts: Array<SPCAlert & { patient_id: string }>; last_index: number };

      alertData.alerts.push({ ...alert, patient_id: patientId });
      alertData.last_index = alertData.alerts.length - 1;

      fs.writeFileSync(this.alertLogPath, JSON.stringify(alertData, null, 2));

      // 立即广播
      const wsMsg: WSAlertMessage = {
        type: 'alert',
        payload: { patient_id: patientId, alert },
        timestamp: new Date().toISOString()
      };
      this.broadcast(wsMsg);
    } catch (err) {
      console.error('[WS] 添加告警失败:', err);
    }
  }

  /**
   * 获取当前连接数
   */
  getClientCount(): number {
    return this.clients.size;
  }

  /**
   * 关闭 WebSocket 服务器
   */
  close(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }

    if (this.wss) {
      this.clients.forEach((client) => {
        client.close();
      });
      this.wss.close();
      this.wss = null;
    }

    console.log('[WS] WebSocket 服务已关闭');
  }
}

// 导出单例（便于在 server.ts 中使用）
export const wsServer = new WebSocketServer();