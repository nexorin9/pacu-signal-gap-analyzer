/**
 * PACU Signal Gap Analyzer - 断点时间线组件
 * 标注断点位置和严重程度
 */

class GapTimeline {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.data = null;
  }

  /** 设置分析数据 */
  setData(report) {
    this.data = report;
    this.render();
  }

  /** 渲染时间线 */
  render() {
    if (!this.container) return;

    const gapPoints = this.data?.gap_points || [];
    const spcAlerts = this.data?.spc_alerts || [];

    if (gapPoints.length === 0 && spcAlerts.length === 0) {
      this.container.innerHTML = '<div class="timeline-empty">无断点记录</div>';
      return;
    }

    // 合并断点和告警，按时间排序
    const events = [
      ...gapPoints.map(g => ({ type: 'gap', data: g, time: g.timestamp })),
      ...spcAlerts.filter(a => a.alert_type !== 'none').map(a => ({ type: 'alert', data: a, time: a.timestamp }))
    ];
    events.sort((a, b) => new Date(a.time) - new Date(b.time));

    const html = events.map(e => this.renderEvent(e)).join('');
    this.container.innerHTML = `<div class="timeline">${html}</div>`;
  }

  /** 渲染单个事件 */
  renderEvent(event) {
    const { type, data } = event;
    const cfg = window.PACU_CONSTANTS || {};

    if (type === 'gap') {
      const severityClass = this.getSeverityClass(data.severity);
      const severityLabel = cfg.SEVERITY_LABELS?.[Math.min(data.severity, 5)] || `严重度${data.severity}`;
      const vitalLabel = cfg.VITALS?.[data.vital_name]?.label || data.vital_name_cn || data.vital_name;

      return `
        <div class="timeline-item gap-item ${severityClass}">
          <div class="timeline-marker">
            <span class="timeline-dot"></span>
          </div>
          <div class="timeline-content">
            <div class="timeline-header">
              <span class="timeline-time">${this.formatTime(data.timestamp)}</span>
              <span class="badge ${severityClass}">断点 · ${severityLabel}</span>
            </div>
            <div class="timeline-body">
              <span class="vital-name">${vitalLabel}</span>
              <span class="gap-value">
                ${data.value_before != null ? data.value_before.toFixed(1) : '--'}
                →
                ${data.value_after != null ? data.value_after.toFixed(1) : '--'}
              </span>
            </div>
            <div class="timeline-desc">${this.escapeHtml(data.description || '')}</div>
          </div>
        </div>
      `;
    } else {
      const alertSeverity = data.severity || 1;
      const severityClass = this.getSeverityClass(alertSeverity);
      const vitalLabel = cfg.VITALS?.[data.vital_name]?.label || data.vital_name_cn || data.vital_name;

      return `
        <div class="timeline-item alert-item ${severityClass}">
          <div class="timeline-marker">
            <span class="timeline-dot"></span>
          </div>
          <div class="timeline-content">
            <div class="timeline-header">
              <span class="timeline-time">${this.formatTime(data.timestamp)}</span>
              <span class="badge ${severityClass}">SPC告警 · ${alertSeverity}级</span>
            </div>
            <div class="timeline-body">
              <span class="vital-name">${vitalLabel}</span>
              <span class="alert-value">
                当前值: ${data.value?.toFixed(1) || '--'}
                (EWMA: ${data.ewma_value?.toFixed(1) || '--'})
              </span>
            </div>
            <div class="timeline-desc">${this.escapeHtml(data.description || '')}</div>
          </div>
        </div>
      `;
    }
  }

  /** 获取严重程度 CSS 类 */
  getSeverityClass(severity) {
    const s = severity || 0;
    if (s <= 1) return 'severity-normal';
    if (s <= 2) return 'severity-mild';
    if (s <= 3) return 'severity-moderate';
    if (s <= 4) return 'severity-severe';
    return 'severity-extreme';
  }

  /** 格式化时间 */
  formatTime(timestamp) {
    if (!timestamp) return '--';
    try {
      const d = new Date(timestamp);
      return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return timestamp;
    }
  }

  /** HTML 转义 */
  escapeHtml(str) {
    if (str == null) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
  }
}

// 导出给全局
window.GapTimeline = GapTimeline;
