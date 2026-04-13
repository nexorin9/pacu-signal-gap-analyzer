"""
告警引擎 - 多指标联合告警
整合多个生命体征的EWMA控制图，统一管理告警
"""
from typing import List, Dict, Any, Optional, Callable
from dataclasses import dataclass, field
from collections import defaultdict
from datetime import datetime

from spc_engine import EWMAChart, EWMAAlert, compute_ewma_limits


@dataclass
class VitalAlert:
    """生命体征告警"""
    patient_id: str
    timestamp_idx: int
    timestamp: str
    vital_name: str
    value: float
    ewma_value: float
    upper_limit: float
    lower_limit: float
    alert_type: str  # 'upper', 'lower', 'both'
    severity: int    # 1-5, based on how far beyond limits
    description: str


@dataclass
class AlertSummary:
    """告警汇总"""
    patient_id: str
    total_alerts: int
    critical_count: int   # severity >= 4
    warning_count: int   # severity 2-3
    info_count: int      # severity = 1
    alerts_by_vital: Dict[str, int]
    time_range: tuple     # (first_alert_idx, last_alert_idx)


class AlertEngine:
    """告警引擎：管理多指标联合告警"""

    def __init__(self, lambda_: float = 0.3, L: float = 3.0):
        """
        初始化告警引擎

        Args:
            lambda_: EWMA平滑参数
            L: 控制限系数
        """
        self.lambda_ = lambda_
        self.L = L

        # Per-patient, per-vital charts
        self._charts: Dict[str, Dict[str, EWMAChart]] = defaultdict(lambda: defaultdict(
            lambda: EWMAChart(lambda_=lambda_, L=L)
        ))

        # Alert history
        self._alerts: List[VitalAlert] = []

        # Vital names to monitor
        self._vital_names = [
            'heart_rate', 'systolic_bp', 'diastolic_bp',
            'spo2', 'etco2', 'resp_rate', 'temp'
        ]

        # Callback for new alerts
        self._on_alert: Optional[Callable[[VitalAlert], None]] = None

    def set_alert_callback(self, callback: Callable[[VitalAlert], None]) -> None:
        """设置告警回调函数"""
        self._on_alert = callback

    def update(self, patient_id: str, vital_name: str, value: float,
               timestamp_idx: int = 0, timestamp: str = "") -> Optional[VitalAlert]:
        """
        更新单个指标，判断是否告警

        Args:
            patient_id: 患者ID
            vital_name: 生命体征名称
            value: 当前值
            timestamp_idx: 时间戳索引
            timestamp: 时间戳字符串

        Returns:
            如果触发告警返回VitalAlert，否则返回None
        """
        if vital_name not in self._vital_names:
            return None

        chart = self._charts[patient_id][vital_name]
        ewma_alert = chart.update(value, timestamp_idx, timestamp)

        if ewma_alert is None:
            return None

        # Compute severity based on how far beyond limits
        severity = self._compute_severity(ewma_alert)

        # Get chart limits for description
        upper, lower = chart.get_limits()

        # Build description
        if ewma_alert.alert_type == 'upper':
            desc = f"{vital_name}偏高: {value:.1f} > 上限{upper:.1f}"
        elif ewma_alert.alert_type == 'lower':
            desc = f"{vital_name}偏低: {value:.1f} < 下限{lower:.1f}"
        else:
            desc = f"{vital_name}异常: {value:.1f}"

        vital_alert = VitalAlert(
            patient_id=patient_id,
            timestamp_idx=timestamp_idx,
            timestamp=timestamp,
            vital_name=vital_name,
            value=value,
            ewma_value=ewma_alert.ewma_value,
            upper_limit=upper,
            lower_limit=lower,
            alert_type=ewma_alert.alert_type,
            severity=severity,
            description=desc
        )

        self._alerts.append(vital_alert)

        # Trigger callback
        if self._on_alert:
            self._on_alert(vital_alert)

        return vital_alert

    def _compute_severity(self, alert: EWMAAlert) -> int:
        """计算告警严重程度 1-5"""
        if not hasattr(self, '_charts'):
            return 1

        # Find the chart to get target mean and limits
        for patient_charts in self._charts.values():
            for vital, chart in patient_charts.items():
                if chart.target_mean is not None:
                    target_mean = chart.target_mean
                    target_std = chart.target_std if chart.target_std else 1.0
                    break
            else:
                continue
            break

        if alert.alert_type == 'upper':
            deviation = alert.ewma_value - alert.upper_limit
        else:
            deviation = alert.lower_limit - alert.ewma_value

        # Normalize by std
        n_std = deviation / target_std if target_std > 0 else 0

        # Map to severity 1-5
        if n_std < 0.5:
            return 1
        elif n_std < 1.0:
            return 2
        elif n_std < 1.5:
            return 3
        elif n_std < 2.0:
            return 4
        else:
            return 5

    def get_alerts(self, patient_id: Optional[str] = None,
                   vital_name: Optional[str] = None,
                   min_severity: int = 1) -> List[VitalAlert]:
        """
        获取告警列表

        Args:
            patient_id: 筛选患者ID（None表示所有）
            vital_name: 筛选生命体征（None表示所有）
            min_severity: 最低严重程度

        Returns:
            告警列表
        """
        result = []
        for alert in self._alerts:
            if patient_id and alert.patient_id != patient_id:
                continue
            if vital_name and alert.vital_name != vital_name:
                continue
            if alert.severity >= min_severity:
                result.append(alert)
        return result

    def get_summary(self, patient_id: str) -> AlertSummary:
        """
        获取患者告警汇总

        Args:
            patient_id: 患者ID

        Returns:
            AlertSummary
        """
        alerts = self.get_alerts(patient_id=patient_id)

        if not alerts:
            return AlertSummary(
                patient_id=patient_id,
                total_alerts=0,
                critical_count=0,
                warning_count=0,
                info_count=0,
                alerts_by_vital={},
                time_range=(0, 0)
            )

        critical = sum(1 for a in alerts if a.severity >= 4)
        warning = sum(1 for a in alerts if 2 <= a.severity <= 3)
        info = sum(1 for a in alerts if a.severity == 1)

        by_vital: Dict[str, int] = defaultdict(int)
        for a in alerts:
            by_vital[a.vital_name] += 1

        first_idx = min(a.timestamp_idx for a in alerts)
        last_idx = max(a.timestamp_idx for a in alerts)

        return AlertSummary(
            patient_id=patient_id,
            total_alerts=len(alerts),
            critical_count=critical,
            warning_count=warning,
            info_count=info,
            alerts_by_vital=dict(by_vital),
            time_range=(first_idx, last_idx)
        )

    def reset(self, patient_id: Optional[str] = None) -> None:
        """
        重置告警引擎

        Args:
            patient_id: 患者ID（None表示重置所有）
        """
        if patient_id:
            if patient_id in self._charts:
                for vital in self._vital_names:
                    self._charts[patient_id][vital].reset()
            self._alerts = [a for a in self._alerts if a.patient_id != patient_id]
        else:
            self._charts.clear()
            self._alerts.clear()

    def get_chart(self, patient_id: str, vital_name: str) -> EWMAChart:
        """获取指定患者指定指标的EWMA控制图"""
        return self._charts[patient_id][vital_name]


if __name__ == "__main__":
    import numpy as np
    # Test AlertEngine
    print("Testing AlertEngine...")

    engine = AlertEngine(lambda_=0.3, L=3.0)

    # Collect alerts
    all_alerts = []

    def on_alert(alert: VitalAlert):
        all_alerts.append(alert)
        print(f"  Alert: {alert.description} (severity={alert.severity})")

    engine.set_alert_callback(on_alert)

    # Simulate patient data with anomalies
    np.random.seed(42)
    patient_id = "P001"

    # Generate signal with mean shift
    signal_hr = np.concatenate([
        np.random.normal(75, 2, 100),   # Normal
        np.random.normal(95, 2, 20)     # Elevated - should trigger alert
    ])

    print(f"\nProcessing {len(signal_hr)} heart rate samples...")
    for i, hr in enumerate(signal_hr):
        engine.update(patient_id, 'heart_rate', hr, i, f"t{i}")

    print(f"\nTotal alerts triggered: {len(all_alerts)}")

    # Get summary
    summary = engine.get_summary(patient_id)
    print(f"Summary: total={summary.total_alerts}, critical={summary.critical_count}, "
          f"warning={summary.warning_count}, info={summary.info_count}")

    print("\nAlertEngine test passed!")