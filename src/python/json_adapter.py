"""
JSON 格式数据适配器实现
从 JSON 文件加载患者数据
"""
import json
import os
from typing import List, Optional, Dict, Any
from datetime import datetime

from data_adapter import DataAdapter
from models import PatientMonitorRecord, PACURecord, PatientData


class JSONDataAdapter(DataAdapter):
    """JSON 格式数据适配器"""

    def __init__(self, data_dir: str = None):
        """
        初始化数据适配器

        Args:
            data_dir: 数据目录路径，默认为 src/python/../../data
        """
        if data_dir is None:
            # Resolve to data/ directory relative to project root
            current_dir = os.path.dirname(os.path.abspath(__file__))
            project_root = os.path.dirname(os.path.dirname(current_dir))
            data_dir = os.path.join(project_root, 'data')

        self.data_dir = data_dir
        self.results_dir = os.path.join(self.data_dir, 'output')

        # Ensure output directory exists
        os.makedirs(self.results_dir, exist_ok=True)

    def _get_monitor_file(self, patient_id: str) -> str:
        """获取监护数据文件路径"""
        return os.path.join(self.data_dir, f'or_signal_{patient_id}.json')

    def _get_pacu_file(self, patient_id: str) -> str:
        """获取PACU记录文件路径"""
        return os.path.join(self.data_dir, f'pacu_record_{patient_id}.json')

    def _get_result_file(self, patient_id: str) -> str:
        """获取分析结果文件路径"""
        return os.path.join(self.results_dir, f'{patient_id}_analysis.json')

    def load_monitor_record(self, patient_id: str) -> Optional[PatientMonitorRecord]:
        """
        加载指定患者的手术室监护记录

        Args:
            patient_id: 患者ID

        Returns:
            PatientMonitorRecord 对象，加载失败返回 None
        """
        file_path = self._get_monitor_file(patient_id)

        if not os.path.exists(file_path):
            print(f"[WARN] Monitor file not found: {file_path}")
            return None

        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                data = json.load(f)

            # Parse start_time as datetime - handle Z suffix for UTC
            start_time_str = data['start_time']
            if start_time_str.endswith('Z'):
                start_time_str = start_time_str[:-1] + '+00:00'
            start_time = datetime.fromisoformat(start_time_str)

            return PatientMonitorRecord(
                patient_id=data['patient_id'],
                surgery_type=data['surgery_type'],
                anesthesia_type=data['anesthesia_type'],
                scenario=data['scenario'],
                start_time=start_time,
                duration_seconds=data['duration_seconds'],
                sampling_rate_hz=data['sampling_rate_hz'],
                data_points=data['data_points'],
                records=data.get('records', [])
            )
        except Exception as e:
            print(f"[ERROR] Failed to load monitor record for {patient_id}: {e}")
            return None

    def load_pacu_record(self, patient_id: str) -> Optional[PACURecord]:
        """
        加载指定患者的PACU护理记录

        Args:
            patient_id: 患者ID

        Returns:
            PACURecord 对象，加载失败返回 None
        """
        file_path = self._get_pacu_file(patient_id)

        if not os.path.exists(file_path):
            print(f"[WARN] PACU record file not found: {file_path}")
            return None

        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                data = json.load(f)

            return PACURecord.from_dict(data)
        except Exception as e:
            print(f"[ERROR] Failed to load PACU record for {patient_id}: {e}")
            return None

    def load_patient_data(self, patient_id: str) -> Optional[PatientData]:
        """
        加载患者完整数据（监护记录+PACU记录）

        Args:
            patient_id: 患者ID

        Returns:
            PatientData 对象，任一数据加载失败返回部分数据
        """
        monitor_record = self.load_monitor_record(patient_id)
        pacu_record = self.load_pacu_record(patient_id)

        if monitor_record is None and pacu_record is None:
            print(f"[WARN] No data found for patient: {patient_id}")
            return None

        return PatientData(
            patient_id=patient_id,
            monitor_record=monitor_record,
            pacu_record=pacu_record
        )

    def list_patients(self) -> List[str]:
        """
        列出所有可用患者ID

        Returns:
            患者ID列表
        """
        patients = set()

        # Scan for or_signal_*.json files
        if os.path.exists(self.data_dir):
            for filename in os.listdir(self.data_dir):
                if filename.startswith('or_signal_') and filename.endswith('.json'):
                    # Extract patient ID (e.g., or_signal_P001.json -> P001)
                    patient_id = filename[len('or_signal_'):-len('.json')]
                    patients.add(patient_id)

        return sorted(list(patients))

    def save_analysis_result(self, patient_id: str, result: Dict[str, Any]) -> bool:
        """
        保存分析结果到 JSON 文件

        Args:
            patient_id: 患者ID
            result: 分析结果字典

        Returns:
            保存成功返回 True
        """
        file_path = self._get_result_file(patient_id)

        try:
            with open(file_path, 'w', encoding='utf-8') as f:
                json.dump(result, f, ensure_ascii=False, indent=2)
            return True
        except Exception as e:
            print(f"[ERROR] Failed to save analysis result for {patient_id}: {e}")
            return False

    def load_analysis_result(self, patient_id: str) -> Optional[Dict[str, Any]]:
        """
        加载分析结果

        Args:
            patient_id: 患者ID

        Returns:
            分析结果字典，加载失败返回 None
        """
        file_path = self._get_result_file(patient_id)

        if not os.path.exists(file_path):
            return None

        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"[ERROR] Failed to load analysis result for {patient_id}: {e}")
            return None
