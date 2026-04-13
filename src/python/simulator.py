"""
手术室监护数据模拟器
生成包含时序断点的JSON数据，模拟患者从手术室末段到PACU转运过程中的监护信号
"""
import json
import random
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Any


class MonitorSimulator:
    """手术室末段监护数据模拟器"""

    # 每个场景的断点配置：哪些指标在哪些时间段出现平线
    # 格式：{scenario: [(start, end, [vital1, vital2, ...]), ...]}
    GAP_CONFIGS = {
        'normal': [],  # 无断点
        'mild': [
            # 1处小断点，只影响1-2个指标
            (900, 930, ['resp_rate']),
        ],
        'moderate': [
            # 2处断点，各影响1-2个指标
            (600, 640, ['heart_rate']),
            (1200, 1260, ['spo2']),
        ],
        'severe': [
            # 5处断点，每处影响2-3个指标
            (300, 360, ['heart_rate', 'systolic_bp']),
            (720, 780, ['resp_rate', 'etco2']),
            (1080, 1140, ['systolic_bp', 'diastolic_bp']),
            (1440, 1500, ['temp', 'heart_rate']),
            (1620, 1680, ['spo2', 'resp_rate']),
        ],
        'extreme': [
            # 6处断点，每处影响3-4个指标（几乎全部停止监护）
            (180, 300, ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2', 'resp_rate', 'temp']),
            (480, 600, ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2', 'resp_rate', 'temp']),
            (720, 840, ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2', 'resp_rate', 'temp']),
            (960, 1080, ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2', 'resp_rate', 'temp']),
            (1200, 1320, ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2', 'resp_rate', 'temp']),
            (1440, 1560, ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2', 'resp_rate', 'temp']),
        ],
    }

    def __init__(self, patient_id: str, surgery_type: str, anesthesia_type: str):
        self.patient_id = patient_id
        self.surgery_type = surgery_type
        self.anesthesia_type = anesthesia_type
        self.start_time = datetime.now() - timedelta(minutes=35)
        self.duration = 30 * 60  # 30分钟，采样率1Hz

    def _generate_base_values(self) -> Dict[str, float]:
        """生成各监护指标的基础值"""
        base_ranges = {
            'heart_rate': (65, 95),      # 心率 bpm
            'systolic_bp': (100, 140),   # 收缩压 mmHg
            'diastolic_bp': (60, 90),    # 舒张压 mmHg
            'spo2': (96, 100),           # 血氧饱和度 %
            'etco2': (35, 45),           # 呼气末CO2 mmHg
            'resp_rate': (12, 20),       # 呼吸率
            'temp': (36.2, 37.0),        # 体温 °C
        }
        return {k: random.uniform(v[0], v[1]) for k, v in base_ranges.items()}

    def _add_noise(self, value: float, noise_level: float = 0.02) -> float:
        """添加小幅噪声"""
        return value * (1 + random.uniform(-noise_level, noise_level))

    def _is_gap_zone(self, sequence: int, vitals_in_gap: List[str]) -> bool:
        """判断是否在断点区域且该指标受影响"""
        return len(vitals_in_gap) > 0

    def generate(self, scenario: str = 'normal') -> Dict[str, Any]:
        """
        生成监护数据

        Args:
            scenario: 场景类型
                - 'normal': 正常转运，无明显断点
                - 'mild': 轻度断点（1处小断点，1-2个指标）
                - 'moderate': 中度断点（2处断点，各1-2个指标）
                - 'severe': 重度断点（5处断点，每处2-3个指标）
                - 'extreme': 极端（6处断点，每处影响几乎所有指标）
        """
        records = []
        base_values = self._generate_base_values()
        gap_configs = self.GAP_CONFIGS.get(scenario, [])

        # 预计算每个时间点每个指标是否处于断点区域
        # gap_map[sequence] = [vital1, vital2, ...] or [] if none
        gap_map = {}
        for seq in range(self.duration):
            vitals_in_gap = []
            for start, end, vitals in gap_configs:
                if start <= seq <= end:
                    vitals_in_gap.extend(vitals)
            gap_map[seq] = vitals_in_gap

        for i in range(self.duration):
            timestamp = self.start_time + timedelta(seconds=i)
            record = {
                'timestamp': timestamp.isoformat(),
                'patient_id': self.patient_id,
                'surgery_type': self.surgery_type,
                'anesthesia_type': self.anesthesia_type,
                'sequence': i
            }

            vitals_in_gap = gap_map.get(i, [])

            for key, base_val in base_values.items():
                if key in vitals_in_gap:
                    # 断点区域：该指标变为常数（极低噪声，让 detect_flatline 能检测到）
                    record[key] = round(base_val + random.uniform(-0.003, 0.003), 2)
                else:
                    # 正常区域：信号有生理意义的波动
                    if key == 'spo2':
                        record[key] = round(self._add_noise(base_val, 0.01), 2)
                    elif key == 'heart_rate':
                        record[key] = round(self._add_noise(base_val, 0.03), 2)
                    else:
                        record[key] = round(self._add_noise(base_val, 0.02), 2)

            records.append(record)

        return {
            'patient_id': self.patient_id,
            'surgery_type': self.surgery_type,
            'anesthesia_type': self.anesthesia_type,
            'scenario': scenario,
            'start_time': self.start_time.isoformat(),
            'duration_seconds': self.duration,
            'sampling_rate_hz': 1,
            'data_points': len(records),
            'records': records
        }


def generate_surgery_types() -> List[str]:
    """生成手术类型列表"""
    return [
        '腹腔镜胆囊切除术',
        '腹腔镜阑尾切除术',
        '乳腺改良根治术',
        '甲状腺全切除术',
        '结肠癌根治术',
        '胃癌根治术',
        '直肠癌根治术',
        '前列腺癌根治术',
        '子宫全切除术',
        '肺癌根治术'
    ]


def generate_anesthesia_types() -> List[str]:
    """生成麻醉方式列表"""
    return [
        '全凭静脉麻醉（TIVA）',
        '静吸复合麻醉',
        '硬膜外麻醉+全麻复合',
        '全身麻醉+神经阻滞',
        '支气管麻醉'
    ]


def main():
    """批量生成测试数据"""
    scenarios = {
        'P001': 'normal',
        'P002': 'mild',
        'P003': 'moderate',
        'P004': 'severe',
        'P005': 'extreme'
    }

    surgery_types = generate_surgery_types()
    anesthesia_types = generate_anesthesia_types()

    for i, (patient_id, scenario) in enumerate(scenarios.items()):
        simulator = MonitorSimulator(
            patient_id=patient_id,
            surgery_type=surgery_types[i % len(surgery_types)],
            anesthesia_type=anesthesia_types[i % len(anesthesia_types)]
        )

        data = simulator.generate(scenario)

        output_file = f'data/or_signal_{patient_id}.json'
        with open(output_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

        print(f"Generated: {output_file} (scenario: {scenario})")


if __name__ == '__main__':
    main()