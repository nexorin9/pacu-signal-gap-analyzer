/**
 * PACU Signal Gap Analyzer - EWMA 控制图可视化（Canvas 绘制，含控制限）
 */

class SPCChart {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.data = null;
    this.currentVital = 'heart_rate';
    this.cfg = window.PACU_CONSTANTS?.CHART || {};
    this.padding = this.cfg.padding || 40;
  }

  /** 设置当前生命体征 */
  setVital(vital) {
    this.currentVital = vital;
    if (this.data) this.draw();
  }

  /** 加载患者数据 */
  async loadPatient(patientId) {
    try {
      const apiBase = window.PACU_CONSTANTS?.API_BASE || '';
      const res = await fetch(`${apiBase}/api/gaps/${patientId}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      this.data = json.data || json;
      this.draw();
    } catch (err) {
      console.error('[SPCChart] 加载数据失败:', err);
      this.data = null;
      this.clear();
    }
  }

  /** 清空画布 */
  clear() {
    if (!this.ctx) return;
    const { width, height } = this.canvas;
    this.ctx.clearRect(0, 0, width, height);
    document.getElementById('spc-chart-empty').style.display = 'flex';
  }

  /** 绘制 EWMA 控制图 */
  draw() {
    if (!this.data || !this.data.spc_alerts || this.data.spc_alerts.length === 0) {
      this.clear();
      return;
    }

    document.getElementById('spc-chart-empty').style.display = 'none';
    this.resizeCanvas();

    const { ctx, canvas } = this;
    const { width, height } = canvas;
    const vital = this.currentVital;

    // 筛选当前体征的告警
    const alerts = this.data.spc_alerts.filter(a => a.vital_name === vital);
    if (alerts.length === 0) {
      this.clear();
      return;
    }

    const chartX = this.padding;
    const chartY = this.padding;
    const chartW = width - this.padding * 2;
    const chartH = height - this.padding * 2;

    // 清空
    ctx.clearRect(0, 0, width, height);

    // 背景
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);

    // 提取 EWMA 值和控制限
    const ewmaValues = alerts.map(a => a.ewma_value);
    const upperLimits = alerts.map(a => a.upper_limit);
    const lowerLimits = alerts.map(a => a.lower_limit);
    const rawValues = alerts.map(a => a.value);

    const allValues = [...ewmaValues, ...upperLimits, ...lowerLimits];
    const minY = Math.min(...allValues);
    const maxY = Math.max(...allValues);
    const rangeY = maxY - minY || 1;

    const stepX = chartW / Math.max(alerts.length - 1, 1);

    // 网格
    ctx.strokeStyle = this.cfg.gridColor || 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = chartY + (chartH / 5) * i;
      ctx.beginPath();
      ctx.moveTo(chartX, y);
      ctx.lineTo(chartX + chartW, y);
      ctx.stroke();
    }

    // 中心线（第一个上限+下限的平均值）
    const centerLine = alerts[0]?.ewma_value ||
      ((Math.max(...upperLimits) + Math.min(...lowerLimits)) / 2);
    const centerY = chartY + chartH * (1 - (centerLine - minY) / rangeY);
    ctx.strokeStyle = '#69db7c';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(chartX, centerY);
    ctx.lineTo(chartX + chartW, centerY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 控制限区域
    ctx.fillStyle = 'rgba(255, 107, 107, 0.05)';
    const upperY0 = chartY + chartH * (1 - (Math.max(...upperLimits) - minY) / rangeY);
    const lowerY1 = chartY + chartH * (1 - (Math.min(...lowerLimits) - minY) / rangeY);
    ctx.fillRect(chartX, upperY0, chartW, lowerY1 - upperY0);

    // 上控制限线
    ctx.strokeStyle = '#ff6b6b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < alerts.length; i++) {
      const px = chartX + i * stepX;
      const py = chartY + chartH * (1 - (upperLimits[i] - minY) / rangeY);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 下控制限线
    ctx.strokeStyle = '#ff6b6b';
    ctx.beginPath();
    for (let i = 0; i < alerts.length; i++) {
      const px = chartX + i * stepX;
      const py = chartY + chartH * (1 - (lowerLimits[i] - minY) / rangeY);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // EWMA 折线
    const vitalCfg = window.PACU_CONSTANTS?.VITALS?.[vital];
    ctx.strokeStyle = vitalCfg?.color || '#74c0fc';
    ctx.lineWidth = this.cfg.lineWidth || 2;
    ctx.beginPath();
    for (let i = 0; i < alerts.length; i++) {
      const px = chartX + i * stepX;
      const py = chartY + chartH * (1 - (ewmaValues[i] - minY) / rangeY);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 绘制 EWMA 数据点
    ctx.fillStyle = vitalCfg?.color || '#74c0fc';
    for (let i = 0; i < alerts.length; i++) {
      const px = chartX + i * stepX;
      const py = chartY + chartH * (1 - (ewmaValues[i] - minY) / rangeY);
      ctx.beginPath();
      ctx.arc(px, py, this.cfg.pointRadius || 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 标记超限点（红色）
    for (let i = 0; i < alerts.length; i++) {
      if (alerts[i].alert_type !== 'none') {
        const px = chartX + i * stepX;
        const py = chartY + chartH * (1 - (ewmaValues[i] - minY) / rangeY);
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, (this.cfg.gapMarkerRadius || 6) + 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Y轴标签
    ctx.fillStyle = this.cfg.textColor || 'rgba(255,255,255,0.7)';
    ctx.font = `${this.cfg.fontSize || 12}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(maxY.toFixed(1), chartX - 5, chartY + 5);
    ctx.fillText(minY.toFixed(1), chartX - 5, chartY + chartH + 5);

    // 图例
    ctx.textAlign = 'left';
    ctx.fillStyle = '#69db7c';
    ctx.fillRect(chartX, chartY - 20, 10, 10);
    ctx.fillStyle = this.cfg.textColor || 'rgba(255,255,255,0.7)';
    ctx.fillText('中心线', chartX + 15, chartY - 12);

    ctx.fillStyle = '#ff6b6b';
    ctx.fillRect(chartX + 70, chartY - 20, 10, 10);
    ctx.fillStyle = this.cfg.textColor || 'rgba(255,255,255,0.7)';
    ctx.fillText('控制限', chartX + 85, chartY - 12);

    ctx.fillStyle = vitalCfg?.color || '#74c0fc';
    ctx.fillRect(chartX + 150, chartY - 20, 10, 10);
    ctx.fillStyle = this.cfg.textColor || 'rgba(255,255,255,0.7)';
    ctx.fillText('EWMA', chartX + 165, chartY - 12);

    // 标题
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${vitalCfg?.label || vital} EWMA 控制图`, chartX + chartW / 2, 20);
  }

  /** 调整画布大小 */
  resizeCanvas() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.canvas.style.width = rect.width + 'px';
    this.canvas.style.height = rect.height + 'px';
    this.ctx.scale(dpr, dpr);
  }
}

// 导出给全局
window.SPCChart = SPCChart;
