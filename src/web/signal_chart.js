/**
 * PACU Signal Gap Analyzer - 监护信号折线图（Canvas 绘制，支持缩放）
 */

class SignalChart {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.data = null;
    this.gapPoints = [];
    this.currentVital = 'heart_rate';
    this.zoomLevel = 1;
    this.panOffset = 0;
    this.isDragging = false;
    this.lastMouseX = 0;
    this.animationFrame = null;

    // 图表配置
    this.cfg = window.PACU_CONSTANTS?.CHART || {};
    this.padding = this.cfg.padding || 40;

    // 绑定鼠标事件（缩放/平移）
    this.bindEvents();
  }

  /** 设置当前显示的生命体征 */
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
      const report = json.data;

      // 从 analysis 结果中提取原始信号数据
      // 需要从原始数据文件获取
      const orSignalRes = await fetch(`${apiBase}/data/or_signal_${patientId}.json`);
      if (!orSignalRes.ok) throw new Error(`HTTP ${orSignalRes.status}`);
      const orData = await orSignalRes.json();

      this.data = orData;
      this.gapPoints = (report && report.gap_points) || [];
      this.zoomLevel = 1;
      this.panOffset = 0;
      this.draw();
    } catch (err) {
      console.error('[SignalChart] 加载数据失败:', err);
      this.data = null;
      this.clear();
    }
  }

  /** 清空画布 */
  clear() {
    if (!this.ctx) return;
    const { width, height } = this.canvas;
    this.ctx.clearRect(0, 0, width, height);
    document.getElementById('signal-chart-empty').style.display = 'flex';
  }

  /** 绘制图表 */
  draw() {
    if (!this.data || !this.data.records) {
      this.clear();
      return;
    }

    document.getElementById('signal-chart-empty').style.display = 'none';
    this.resizeCanvas();

    const { ctx, canvas } = this;
    const { width, height } = canvas;
    const vital = this.currentVital;

    // 获取该体征的数据
    const records = this.data.records;
    const vitalData = records.map(r => ({
      x: r.timestamp_idx ?? r.index ?? 0,
      y: r[vital] ?? r[`vital_${vital}`] ?? null,
      timestamp: r.timestamp
    })).filter(p => p.y !== null);

    if (vitalData.length === 0) return;

    // 计算边界
    const values = vitalData.map(p => p.y);
    const minY = Math.min(...values);
    const maxY = Math.max(...values);
    const rangeY = maxY - minY || 1;

    const chartX = this.padding;
    const chartY = this.padding;
    const chartW = width - this.padding * 2;
    const chartH = height - this.padding * 2;

    const stepX = chartW / Math.max(vitalData.length - 1, 1);

    // 清空
    ctx.clearRect(0, 0, width, height);

    // 背景
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, width, height);

    // 网格线
    ctx.strokeStyle = this.cfg.gridColor || 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = chartY + (chartH / 5) * i;
      ctx.beginPath();
      ctx.moveTo(chartX, y);
      ctx.lineTo(chartX + chartW, y);
      ctx.stroke();
    }

    // 正常范围（如果有）
    const vitalCfg = window.PACU_CONSTANTS?.VITALS?.[vital];
    if (vitalCfg?.normalRange) {
      const [normMin, normMax] = vitalCfg.normalRange;
      const normY1 = chartY + chartH * (1 - (normMax - minY) / rangeY);
      const normY2 = chartY + chartH * (1 - (normMin - minY) / rangeY);
      ctx.fillStyle = 'rgba(81, 207, 102, 0.1)';
      ctx.fillRect(chartX, normY1, chartW, normY2 - normY1);
    }

    // 绘制折线
    const color = vitalCfg?.color || '#ff6b6b';
    ctx.strokeStyle = color;
    ctx.lineWidth = this.cfg.lineWidth || 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let first = true;
    for (let i = 0; i < vitalData.length; i++) {
      const px = chartX + i * stepX;
      const py = chartY + chartH * (1 - (vitalData[i].y - minY) / rangeY);
      if (first) { ctx.moveTo(px, py); first = false; }
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 绘制数据点
    ctx.fillStyle = color;
    for (let i = 0; i < vitalData.length; i++) {
      const px = chartX + i * stepX;
      const py = chartY + chartH * (1 - (vitalData[i].y - minY) / rangeY);
      ctx.beginPath();
      ctx.arc(px, py, this.cfg.pointRadius || 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 标记断点位置
    if (this.gapPoints.length > 0) {
      ctx.fillStyle = '#ff6b6b';
      for (const gap of this.gapPoints) {
        if (gap.vital_name === vital) {
          const idx = vitalData.findIndex(p => p.timestamp === gap.timestamp);
          if (idx >= 0) {
            const px = chartX + idx * stepX;
            const py = chartY + chartH * (1 - (vitalData[idx].y - minY) / rangeY);
            ctx.beginPath();
            ctx.arc(px, py, this.cfg.gapMarkerRadius || 6, 0, Math.PI * 2);
            ctx.fill();
            // 绘制警告框
            ctx.strokeStyle = '#ff6b6b';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }
      }
    }

    // Y轴标签
    ctx.fillStyle = this.cfg.textColor || 'rgba(255,255,255,0.7)';
    ctx.font = `${this.cfg.fontSize || 12}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(maxY.toFixed(1), chartX - 5, chartY + 5);
    ctx.fillText(minY.toFixed(1), chartX - 5, chartY + chartH + 5);

    // 单位
    if (vitalCfg) {
      ctx.textAlign = 'left';
      ctx.fillText(vitalCfg.unit || '', chartX + 5, chartY + 5);
    }

    // 标题
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${vitalCfg?.label || vital} 趋势`, chartX + chartW / 2, 20);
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
    this.canvas.parentElement.style.position = 'relative';
  }

  /** 绑定鼠标事件 */
  bindEvents() {
    if (!this.canvas) return;
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      this.zoomLevel = Math.max(0.5, Math.min(5, this.zoomLevel * delta));
      this.draw();
    }, { passive: false });

    this.canvas.addEventListener('mousedown', e => {
      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.canvas.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', e => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastMouseX;
      this.panOffset += dx;
      this.lastMouseX = e.clientX;
      this.draw();
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
      if (this.canvas) this.canvas.style.cursor = 'crosshair';
    });
  }
}

// 导出给全局
window.SignalChart = SignalChart;
