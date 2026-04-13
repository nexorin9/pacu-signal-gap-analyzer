"""
数据适配器基类
定义 DataAdapter 抽象接口
"""
from abc import ABC, abstractmethod
from typing import List, Optional
from models import PatientMonitorRecord, PACURecord, PatientData


class DataAdapter(ABC):
    """数据适配器抽象基类"""

    @abstractmethod
    def load_monitor_record(self, patient_id: str) -> Optional[PatientMonitorRecord]:
        """加载指定患者的手术室监护记录"""
        pass

    @abstractmethod
    def load_pacu_record(self, patient_id: str) -> Optional[PACURecord]:
        """加载指定患者的PACU护理记录"""
        pass

    @abstractmethod
    def load_patient_data(self, patient_id: str) -> Optional[PatientData]:
        """加载患者完整数据（监护记录+PACU记录）"""
        pass

    @abstractmethod
    def list_patients(self) -> List[str]:
        """列出所有可用患者ID"""
        pass

    @abstractmethod
    def save_analysis_result(self, patient_id: str, result: dict) -> bool:
        """保存分析结果"""
        pass

    @abstractmethod
    def load_analysis_result(self, patient_id: str) -> Optional[dict]:
        """加载分析结果"""
        pass
