/**
 * PACU Signal Gap Analyzer - Express.js Web API 服务
 * 提供 REST API 供前端看板调用，读取 Python 层分析结果 JSON
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';

import { GapReport, PatientListItem } from '../shared/types';
import { APIResponse, PatientListResponse, AnalyzeRequest, AlertListResponse } from '../shared/api';
import { API_DEFAULTS } from '../shared/constants';
import { wsServer } from './websocket';

const execFileAsync = promisify(execFile);

const app = express();

// ============ 中间件 ============
app.use(cors());
app.use(express.json());

// 静态文件服务（前端看板）
// server.ts 在 src/ts/api/，编译后位于 dist/api/，项目根目录在 ../../
const webDir = path.resolve(__dirname, '../../src/web');
if (fs.existsSync(webDir)) {
  app.use(express.static(webDir));
}

// 静态文件服务（原始监护数据，供前端图表加载）
const dataDir = path.join(getProjectRoot(), 'data');
if (fs.existsSync(dataDir)) {
  app.use('/data', express.static(dataDir));
}

// ============ 工具函数 ============

/** 获取项目根目录（server.ts 在 src/ts/api/，根目录在 ../../../） */
function getProjectRoot(): string {
  // 运行时可能是编译后的 dist/api/server.js 或 ts-node src/ts/api/server.ts
  // 两者相对路径不同，用 process.cwd() 最可靠（由 package.json scripts 保证在项目根目录运行）
  return process.cwd();
}

function getDataDir(): string {
  const envDir = process.env.DATA_DIR;
  if (envDir) return path.resolve(envDir);
  return path.join(getProjectRoot(), 'data');
}

function getOutputDir(): string {
  const envDir = process.env.OUTPUT_DIR;
  if (envDir) return path.resolve(envDir);
  return path.join(getDataDir(), 'output');
}

function getPythonCliPath(): string {
  return path.join(getProjectRoot(), 'src', 'python', 'cli.py');
}

/** 安全读取 JSON 文件，失败返回 null */
function readJsonSafe<T>(filePath: string): T | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** 从 data/output/ 获取某患者的分析结果 */
function loadAnalysisResult(patientId: string): GapReport | null {
  const outputDir = getOutputDir();
  const filePath = path.join(outputDir, `${patientId}_analysis.json`);
  return readJsonSafe<GapReport>(filePath);
}

/** 扫描 data/ 目录，提取所有患者 ID */
function listPatientIds(): string[] {
  const dataDir = getDataDir();
  if (!fs.existsSync(dataDir)) return [];
  const files = fs.readdirSync(dataDir);
  const ids = new Set<string>();
  for (const f of files) {
    const m = f.match(/^(?:or_signal|pacu_record)_(.+)\.json$/);
    if (m) ids.add(m[1]);
  }
  return Array.from(ids).sort();
}

/** 成功响应 */
function ok<T>(res: Response, data: T, message?: string): void {
  const body: APIResponse<T> = { success: true, data };
  if (message) body.message = message;
  res.json(body);
}

/** 错误响应 */
function fail(res: Response, error: string, status = 400): void {
  const body: APIResponse = { success: false, error };
  res.status(status).json(body);
}

// ============ 路由 ============

/**
 * GET /api/health
 * 健康检查
 */
app.get('/api/health', (_req: Request, res: Response) => {
  ok(res, {
    status: 'ok',
    timestamp: new Date().toISOString(),
    dataDir: getDataDir(),
    outputDir: getOutputDir()
  });
});

/**
 * GET /api/patients
 * 返回 data/ 目录下所有患者 ID 列表
 */
app.get('/api/patients', (_req: Request, res: Response) => {
  const patients = listPatientIds();
  const body: PatientListResponse = { patients, count: patients.length };
  ok(res, body);
});

/**
 * GET /api/patients/summary
 * 返回所有患者的简要信息（ID + gap_score + 严重程度）
 */
app.get('/api/patients/summary', (_req: Request, res: Response) => {
  const ids = listPatientIds();
  const summary: PatientListItem[] = [];
  for (const id of ids) {
    const report = loadAnalysisResult(id);
    if (report) {
      summary.push({
        patient_id: report.patient_id,
        scenario: report.scenario,
        gap_score: report.gap_score,
        gap_severity_level: report.gap_severity_level,
        analysis_time: report.analysis_time
      });
    } else {
      summary.push({
        patient_id: id,
        scenario: 'unknown',
        gap_score: -1,
        gap_severity_level: '未分析'
      });
    }
  }
  ok(res, summary);
});

/**
 * GET /api/gaps/:patientId
 * 读取并返回指定患者的分析结果 JSON
 */
app.get('/api/gaps/:patientId', (req: Request, res: Response) => {
  const patientId = req.params['patientId'] as string;
  // 防止路径穿越
  if (!/^[A-Za-z0-9_-]+$/.test(patientId)) {
    fail(res, '无效的患者 ID 格式', 400);
    return;
  }
  const report = loadAnalysisResult(patientId);
  if (!report) {
    fail(res, `未找到患者 ${patientId} 的分析结果，请先运行分析`, 404);
    return;
  }
  ok(res, report);
});

/**
 * POST /api/analyze
 * 调用 Python CLI 分析指定患者，等待完成后返回结果
 * Body: { patient_id: string, lambda?: number, L?: number }
 */
app.post('/api/analyze', async (req: Request, res: Response, next: NextFunction) => {
  const body = req.body as Partial<AnalyzeRequest>;
  const patientId = (body.patient_id ?? '') as string;

  if (!patientId || !/^[A-Za-z0-9_-]+$/.test(patientId)) {
    fail(res, '参数 patient_id 无效或缺失', 400);
    return;
  }

  const cliPath = getPythonCliPath();
  if (!fs.existsSync(cliPath)) {
    fail(res, `Python CLI 未找到: ${cliPath}`, 500);
    return;
  }

  const pythonArgs = [cliPath, 'analyze', patientId, '--format', 'json'];

  try {
    await execFileAsync('python', pythonArgs, {
      cwd: getProjectRoot(),
      timeout: 60000
    });
    // 重新读取分析结果
    const report = loadAnalysisResult(patientId);
    if (!report) {
      fail(res, '分析完成但未找到输出文件', 500);
      return;
    }
    ok(res, report, `患者 ${patientId} 分析完成`);
    // 推送 WebSocket 消息
    wsServer.pushAnalysisComplete(patientId, report.gap_score, report.gap_severity_level);
    // 推送告警
    for (const alert of report.spc_alerts) {
      wsServer.addAlert(patientId, alert);
    }
  } catch (err: unknown) {
    // 尝试 python3 fallback
    try {
      await execFileAsync('python3', pythonArgs, {
        cwd: getProjectRoot(),
        timeout: 60000
      });
      const report = loadAnalysisResult(patientId);
      if (!report) {
        fail(res, '分析完成但未找到输出文件', 500);
        return;
      }
      ok(res, report, `患者 ${patientId} 分析完成`);
      // 推送 WebSocket 消息
      wsServer.pushAnalysisComplete(patientId, report.gap_score, report.gap_severity_level);
      // 推送告警
      for (const alert of report.spc_alerts) {
        wsServer.addAlert(patientId, alert);
      }
    } catch (err2: unknown) {
      next(err2);
    }
  }
});

/**
 * GET /api/alerts
 * 返回所有患者的 SPC 告警（按严重程度降序排序）
 */
app.get('/api/alerts', (_req: Request, res: Response) => {
  const ids = listPatientIds();
  const allAlerts: Array<import('../shared/types').SPCAlert & { patient_id: string }> = [];

  for (const id of ids) {
    const report = loadAnalysisResult(id);
    if (report && report.spc_alerts) {
      for (const alert of report.spc_alerts) {
        allAlerts.push({ ...alert, patient_id: id });
      }
    }
  }

  // 按严重程度降序排序
  allAlerts.sort((a, b) => b.severity - a.severity);

  const body: AlertListResponse = {
    alerts: allAlerts,
    count: allAlerts.length,
    latest_update: new Date().toISOString()
  };
  ok(res, body);
});

/**
 * GET /api/alerts/:patientId
 * 返回指定患者的 SPC 告警列表
 */
app.get('/api/alerts/:patientId', (req: Request, res: Response) => {
  const patientId = req.params['patientId'] as string;
  if (!/^[A-Za-z0-9_-]+$/.test(patientId)) {
    fail(res, '无效的患者 ID 格式', 400);
    return;
  }
  const report = loadAnalysisResult(patientId);
  if (!report) {
    fail(res, `未找到患者 ${patientId} 的分析结果`, 404);
    return;
  }
  const body: AlertListResponse = {
    alerts: report.spc_alerts,
    count: report.spc_alerts.length,
    latest_update: report.analysis_time
  };
  ok(res, body);
});

// ============ 404 处理 ============
app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: '接口不存在' } as APIResponse);
});

// ============ 全局错误处理 ============
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err.message);
  res.status(500).json({ success: false, error: err.message } as APIResponse);
});

// ============ 启动 ============
const PORT = API_DEFAULTS.port;
const HOST = API_DEFAULTS.host;

const server = app.listen(PORT, HOST, () => {
  console.log(`[PACU API] 服务已启动: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`[PACU API] 数据目录: ${getDataDir()}`);
  console.log(`[PACU API] 分析结果目录: ${getOutputDir()}`);
  console.log(`[PACU API] 健康检查: http://localhost:${PORT}/api/health`);
  console.log(`[PACU API] WebSocket: ws://localhost:${PORT}/ws`);
});

// 初始化 WebSocket 服务
wsServer.initialize(server);

export { app, server };
