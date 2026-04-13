"""
PACU信息瓶颈分析器
整合数据适配层、信号处理层、SPC引擎，生成完整的PACU信息瓶颈分析报告
"""
import os
import json
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, field, asdict
from datetime import datetime

from json_adapter import JSONDataAdapter
from signal_processor import SignalProcessor, GapPoint
from alert_engine import AlertEngine, VitalAlert


@dataclass
class GapReport:
    """PACU信息瓶颈分析报告"""
    patient_id: str
    scenario: str
    analysis_time: str
    gap_points: List[Dict[str, Any]] = field(default_factory=list)
    spc_alerts: List[Dict[str, Any]] = field(default_factory=list)
    gap_score: float = 0.0
    gap_severity_level: str = "正常"
    recommendations: List[str] = field(default_factory=list)
    summary: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        """转换为字典"""
        return asdict(self)

    def to_json(self) -> str:
        """转换为JSON字符串"""
        return json.dumps(self.to_dict(), ensure_ascii=False, indent=2)


class GAPAnalyzer:
    """PACU信息瓶颈分析器主类"""

    # 生命体征列表
    VITAL_NAMES = [
        'heart_rate', 'systolic_bp', 'diastolic_bp',
        'spo2', 'etco2', 'resp_rate', 'temp'
    ]

    def __init__(self, data_dir: str = None, lambda_: float = 0.3, L: float = 3.0):
        """
        初始化分析器

        Args:
            data_dir: 数据目录路径
            lambda_: EWMA平滑参数
            L: 控制限系数
        """
        self.data_adapter = JSONDataAdapter(data_dir)
        self.signal_processor = SignalProcessor()
        self.alert_engine = AlertEngine(lambda_=lambda_, L=L)

    def analyze(self, patient_id: str) -> Optional[GapReport]:
        """
        分析指定患者的信息瓶颈

        Args:
            patient_id: 患者ID

        Returns:
            GapReport分析报告，分析失败返回None
        """
        # 加载患者数据
        patient_data = self.data_adapter.load_patient_data(patient_id)
        if patient_data is None:
            print(f"[ERROR] Failed to load data for patient {patient_id}")
            return None

        monitor_record = patient_data.monitor_record
        pacu_record = patient_data.pacu_record

        scenario = "unknown"
        if monitor_record:
            scenario = monitor_record.scenario
        elif pacu_record:
            scenario = pacu_record.scenario

        # 初始化报告
        report = GapReport(
            patient_id=patient_id,
            scenario=scenario,
            analysis_time=datetime.now().isoformat()
        )

        # 1. 检测监护信号断点
        if monitor_record and monitor_record.records:
            gap_points = self._detect_all_gaps(monitor_record)
            report.gap_points = [self._gap_point_to_dict(gp) for gp in gap_points]

        # 2. 运行SPC告警引擎
        if monitor_record and monitor_record.records:
            spc_alerts = self._run_spc_alerts(patient_id, monitor_record)
            report.spc_alerts = [self._alert_to_dict(alert) for alert in spc_alerts]

        # 3. 计算总体断点评分
        report.gap_score = self._compute_gap_score(report.gap_points)
        report.gap_severity_level = self._score_to_level(report.gap_score)

        # 4. 生成整改建议
        report.recommendations = self._generate_recommendations(
            patient_id, report.gap_points, report.spc_alerts, report.gap_score
        )

        # 5. 生成汇总信息
        report.summary = self._build_summary(report)

        # 保存结果
        self.data_adapter.save_analysis_result(patient_id, report.to_dict())

        return report

    def _detect_all_gaps(self, monitor_record) -> List[GapPoint]:
        """检测所有生命体征的断点"""
        all_gaps = []
        records = monitor_record.records

        for vital_name in self.VITAL_NAMES:
            signal = [r.get(vital_name) for r in records if vital_name in r]
            timestamps = [r.get('timestamp', '') for r in records if vital_name in r]

            if len(signal) < 10:
                continue

            import numpy as np
            gaps = self.signal_processor.gap_detection(
                np.array(signal), timestamps, vital_name
            )
            all_gaps.extend(gaps)

        # 按严重程度排序
        all_gaps.sort(key=lambda g: g.severity, reverse=True)
        return all_gaps

    def _run_spc_alerts(self, patient_id: str, monitor_record) -> List[VitalAlert]:
        """运行SPC告警引擎"""
        records = monitor_record.records
        all_alerts = []

        for i, record in enumerate(records):
            for vital_name in self.VITAL_NAMES:
                value = record.get(vital_name)
                if value is None:
                    continue

                timestamp = record.get('timestamp', '')
                alert = self.alert_engine.update(
                    patient_id, vital_name, value, i, timestamp
                )
                if alert:
                    all_alerts.append(alert)

        return all_alerts

    def _compute_gap_score(self, gap_points: List[Dict[str, Any]]) -> float:
        """
        计算总体断点评分（0-10）

        综合考虑：断点数量、最大严重程度、平均严重程度
        """
        if not gap_points:
            return 0.0

        # 严重程度统计
        severities = [gp.get('severity', 0) for gp in gap_points]
        max_severity = max(severities)
        avg_severity = sum(severities) / len(severities)
        count = len(gap_points)

        # 评分公式：avg_severity权重更高反映整体严重程度
        # count_penalty反映数量（上线3.0以支持极端场景）
        # max_severity权重较低避免被极端值主导
        count_penalty = min(3.0, count * 0.3)
        score = max_severity * 0.25 + avg_severity * 0.5 + count_penalty
        return min(10.0, max(0.0, score))

    def _score_to_level(self, score: float) -> str:
        """将评分转换为严重程度级别"""
        if score < 1:
            return "正常"
        elif score < 3:
            return "轻微"
        elif score < 5:
            return "轻度"
        elif score < 7:
            return "中度"
        elif score < 9:
            return "重度"
        else:
            return "极端"

    def _generate_recommendations(
        self,
        patient_id: str,
        gap_points: List[Dict[str, Any]],
        spc_alerts: List[Dict[str, Any]],
        gap_score: float
    ) -> List[str]:
        """根据分析结果生成结构化整改建议"""
        recommendations = []

        # 基于断点评分
        if gap_score >= 7:
            recommendations.append("【紧急】PACU转运交接信息缺失严重，建议立即启动专项整改，重点检查转运监护设备连接状态和记录完整性。")
        elif gap_score >= 5:
            recommendations.append("【重要】PACU入室信息存在明显断点，建议加强转运过程中监护设备的持续使用，优化交接记录流程。")
        elif gap_score >= 3:
            recommendations.append("【提醒】PACU转运交接存在轻度信息缺失，建议对照护理记录规范完善关键体征的连续记录。")

        # 基于断点位置
        vital_gaps = {}
        for gp in gap_points:
            vital = gp.get('vital_name', 'unknown')
            if vital not in vital_gaps:
                vital_gaps[vital] = []
            vital_gaps[vital].append(gp)

        if vital_gaps:
            high_severity_vitals = [
                vital for vital, gaps in vital_gaps.items()
                if any(g.get('severity', 0) >= 5 for g in gaps)
            ]
            if high_severity_vitals:
                vitals_cn = [self._vital_to_cn(v) for v in high_severity_vitals]
                recommendations.append(f"【重点关注】以下生命体征断点较严重：{', '.join(vitals_cn)}，建议重点监控相关体征的连续性。")

        # 基于SPC告警
        if spc_alerts:
            critical_count = sum(1 for a in spc_alerts if a.get('severity', 0) >= 4)
            if critical_count > 0:
                recommendations.append(f"【质控提示】检测到 {critical_count} 条SPC严重告警，建议复查手术室末段生命体征变化趋势，排除设备或记录异常。")

        # 基于PACU记录
        patient_data = self.data_adapter.load_patient_data(patient_id)
        if patient_data and patient_data.pacu_record:
            pacu_rec = patient_data.pacu_record
            assessment = pacu_rec.admission_assessment

            # 检查疼痛评分
            if assessment.pain_score >= 5:
                recommendations.append(f"【镇痛管理】入室疼痛评分较高（{assessment.pain_score}分），建议加强术后镇痛评估与干预。")

            # 检查意识状态
            if assessment.consciousness not in ["清醒", "清醒 "]:
                recommendations.append(f"【神志评估】入室意识状态为「{assessment.consciousness}」，建议加强神志监测。")

            # 检查引流管异常
            if pacu_rec.admission_assessment.drains:
                blocked = [d for d in pacu_rec.admission_assessment.drains
                          if '阻塞' in d.通畅度 or '不通畅' in d.通畅度]
                if blocked:
                    recommendations.append(f"【引流观察】检测到 {len(blocked)} 处引流管不通畅，建议重点观察引流量及性状变化。")

        # 如果没有发现问题
        if not recommendations:
            recommendations.append("【正常】PACU转运交接信息完整，未检测到明显信息瓶颈，建议持续监测。")

        return recommendations

    def _vital_to_cn(self, vital_name: str) -> str:
        """生命体征中文名称"""
        names = {
            'heart_rate': '心率',
            'systolic_bp': '收缩压',
            'diastolic_bp': '舒张压',
            'spo2': '血氧饱和度',
            'etco2': '呼气末二氧化碳',
            'resp_rate': '呼吸频率',
            'temp': '体温'
        }
        return names.get(vital_name, vital_name)

    def _build_summary(self, report: GapReport) -> Dict[str, Any]:
        """构建汇总信息"""
        return {
            'patient_id': report.patient_id,
            'scenario': report.scenario,
            'analysis_time': report.analysis_time,
            'gap_count': len(report.gap_points),
            'spc_alert_count': len(report.spc_alerts),
            'critical_spc_alerts': sum(1 for a in report.spc_alerts if a.get('severity', 0) >= 4),
            'gap_score': report.gap_score,
            'gap_severity_level': report.gap_severity_level,
            'recommendation_count': len(report.recommendations)
        }

    def _gap_point_to_dict(self, gp: GapPoint) -> Dict[str, Any]:
        """GapPoint转换为字典"""
        return {
            'index': gp.index,
            'timestamp': gp.timestamp,
            'vital_name': gp.vital_name,
            'vital_name_cn': self._vital_to_cn(gp.vital_name),
            'severity': gp.severity,
            'description': gp.description,
            'value_before': gp.value_before,
            'value_after': gp.value_after
        }

    def _alert_to_dict(self, alert: VitalAlert) -> Dict[str, Any]:
        """VitalAlert转换为字典"""
        return {
            'timestamp_idx': alert.timestamp_idx,
            'timestamp': alert.timestamp,
            'vital_name': alert.vital_name,
            'vital_name_cn': self._vital_to_cn(alert.vital_name),
            'value': alert.value,
            'ewma_value': alert.ewma_value,
            'upper_limit': alert.upper_limit,
            'lower_limit': alert.lower_limit,
            'alert_type': alert.alert_type,
            'severity': alert.severity,
            'description': alert.description
        }

    def analyze_batch(self, patient_ids: List[str] = None) -> Dict[str, GapReport]:
        """
        批量分析多个患者

        Args:
            patient_ids: 患者ID列表，None表示分析所有患者

        Returns:
            患者ID到报告的映射
        """
        if patient_ids is None:
            patient_ids = self.data_adapter.list_patients()

        results = {}
        for patient_id in patient_ids:
            print(f"Analyzing patient {patient_id}...")
            report = self.analyze(patient_id)
            if report:
                results[patient_id] = report

        return results

    def load_report(self, patient_id: str) -> Optional[GapReport]:
        """
        加载已有分析报告

        Args:
            patient_id: 患者ID

        Returns:
            GapReport，报告不存在返回None
        """
        data = self.data_adapter.load_analysis_result(patient_id)
        if data is None:
            return None

        return GapReport(
            patient_id=data['patient_id'],
            scenario=data['scenario'],
            analysis_time=data['analysis_time'],
            gap_points=data.get('gap_points', []),
            spc_alerts=data.get('spc_alerts', []),
            gap_score=data.get('gap_score', 0.0),
            gap_severity_level=data.get('gap_severity_level', '正常'),
            recommendations=data.get('recommendations', []),
            summary=data.get('summary', {})
        )


def main():
    """命令行入口"""
    import argparse

    parser = argparse.ArgumentParser(description='PACU信息瓶颈分析器')
    parser.add_argument('--patient', '-p', help='患者ID（单个分析）')
    parser.add_argument('--batch', '-b', action='store_true', help='批量分析所有患者')
    parser.add_argument('--output', '-o', help='输出目录')
    parser.add_argument('--lambda', '-l', type=float, default=0.3, dest='ewma_lambda', help='EWMA平滑参数')
    parser.add_argument('--L', type=float, default=3.0, help='控制限系数')
    parser.add_argument('--data-dir', '-d', help='数据目录')

    args = parser.parse_args()

    analyzer = GAPAnalyzer(data_dir=args.data_dir, lambda_=args.ewma_lambda, L=args.L)

    if args.patient:
        report = analyzer.analyze(args.patient)
        if report:
            print(report.to_json())
    elif args.batch:
        results = analyzer.analyze_batch()
        for patient_id, report in results.items():
            print(f"=== {patient_id} ===")
            print(report.to_json())
            print()
    else:
        parser.print_help()


if __name__ == "__main__":
    main()