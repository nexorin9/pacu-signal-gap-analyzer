/**
 * PACU Signal Gap Analyzer - TypeScript CLI 管理工具
 * 使用 Commander.js 实现 status、list、report 三个子命令
 */

import { Command } from 'commander';
import fs from 'fs';
import path from 'path';
import { GapReport } from '../shared/types';
import { CLI_COLORS, SEVERITY_COLORS, supportsColor, getColorCode } from '../shared/constants';

const program = new Command();

/** 获取项目根目录 */
function getProjectRoot(): string {
  return process.cwd();
}

function getOutputDir(): string {
  const envDir = process.env.OUTPUT_DIR;
  if (envDir) return path.resolve(envDir);
  return path.join(getProjectRoot(), 'data', 'output');
}

function getDataDir(): string {
  return path.join(getProjectRoot(), 'data');
}

/** 安全读取 JSON 文件 */
function readJsonSafe<T>(filePath: string): T | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** 加载患者分析结果 */
function loadAnalysisResult(patientId: string): GapReport | null {
  const outputDir = getOutputDir();
  const filePath = path.join(outputDir, `${patientId}_analysis.json`);
  return readJsonSafe<GapReport>(filePath);
}

/** 扫描所有患者 ID */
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

/** 严重程度颜色 */
function colorize(text: string, level: string): string {
  if (!supportsColor()) return text;
  const colorKey = SEVERITY_COLORS[level] || 'white';
  const colorCode = getColorCode(colorKey as keyof typeof CLI_COLORS);
  return `${colorCode}${text}${CLI_COLORS.reset}`;
}

/** 格式化时间 */
function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  } catch {
    return isoString;
  }
}

/**
 * status 子命令：查询某患者的最新分析状态
 */
program
  .command('status')
  .description('查询某患者的最新分析状态')
  .requiredOption('--patient <id>', '患者 ID')
  .action((options) => {
    const patientId = options.patient as string;
    const report = loadAnalysisResult(patientId);

    if (!report) {
      console.error(colorize(`错误: 未找到患者 ${patientId} 的分析结果`, 'red'));
      console.error('提示: 请先运行 Python CLI: python src/python/cli.py analyze --patient ' + patientId);
      process.exit(1);
    }

    console.log('\n' + colorize('═══════════════════════════════════════════', 'cyan'));
    console.log(colorize(`  PACU 信息瓶颈分析 - 患者状态查询`, 'bold'));
    console.log(colorize('═══════════════════════════════════════════', 'cyan'));
    console.log(`  患者 ID:       ${report.patient_id}`);
    console.log(`  场景类型:       ${report.scenario}`);
    console.log(`  分析时间:       ${formatTime(report.analysis_time)}`);
    console.log('');
    console.log(`  断点数量:       ${report.gap_points.length}`);
    console.log(`  SPC 告警数:     ${report.spc_alerts.length}`);
    console.log(`  严重告警数:     ${report.spc_alerts.filter(a => a.severity >= 4).length}`);
    console.log('');
    console.log(`  信息瓶颈评分:   ${colorize(report.gap_score.toFixed(2), report.gap_severity_level)}`);
    console.log(`  严重程度:       ${colorize(report.gap_severity_level, report.gap_severity_level)}`);
    console.log('');
    console.log(`  整改建议数:     ${report.recommendations.length}`);
    console.log(colorize('═══════════════════════════════════════════', 'cyan'));

    if (report.gap_points.length > 0) {
      console.log('\n  断点详情:');
      for (const gap of report.gap_points.slice(0, 5)) {
        console.log(`    - [${gap.vital_name_cn}] ${gap.description} (严重程度: ${colorize(gap.severity.toString(), gap.severity >= 7 ? 'red' : gap.severity >= 4 ? 'yellow' : 'green')})`);
      }
      if (report.gap_points.length > 5) {
        console.log(`    ... 还有 ${report.gap_points.length - 5} 个断点`);
      }
    }

    if (report.spc_alerts.length > 0) {
      console.log('\n  SPC 告警 (前5条):');
      for (const alert of report.spc_alerts.slice(0, 5)) {
        const sevColor = alert.severity >= 4 ? 'red' : alert.severity >= 2 ? 'yellow' : 'green';
        console.log(`    - [${alert.vital_name_cn}] ${alert.description} (严重程度: ${colorize(alert.severity.toString(), sevColor as keyof typeof CLI_COLORS)})`);
      }
      if (report.spc_alerts.length > 5) {
        console.log(`    ... 还有 ${report.spc_alerts.length - 5} 条告警`);
      }
    }

    console.log('');
  });

/**
 * list 子命令：列出所有患者及其告警数量
 */
program
  .command('list')
  .description('列出所有患者及其分析状态')
  .option('--format <type>', '输出格式: text (默认), json, csv', 'text')
  .action((options) => {
    const patientIds = listPatientIds();
    const format = (options.format as string) || 'text';

    if (patientIds.length === 0) {
      console.error(colorize('错误: 未找到任何患者数据', 'red'));
      console.error('提示: 请先在 data/ 目录下放置模拟数据或运行分析');
      process.exit(1);
    }

    if (format === 'json') {
      const patients = patientIds.map(id => {
        const report = loadAnalysisResult(id);
        return {
          patient_id: id,
          analyzed: !!report,
          gap_score: report?.gap_score ?? -1,
          gap_severity_level: report?.gap_severity_level ?? '未分析',
          gap_count: report?.gap_points.length ?? 0,
          spc_alert_count: report?.spc_alerts.length ?? 0,
          analysis_time: report?.analysis_time ?? null
        };
      });
      console.log(JSON.stringify(patients, null, 2));
      return;
    }

    if (format === 'csv') {
      console.log('patient_id,analyzed,gap_score,gap_severity_level,gap_count,spc_alert_count,analysis_time');
      for (const id of patientIds) {
        const report = loadAnalysisResult(id);
        console.log([
          id,
          report ? '是' : '否',
          report?.gap_score?.toFixed(2) ?? '-1',
          report?.gap_severity_level ?? '未分析',
          report?.gap_points.length ?? 0,
          report?.spc_alerts.length ?? 0,
          report?.analysis_time ?? ''
        ].join(','));
      }
      return;
    }

    // text 格式
    console.log('\n' + colorize('══════════════════════════════════════════════════════════════', 'cyan'));
    console.log(colorize('  所有患者列表', 'bold'));
    console.log(colorize('══════════════════════════════════════════════════════════════', 'cyan'));
    console.log(`  共 ${patientIds.length} 位患者\n`);
    console.log('  ID        状态      评分    严重程度    断点  告警  分析时间');
    console.log(colorize('  ─────────────────────────────────────────────────────────────────────', 'gray'));

    for (const id of patientIds) {
      const report = loadAnalysisResult(id);
      if (report) {
        const status = colorize('已分析', 'green');
        const score = report.gap_score.toFixed(1).padStart(5);
        const level = colorize(report.gap_severity_level.padEnd(5), report.gap_severity_level as keyof typeof CLI_COLORS);
        const gapCount = report.gap_points.length.toString().padStart(4);
        const alertCount = report.spc_alerts.length.toString().padStart(5);
        const time = formatTime(report.analysis_time).substring(0, 10);
        console.log(`  ${id.padEnd(9)} ${status}  ${colorize(score, report.gap_severity_level as keyof typeof CLI_COLORS)}  ${level}  ${gapCount}  ${alertCount}  ${time}`);
      } else {
        const status = colorize('未分析', 'yellow');
        console.log(`  ${id.padEnd(9)} ${status}     -       -         0     0  -`);
      }
    }
    console.log(colorize('  ─────────────────────────────────────────────────────────────────────', 'gray'));
    console.log('');
  });

/**
 * report 子命令：生成指定患者的报告文件
 */
program
  .command('report')
  .description('生成指定患者的分析报告')
  .requiredOption('--patient <id>', '患者 ID')
  .option('--format <type>', '输出格式: html (默认), json, csv', 'html')
  .option('--output <path>', '输出文件路径（默认输出到控制台）')
  .action((options) => {
    const patientId = options.patient as string;
    const format = (options.format as string) || 'html';
    const outputPath = options.output as string | undefined;

    const report = loadAnalysisResult(patientId);
    if (!report) {
      console.error(colorize(`错误: 未找到患者 ${patientId} 的分析结果`, 'red'));
      process.exit(1);
    }

    if (format === 'json') {
      const jsonContent = JSON.stringify(report, null, 2);
      if (outputPath) {
        fs.writeFileSync(outputPath, jsonContent, 'utf-8');
        console.log(colorize(`报告已保存: ${outputPath}`, 'green'));
      } else {
        console.log(jsonContent);
      }
      return;
    }

    if (format === 'csv') {
      const lines = ['patient_id,scenario,analysis_time,gap_score,gap_severity_level,gap_count,spc_alert_count'];
      lines.push([
        report.patient_id,
        report.scenario,
        report.analysis_time,
        report.gap_score.toFixed(2),
        report.gap_severity_level,
        report.gap_points.length,
        report.spc_alerts.length
      ].join(','));
      const csvContent = lines.join('\n');
      if (outputPath) {
        fs.writeFileSync(outputPath, csvContent, 'utf-8');
        console.log(colorize(`报告已保存: ${outputPath}`, 'green'));
      } else {
        console.log(csvContent);
      }
      return;
    }

    // HTML 格式
    const htmlContent = generateHtmlReport(report);
    if (outputPath) {
      fs.writeFileSync(outputPath, htmlContent, 'utf-8');
      console.log(colorize(`报告已保存: ${outputPath}`, 'green'));
    } else {
      console.log(htmlContent);
    }
  });

/** 生成 HTML 报告 */
function generateHtmlReport(report: GapReport): string {
  const severityColor: Record<string, string> = {
    '正常': '#22c55e',
    '轻微': '#06b6d4',
    '轻度': '#eab308',
    '中度': '#a855f7',
    '重度': '#ef4444',
    '极端': '#dc2626'
  };
  const color = severityColor[report.gap_severity_level] || '#6b7280';

  const gapRows = report.gap_points.length > 0
    ? report.gap_points.map(gap => `
        <tr>
          <td>${gap.vital_name_cn}</td>
          <td>${gap.timestamp}</td>
          <td>${gap.description}</td>
          <td style="color: ${gap.severity >= 7 ? '#ef4444' : gap.severity >= 4 ? '#eab308' : '#22c55e'}">${gap.severity}</td>
        </tr>`).join('')
    : '<tr><td colspan="4">无断点</td></tr>';

  const alertRows = report.spc_alerts.length > 0
    ? report.spc_alerts.slice(0, 20).map(alert => `
        <tr>
          <td>${alert.vital_name_cn}</td>
          <td>${alert.timestamp}</td>
          <td>${alert.description}</td>
          <td style="color: ${alert.severity >= 4 ? '#ef4444' : '#22c55e'}">${alert.severity}</td>
        </tr>`).join('')
    : '<tr><td colspan="4">无告警</td></tr>';

  const recommendations = report.recommendations.length > 0
    ? report.recommendations.map(r => `<li>${r}</li>`).join('')
    : '<li>无整改建议</li>';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PACU 信息瓶颈分析报告 - ${report.patient_id}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #e2e8f0; padding: 2rem; }
    .container { max-width: 1200px; margin: 0 auto; }
    h1 { color: #38bdf8; margin-bottom: 1.5rem; font-size: 1.5rem; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
    .card { background: #1e293b; border-radius: 8px; padding: 1.25rem; border-left: 4px solid ${color}; }
    .card-label { font-size: 0.75rem; color: #94a3b8; text-transform: uppercase; margin-bottom: 0.5rem; }
    .card-value { font-size: 1.5rem; font-weight: 600; color: ${color}; }
    table { width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 8px; overflow: hidden; margin-bottom: 2rem; }
    th { background: #334155; padding: 0.75rem 1rem; text-align: left; font-size: 0.875rem; color: #94a3b8; }
    td { padding: 0.75rem 1rem; border-top: 1px solid #334155; font-size: 0.875rem; }
    tr:hover { background: #334155; }
    .recommendations { background: #1e293b; border-radius: 8px; padding: 1.5rem; }
    .recommendations h2 { color: #38bdf8; margin-bottom: 1rem; font-size: 1.125rem; }
    .recommendations ul { padding-left: 1.5rem; }
    .recommendations li { margin-bottom: 0.5rem; color: #cbd5e1; line-height: 1.6; }
    .patient-header { margin-bottom: 1.5rem; }
    .patient-header span { color: #64748b; font-size: 0.875rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>PACU 信息瓶颈分析报告</h1>
    <div class="patient-header">
      <div>患者: <strong>${report.patient_id}</strong></div>
      <span>场景: ${report.scenario} | 分析时间: ${formatTime(report.analysis_time)}</span>
    </div>

    <div class="summary">
      <div class="card">
        <div class="card-label">信息瓶颈评分</div>
        <div class="card-value">${report.gap_score.toFixed(2)}</div>
      </div>
      <div class="card">
        <div class="card-label">严重程度</div>
        <div class="card-value">${report.gap_severity_level}</div>
      </div>
      <div class="card">
        <div class="card-label">断点数量</div>
        <div class="card-value">${report.gap_points.length}</div>
      </div>
      <div class="card">
        <div class="card-label">SPC 告警</div>
        <div class="card-value">${report.spc_alerts.length}</div>
      </div>
    </div>

    <h2 style="color: #38bdf8; margin-bottom: 1rem; font-size: 1.125rem;">断点详情</h2>
    <table>
      <thead>
        <tr>
          <th>指标</th>
          <th>时间戳</th>
          <th>描述</th>
          <th>严重程度</th>
        </tr>
      </thead>
      <tbody>${gapRows}</tbody>
    </table>

    <h2 style="color: #38bdf8; margin-bottom: 1rem; font-size: 1.125rem;">SPC 告警 (前20条)</h2>
    <table>
      <thead>
        <tr>
          <th>指标</th>
          <th>时间戳</th>
          <th>描述</th>
          <th>严重程度</th>
        </tr>
      </thead>
      <tbody>${alertRows}</tbody>
    </table>

    <div class="recommendations">
      <h2>整改建议</h2>
      <ul>${recommendations}</ul>
    </div>
  </div>
</body>
</html>`;
}

// 显示版本
program.version('1.0.0');

// 解析参数
program.parse(process.argv);
