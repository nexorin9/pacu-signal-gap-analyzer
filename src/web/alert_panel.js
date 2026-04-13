/**
 * PACU Signal Gap Analyzer - 告警列表面板
 * 按严重程度着色，支持 WebSocket 实时更新
 */

class AlertPanel {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.alertCountEl = document.getElementById('total-alert-count');
    this.alerts = [];
  }

  /** 设置告警列表数据 */
  setData(alerts) {
    this.alerts = alerts || [];
    this.render();
  }

  /** 添加单条告警（WebSocket 推送时调用） */
  addAlert(alert) {
    this.alerts.unshift(alert);
    // 限制显示数量
    if (this.alerts.length > 100) {
      this.alerts = this.alerts.slice(0, 100);
    }
    this.render();
  }

  /** 渲染告警列表 */
  render() {
    if (!this.container) return;

    // 更新计数
    if (this.alertCountEl) {
      this.alertCountEl.textContent = String(this.alerts.length);
    }

    if (this.alerts.length === 0) {
      this.container.innerHTML = '<div class="empty-state">暂无告警</div>';
      return;
    }

    // 按严重程度降序、时间降序排序
    const sorted = [...this.alerts].sort((a, b) => {
      if (b.severity !== a.severity) return b.severity - a.severity;
      return new Date(b.timestamp) - new Date(a.timestamp);
    });

    const html = sorted.map(a => this.renderAlertItem(a)).join('');
    this.container.innerHTML = html;
  }

  /** 渲染单条告警 */
  renderAlertItem(alert) {
    const cfg = window.PACU_CONSTANTS || {};
    const severity = alert.severity || 1;
    const severityClass = this.getSeverityClass(severity);
    const vitalLabel = cfg.VITALS?.[alert.vital_name]?.label || alert.vital_name_cn || alert.vital_name;
    const severityLabel = cfg.SEVERITY_LABELS?.[Math.min(severity, 5)] || `${severity}级`;

    const alertTypeLabel = alert.alert_type === 'upper' ? '偏高' : alert.alert_type === 'lower' ? '偏低' : '异常';

    return `
      <div class="alert-item ${severityClass}" data-alert-id="${alert.timestamp_idx}-${alert.vital_name}">
        <div class="alert-header">
          <span class="alert-patient">${this.escapeHtml(alert.patient_id || '未知')}</span>
          <span class="alert-badge badge ${severityClass}">${severityLabel}</span>
        </div>
        <div class="alert-body">
          <span class="alert-vital">${vitalLabel}</span>
          <span class="alert-type ${alert.alert_type}">${alertTypeLabel}</span>
        </div>
        <div class="alert-values">
          <span>当前: ${alert.value?.toFixed(1) || '--'}</span>
          <span>EWMA: ${alert.ewma_value?.toFixed(1) || '--'}</span>
        </div>
        <div class="alert-range">
          <span>上限: ${alert.upper_limit?.toFixed(1) || '--'}</span>
          <span>下限: ${alert.lower_limit?.toFixed(1) || '--'}</span>
        </div>
        <div class="alert-time">${this.formatTime(alert.timestamp)}</div>
        <div class="alert-desc">${this.escapeHtml(alert.description || '')}</div>
      </div>
    `;
  }

  /** 获取严重程度 CSS 类 */
  getSeverityClass(severity) {
    const s = severity || 1;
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
      return String(timestamp);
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
window.AlertPanel = AlertPanel;
