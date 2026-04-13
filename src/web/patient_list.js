/**
 * PACU Signal Gap Analyzer - 患者列表组件
 * 从后端 API 获取患者列表并渲染
 */

class PatientList {
  constructor(options = {}) {
    this.container = document.getElementById('patient-list');
    this.onPatientSelect = options.onPatientSelect || (() => {});
    this.currentPatientId = null;
    this.patients = [];
  }

  /** 获取 API 基础地址 */
  getApiBase() {
    return window.PACU_CONSTANTS?.API_BASE || '';
  }

  /** 获取患者摘要列表 */
  async fetchPatients() {
    try {
      const res = await fetch(`${this.getApiBase()}/api/patients/summary`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return json.data || [];
    } catch (err) {
      console.error('[PatientList] 获取患者列表失败:', err);
      return [];
    }
  }

  /** 渲染患者列表 */
  render(patients) {
    this.patients = patients;
    if (!patients || patients.length === 0) {
      this.container.innerHTML = '<div class="empty-state">暂无患者数据</div>';
      return;
    }

    const html = patients.map(p => this.renderPatientItem(p)).join('');
    this.container.innerHTML = html;

    // 绑定点击事件
    this.container.querySelectorAll('.patient-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.dataset.patientId;
        this.selectPatient(id);
      });
    });
  }

  /** 渲染单个患者项 */
  renderPatientItem(patient) {
    const isActive = patient.patient_id === this.currentPatientId;
    const severityClass = this.getSeverityClass(patient.gap_score);
    const scenarioLabel = window.PACU_CONSTANTS?.SCENARIO_LABELS?.[patient.scenario] || patient.scenario || '未知';

    return `
      <div class="patient-item ${isActive ? 'active' : ''}" data-patient-id="${this.escapeHtml(patient.patient_id)}">
        <div class="patient-item-header">
          <span class="patient-item-id">${this.escapeHtml(patient.patient_id)}</span>
          <span class="patient-item-scenario">${this.escapeHtml(scenarioLabel)}</span>
        </div>
        <div class="patient-item-body">
          <div class="gap-score-bar">
            <div class="gap-score-bar-fill ${severityClass}" style="width: ${Math.min(patient.gap_score * 10, 100)}%"></div>
          </div>
          <span class="gap-score-value ${severityClass}">${patient.gap_score >= 0 ? patient.gap_score.toFixed(1) : '--'}</span>
        </div>
        <div class="patient-item-footer">
          <span class="severity-label ${severityClass}">${patient.gap_severity_level || '未分析'}</span>
        </div>
      </div>
    `;
  }

  /** 获取严重程度 CSS 类 */
  getSeverityClass(score) {
    if (score < 0) return 'severity-unknown';
    if (score < 2) return 'severity-normal';
    if (score < 4) return 'severity-mild';
    if (score < 6) return 'severity-moderate';
    if (score < 8) return 'severity-severe';
    return 'severity-extreme';
  }

  /** HTML 转义 */
  escapeHtml(str) {
    if (str == null) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
  }

  /** 选中患者 */
  async selectPatient(patientId) {
    if (patientId === this.currentPatientId) return;

    // 更新选中状态
    this.container.querySelectorAll('.patient-item').forEach(item => {
      item.classList.toggle('active', item.dataset.patientId === patientId);
    });
    this.currentPatientId = patientId;

    // 触发回调
    this.onPatientSelect(patientId);
  }

  /** 刷新列表 */
  async refresh() {
    this.container.innerHTML = '<div class="loading">加载中...</div>';
    const patients = await this.fetchPatients();
    this.render(patients);
  }
}

// 导出给全局
window.PatientList = PatientList;
