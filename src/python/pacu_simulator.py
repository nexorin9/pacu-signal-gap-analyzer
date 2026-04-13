"""
PACU护理记录模拟器
生成PACU入室护理记录JSON，包含离散值和文字描述
"""
import json
import random
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional


class PACUSimulator:
    """PACU入室护理记录模拟器"""

    def __init__(self, patient_id: str, or_data: Optional[Dict] = None):
        self.patient_id = patient_id
        self.or_data = or_data
        self.pacu_admission_time = datetime.now()

    def _generate_pain_score(self) -> int:
        """生成疼痛评分（0-10）"""
        return random.randint(0, 6)

    def _generate_critical_values(self) -> Dict[str, Any]:
        """生成入室关键指标"""
        return {
            'heart_rate': round(random.uniform(65, 100), 0),
            'systolic_bp': round(random.uniform(100, 150), 0),
            'diastolic_bp': round(random.uniform(60, 95), 0),
            'spo2': round(random.uniform(92, 100), 1),
            'resp_rate': round(random.uniform(12, 22), 0),
            'temp': round(random.uniform(36.0, 37.2), 1),
            'etco2': round(random.uniform(32, 48), 0) if random.random() > 0.3 else None
        }

    def _generate_consciousness_level(self) -> str:
        """生成意识状态"""
        levels = ['清醒', '嗜睡', '朦胧', '浅昏迷', '深昏迷']
        weights = [0.5, 0.25, 0.15, 0.07, 0.03]
        return random.choices(levels, weights=weights)[0]

    def _generate_airway_status(self) -> Dict[str, Any]:
        """生成气道状态"""
        return {
            'type': random.choice(['气管插管', '喉罩', '面罩', '鼻导管', '自主呼吸']),
            'position': random.choice(['居中', '左偏', '右偏']),
            'secretion': random.choice(['无', '少量', '中等', '大量']),
            '异常描述': ''
        }

    def _generate_skin_status(self) -> Dict[str, Any]:
        """生成皮肤状态"""
        return {
            'color': random.choice(['正常', '苍白', '潮红', '发绀', '黄疸']),
            'temperature': random.choice(['温暖', '冰凉', '发热']),
            'integrity': random.choice(['完整', '破损', '压疮']),
            '异常描述': ''
        }

    def _generate_iv_access(self) -> List[Dict[str, Any]]:
        """生成静脉通路"""
        num_lines = random.randint(1, 3)
        lines = []
        for i in range(num_lines):
            lines.append({
                '位置': random.choice(['左上肢', '右上肢', '左下肢', '右下肢', '颈静脉']),
                '类型': random.choice(['留置针', '中心静脉', 'PICC']),
                '通畅度': random.choice(['通畅', '欠通畅', '阻塞']),
                '液体': random.choice(['乳酸钠林格', '生理盐水', '羟乙基淀粉', '葡萄糖'])
            })
        return lines

    def _generate_drains(self) -> List[Dict[str, Any]]:
        """生成引流管"""
        drain_types = ['腹腔引流', '盆腔引流', '切口引流', '导尿', '胃管', '胸腔引流']
        num_drains = random.randint(0, 4)
        drains = []
        for i in range(min(num_drains, len(drain_types))):
            drains.append({
                '类型': drain_types[i],
                '位置': f'部位{random.randint(1, 5)}',
                '通畅度': random.choice(['通畅', '欠通畅', '阻塞']),
                '引流量': round(random.uniform(0, 200), 0) if random.random() > 0.3 else 0
            })
        return drains

    def _generate_nursing_notes(self, scenario: str) -> List[str]:
        """生成护理记录"""
        base_notes = [
            '患者神志清醒，配合良好',
            '生命体征平稳',
            '术后镇痛效果满意',
            '引流管通畅',
            '皮肤完整无压疮',
            '静脉通路通畅',
            '遵医嘱给予抗感染治疗',
            '持续心电监护'
        ]

        if scenario == 'mild':
            base_notes.append('转运过程中有轻微SpO2波动，已自行恢复')
        elif scenario == 'moderate':
            base_notes.append('转运过程中发现监护信号中断约5分钟，已记录')
            base_notes.append('患者入室时SpO2偏低，已给予面罩吸氧')
        elif scenario == 'severe':
            base_notes.append('转运延迟约15分钟')
            base_notes.append('入室时SpO2明显下降，持续低流量吸氧')
            base_notes.append('监护数据有多处缺失，已在护理记录中标注时间点')
        elif scenario == 'extreme':
            base_notes.append('转运过程多次中断')
            base_notes.append('入室时意识状态较差，持续监测')
            base_notes.append('监护信号严重缺失，数据完整性存疑')

        return base_notes

    def _generate_complications(self, scenario: str) -> List[str]:
        """生成并发症记录"""
        complications = []

        if scenario in ['mild', 'moderate', 'severe', 'extreme']:
            complications.append('术后恶心呕吐风险')

        if scenario in ['moderate', 'severe', 'extreme']:
            complications.append('低氧血症')

        if scenario in ['severe', 'extreme']:
            complications.append('转运相关不良事件')

        if scenario == 'extreme':
            complications.append('数据记录不完整')

        return complications

    def generate(self, scenario: str = 'normal') -> Dict[str, Any]:
        """
        生成PACU入室记录

        Args:
            scenario: 场景类型
        """
        critical = self._generate_critical_values()

        record = {
            'patient_id': self.patient_id,
            'pacu_admission_time': self.pacu_admission_time.isoformat(),
            'scenario': scenario,

            # 入室评估
            'admission_assessment': {
                'pain_score': self._generate_pain_score(),
                'critical_values': critical,
                'consciousness': self._generate_consciousness_level(),
                'airway': self._generate_airway_status(),
                'skin': self._generate_skin_status(),
                'iv_access': self._generate_iv_access(),
                'drains': self._generate_drains()
            },

            # 护理记录
            'nursing_notes': self._generate_nursing_notes(scenario),

            # 并发症
            'complications': self._generate_complications(scenario),

            # 转运信息
            'transport_info': {
                'from_or_time': (self.pacu_admission_time - timedelta(minutes=random.randint(5, 20))).isoformat(),
                'to_pacu_time': self.pacu_admission_time.isoformat(),
                'transport_duration_minutes': random.randint(3, 25),
                'transport_personnel': random.choice(['护士A+医生B', '护士C+护工D', '护士E+医生F']),
                'transport_equipment': ['监护仪', '氧气枕', '输液泵'],
                'transport_notes': self._get_transport_notes(scenario)
            },

            # 数据质量评估
            'data_quality': {
                'or_signal_completeness': self._get_signal_completeness(scenario),
                'manual_record_count': random.randint(3, 8),
                'missing_intervals': self._get_missing_intervals(scenario),
                'quality_issues': self._get_quality_issues(scenario)
            }
        }

        return record

    def _get_transport_notes(self, scenario: str) -> str:
        """获取转运备注"""
        notes = {
            'normal': '转运顺利，生命体征平稳',
            'mild': '转运过程平稳，有轻微颠簸',
            'moderate': '转运过程中监护信号曾短暂中断',
            'severe': '转运延迟，监护信号多次中断',
            'extreme': '转运严重延迟，监护数据大量缺失'
        }
        return notes.get(scenario, '')

    def _get_signal_completeness(self, scenario: str) -> float:
        """获取信号完整度"""
        completeness = {
            'normal': 0.99,
            'mild': 0.95,
            'moderate': 0.85,
            'severe': 0.70,
            'extreme': 0.50
        }
        return completeness.get(scenario, 1.0)

    def _get_missing_intervals(self, scenario: str) -> List[Dict[str, Any]]:
        """获取缺失区间"""
        intervals = {
            'normal': [],
            'mild': [{'start': 15, 'end': 15.5}],
            'moderate': [
                {'start': 10, 'end': 10.7},
                {'start': 20, 'end': 21}
            ],
            'severe': [
                {'start': 5, 'end': 6},
                {'start': 12, 'end': 13},
                {'start': 18, 'end': 19},
                {'start': 24, 'end': 25},
                {'start': 27, 'end': 28}
            ],
            'extreme': [
                {'start': 3, 'end': 5},
                {'start': 8, 'end': 10},
                {'start': 12, 'end': 14},
                {'start': 16, 'end': 18},
                {'start': 20, 'end': 22},
                {'start': 24, 'end': 26}
            ]
        }
        return intervals.get(scenario, [])

    def _get_quality_issues(self, scenario: str) -> List[str]:
        """获取数据质量问题"""
        issues = {
            'normal': [],
            'mild': ['信号有轻微噪声'],
            'moderate': ['信号有中断', '部分数值异常'],
            'severe': ['信号多次中断', '数值异常较多', '时间戳不连续'],
            'extreme': ['信号严重缺失', '数据完整性差', '无法追溯']
        }
        return issues.get(scenario, [])


def main():
    """批量生成测试数据"""
    scenarios = {
        'P001': 'normal',
        'P002': 'mild',
        'P003': 'moderate',
        'P004': 'severe',
        'P005': 'extreme'
    }

    for patient_id, scenario in scenarios.items():
        simulator = PACUSimulator(patient_id=patient_id)
        record = simulator.generate(scenario)

        output_file = f'data/pacu_record_{patient_id}.json'
        with open(output_file, 'w', encoding='utf-8') as f:
            json.dump(record, f, ensure_ascii=False, indent=2)

        print(f"Generated: {output_file} (scenario: {scenario})")


if __name__ == '__main__':
    main()
