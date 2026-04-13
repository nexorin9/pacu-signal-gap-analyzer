"""
数据完整性校验模块
验证数据字段的完整性和有效性
"""
from typing import List, Dict, Any, Tuple, Optional
from models import PatientMonitorRecord, PACURecord


class ValidationResult:
    """校验结果"""

    def __init__(self):
        self.is_valid: bool = True
        self.errors: List[str] = []
        self.warnings: List[str] = []

    def add_error(self, message: str):
        """添加错误信息"""
        self.errors.append(message)
        self.is_valid = False

    def add_warning(self, message: str):
        """添加警告信息"""
        self.warnings.append(message)

    def __str__(self) -> str:
        lines = []
        if self.errors:
            lines.append(f"ERRORS ({len(self.errors)}):")
            for e in self.errors:
                lines.append(f"  - {e}")
        if self.warnings:
            lines.append(f"WARNINGS ({len(self.warnings)}):")
            for w in self.warnings:
                lines.append(f"  - {w}")
        if not self.errors and not self.warnings:
            lines.append("Validation passed")
        return "\n".join(lines)


def validate_monitor_record(record: PatientMonitorRecord) -> ValidationResult:
    """
    校验手术室监护记录

    Args:
        record: PatientMonitorRecord 对象

    Returns:
        ValidationResult 校验结果
    """
    result = ValidationResult()

    # Check required fields
    if not record.patient_id:
        result.add_error("Missing patient_id")

    if not record.surgery_type:
        result.add_error("Missing surgery_type")

    if not record.anesthesia_type:
        result.add_error("Missing anesthesia_type")

    if record.start_time is None:
        result.add_error("Missing start_time")

    # Check records array
    if not record.records:
        result.add_error("No records found")
        return result

    # Check record count
    expected_count = record.data_points
    actual_count = len(record.records)
    if actual_count != expected_count:
        result.add_warning(
            f"Record count mismatch: expected {expected_count}, got {actual_count}"
        )

    # Check vital sign fields in records
    required_vitals = ['heart_rate', 'systolic_bp', 'diastolic_bp', 'spo2', 'etco2']
    sample_record = record.records[0]

    for vital in required_vitals:
        if vital not in sample_record:
            result.add_error(f"Missing required vital sign: {vital}")

    # Check for missing values in records
    missing_count = 0
    for i, rec in enumerate(record.records):
        for vital in required_vitals:
            if vital not in rec or rec[vital] is None:
                missing_count += 1

    if missing_count > 0:
        result.add_warning(f"Found {missing_count} missing vital sign values")

    # Check timestamp continuity
    timestamps = [rec.get('timestamp') for rec in record.records if 'timestamp' in rec]
    if len(timestamps) > 1:
        # Check if timestamps are monotonically increasing
        for i in range(1, len(timestamps)):
            if timestamps[i] <= timestamps[i-1]:
                result.add_warning(
                    f"Timestamp not monotonically increasing at index {i}"
                )
                break

    return result


def validate_pacu_record(record: PACURecord) -> ValidationResult:
    """
    校验 PACU 护理记录

    Args:
        record: PACURecord 对象

    Returns:
        ValidationResult 校验结果
    """
    result = ValidationResult()

    # Check required fields
    if not record.patient_id:
        result.add_error("Missing patient_id")

    if record.pacu_admission_time is None:
        result.add_error("Missing pacu_admission_time")

    # Check admission assessment
    if record.admission_assessment is None:
        result.add_error("Missing admission_assessment")
        return result

    assessment = record.admission_assessment

    # Check critical values
    cv = assessment.critical_values
    if cv is None:
        result.add_error("Missing critical_values")
    else:
        # Check for reasonable ranges
        if cv.heart_rate < 0 or cv.heart_rate > 300:
            result.add_warning(f"Unreasonable heart_rate: {cv.heart_rate}")

        if cv.systolic_bp < 0 or cv.systolic_bp > 300:
            result.add_warning(f"Unreasonable systolic_bp: {cv.systolic_bp}")

        if cv.diastolic_bp < 0 or cv.diastolic_bp > 200:
            result.add_warning(f"Unreasonable diastolic_bp: {cv.diastolic_bp}")

        if cv.spo2 < 0 or cv.spo2 > 100:
            result.add_warning(f"Unreasonable spo2: {cv.spo2}")

    # Check pain score range
    if assessment.pain_score < 0 or assessment.pain_score > 10:
        result.add_warning(f"Unreasonable pain_score: {assessment.pain_score}")

    # Check consciousness
    valid_consciousness = ['清醒', '嗜睡', '模糊', '昏迷', '未知']
    if assessment.consciousness not in valid_consciousness:
        result.add_warning(
            f"Unknown consciousness level: {assessment.consciousness}"
        )

    return result


def validate_data_integrity(
    monitor_record: Optional[PatientMonitorRecord],
    pacu_record: Optional[PACURecord]
) -> ValidationResult:
    """
    校验监护记录和PACU记录的数据一致性

    Args:
        monitor_record: 手术室监护记录
        pacu_record: PACU护理记录

    Returns:
        ValidationResult 校验结果
    """
    result = ValidationResult()

    if monitor_record is None and pacu_record is None:
        result.add_error("Both records are missing")
        return result

    if monitor_record is not None and pacu_record is not None:
        # Check patient ID match
        if monitor_record.patient_id != pacu_record.patient_id:
            result.add_error(
                f"Patient ID mismatch: monitor={monitor_record.patient_id}, "
                f"pacu={pacu_record.patient_id}"
            )

        # Check scenario match
        if monitor_record.scenario != pacu_record.scenario:
            result.add_warning(
                f"Scenario mismatch: monitor={monitor_record.scenario}, "
                f"pacu={pacu_record.scenario}"
            )

    return result
