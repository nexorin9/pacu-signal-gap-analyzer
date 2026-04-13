"""
数据模型定义模块
定义 PatientMonitorRecord 和 PACURecord 数据类
"""
from dataclasses import dataclass, field
from typing import List, Optional, Dict, Any
from datetime import datetime


def _parse_datetime(dt_str: str) -> datetime:
    """Parse datetime string, handling Z suffix for UTC"""
    if dt_str.endswith('Z'):
        dt_str = dt_str[:-1] + '+00:00'
    return datetime.fromisoformat(dt_str)


@dataclass
class VitalSign:
    """生命体征数据"""
    heart_rate: float
    systolic_bp: float
    diastolic_bp: float
    spo2: float
    etco2: float
    resp_rate: float
    temp: float
    timestamp: datetime


@dataclass
class PatientMonitorRecord:
    """手术室监护记录数据模型"""
    patient_id: str
    surgery_type: str
    anesthesia_type: str
    scenario: str
    start_time: datetime
    duration_seconds: int
    sampling_rate_hz: int
    data_points: int
    records: List[Dict[str, Any]] = field(default_factory=list)

    @property
    def end_time(self) -> datetime:
        """计算结束时间"""
        return self.start_time

    def get_vital_series(self, vital_name: str) -> List[float]:
        """获取指定生命体征的时间序列"""
        return [r.get(vital_name) for r in self.records if vital_name in r]

    def get_timestamps(self) -> List[datetime]:
        """获取时间戳序列"""
        return [_parse_datetime(r['timestamp']) for r in self.records if 'timestamp' in r]


@dataclass
class AirwayAssessment:
    """气道评估"""
    type: str
    position: str
    secretion: str
    异常描述: str = ""


@dataclass
class SkinAssessment:
    """皮肤评估"""
    color: str
    temperature: str
    integrity: str
    异常描述: str = ""


@dataclass
class IVAccess:
    """静脉通路"""
    位置: str
    类型: str
    通畅度: str
    液体: str


@dataclass
class Drain:
    """引流管"""
    类型: str
    位置: str
    通畅度: str
    引流量: float


@dataclass
class CriticalValues:
    """关键体征值"""
    heart_rate: float
    systolic_bp: float
    diastolic_bp: float
    spo2: float
    resp_rate: float
    temp: float
    etco2: float


@dataclass
class AdmissionAssessment:
    """入室评估"""
    pain_score: int
    critical_values: CriticalValues
    consciousness: str
    airway: AirwayAssessment
    skin: SkinAssessment
    iv_access: List[IVAccess]
    drains: List[Drain]


@dataclass
class PACURecord:
    """PACU护理记录数据模型"""
    patient_id: str
    pacu_admission_time: datetime
    scenario: str
    admission_assessment: AdmissionAssessment

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> 'PACURecord':
        """从字典创建 PACURecord 实例"""
        # Parse datetime
        admission_time = _parse_datetime(data['pacu_admission_time'])

        # Parse critical values
        cv_data = data['admission_assessment']['critical_values']
        critical_values = CriticalValues(
            heart_rate=cv_data['heart_rate'],
            systolic_bp=cv_data['systolic_bp'],
            diastolic_bp=cv_data['diastolic_bp'],
            spo2=cv_data['spo2'],
            resp_rate=cv_data['resp_rate'],
            temp=cv_data['temp'],
            etco2=cv_data.get('etco2', cv_data.get('etCO2', 40.0))
        )

        # Parse airway
        airway_data = data['admission_assessment']['airway']
        airway = AirwayAssessment(
            type=airway_data['type'],
            position=airway_data['position'],
            secretion=airway_data['secretion'],
            异常描述=airway_data.get('异常描述', '')
        )

        # Parse skin
        skin_data = data['admission_assessment']['skin']
        skin = SkinAssessment(
            color=skin_data['color'],
            temperature=skin_data['temperature'],
            integrity=skin_data['integrity'],
            异常描述=skin_data.get('异常描述', '')
        )

        # Parse IV access
        iv_access = [
            IVAccess(
                位置=iv['位置'],
                类型=iv['类型'],
                通畅度=iv['通畅度'],
                液体=iv['液体']
            )
            for iv in data['admission_assessment'].get('iv_access', [])
        ]

        # Parse drains
        drains = [
            Drain(
                类型=d['类型'],
                位置=d['位置'],
                通畅度=d['通畅度'],
                引流量=d['引流量']
            )
            for d in data['admission_assessment'].get('drains', [])
        ]

        # Create assessment
        assessment = AdmissionAssessment(
            pain_score=data['admission_assessment']['pain_score'],
            critical_values=critical_values,
            consciousness=data['admission_assessment']['consciousness'],
            airway=airway,
            skin=skin,
            iv_access=iv_access,
            drains=drains
        )

        return cls(
            patient_id=data['patient_id'],
            pacu_admission_time=admission_time,
            scenario=data['scenario'],
            admission_assessment=assessment
        )


@dataclass
class PatientData:
    """患者完整数据（包含手术室监护和PACU记录）"""
    patient_id: str
    monitor_record: Optional[PatientMonitorRecord] = None
    pacu_record: Optional[PACURecord] = None

    def has_monitor_data(self) -> bool:
        return self.monitor_record is not None

    def has_pacu_data(self) -> bool:
        return self.pacu_record is not None
