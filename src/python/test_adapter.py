"""
数据适配层测试脚本
"""
import sys
import os

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from models import PatientMonitorRecord, PACURecord
from json_adapter import JSONDataAdapter
from validator import validate_monitor_record, validate_pacu_record, validate_data_integrity


def test_load_patient_data():
    """测试加载患者数据"""
    adapter = JSONDataAdapter()

    # Test loading all patients
    patients = adapter.list_patients()
    print(f"[INFO] Found {len(patients)} patients: {patients}")

    assert len(patients) > 0, "Should have at least one patient"

    # Test loading each patient
    for patient_id in patients:
        print(f"\n[TEST] Loading patient: {patient_id}")

        # Load patient data
        patient_data = adapter.load_patient_data(patient_id)
        assert patient_data is not None, f"Failed to load data for {patient_id}"
        assert patient_data.patient_id == patient_id

        print(f"  - Monitor record: {'Yes' if patient_data.has_monitor_data() else 'No'}")
        print(f"  - PACU record: {'Yes' if patient_data.has_pacu_data() else 'No'}")

        # Validate monitor record
        if patient_data.monitor_record:
            result = validate_monitor_record(patient_data.monitor_record)
            print(f"  - Monitor validation: {'PASS' if result.is_valid else 'FAIL'}")
            if result.warnings:
                for w in result.warnings[:3]:
                    print(f"    Warning: {w}")

        # Validate PACU record
        if patient_data.pacu_record:
            result = validate_pacu_record(patient_data.pacu_record)
            print(f"  - PACU validation: {'PASS' if result.is_valid else 'FAIL'}")
            if result.warnings:
                for w in result.warnings[:3]:
                    print(f"    Warning: {w}")

        # Validate data integrity
        result = validate_data_integrity(
            patient_data.monitor_record,
            patient_data.pacu_record
        )
        print(f"  - Integrity: {'PASS' if result.is_valid else 'FAIL'}")

    print("\n[SUCCESS] All tests passed!")


def test_vital_series():
    """测试获取生命体征序列"""
    adapter = JSONDataAdapter()

    patient_id = adapter.list_patients()[0]
    patient_data = adapter.load_patient_data(patient_id)

    if patient_data and patient_data.monitor_record:
        record = patient_data.monitor_record

        # Test getting vital series
        hr_series = record.get_vital_series('heart_rate')
        print(f"\n[INFO] Heart rate series length: {len(hr_series)}")
        assert len(hr_series) == record.data_points

        # Test timestamps
        timestamps = record.get_timestamps()
        print(f"[INFO] Timestamps length: {len(timestamps)}")
        assert len(timestamps) == record.data_points

        print("[SUCCESS] Vital series test passed!")


if __name__ == '__main__':
    print("=" * 50)
    print("Testing Data Adapter Layer")
    print("=" * 50)

    test_load_patient_data()
    test_vital_series()

    print("\n[ALL TESTS PASSED]")
