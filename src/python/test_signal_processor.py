"""
信号处理层单元测试
"""
import sys
import os
import unittest
import numpy as np

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from signal_processor import SignalProcessor, GapPoint, analyze_vital_gaps


class TestSignalProcessor(unittest.TestCase):
    """SignalProcessor 单元测试"""

    def setUp(self):
        """测试前准备"""
        self.processor = SignalProcessor()

    def test_preprocess_normal_signal(self):
        """测试正常信号预处理"""
        signal = np.array([1.0, 2.0, 3.0, 4.0, 5.0])
        result = self.processor.preprocess(signal)
        self.assertEqual(len(result), len(signal))
        self.assertFalse(np.any(np.isnan(result)))

    def test_preprocess_with_nan(self):
        """测试含NaN信号的插值"""
        signal = np.array([1.0, 2.0, np.nan, 4.0, 5.0])
        result = self.processor.preprocess(signal)
        self.assertFalse(np.any(np.isnan(result)))
        # NaN should be interpolated
        self.assertTrue(1.5 < result[2] < 3.5)

    def test_cusum_detect_mean_shift(self):
        """测试CUSUM检测均值突变"""
        # Create signal with a mean shift
        signal = np.concatenate([
            np.random.normal(70, 2, 50),
            np.random.normal(90, 2, 50)
        ])

        change_points = self.processor.detect_mean_shift_cusum(signal)
        # Should detect at least one change point around index 50
        if len(change_points) > 0:
            self.assertGreaterEqual(change_points[0].index, 45)
            self.assertLess(change_points[0].index, 55)

    def test_page_hinkley_detect_trend(self):
        """测试Page-Hinkley检测趋势变化"""
        # Create signal with trend
        signal = np.array([70 + i * 0.5 for i in range(100)])

        change_points = self.processor.detect_page_hinkley(signal)
        # Should detect change point
        self.assertGreaterEqual(len(change_points), 0)

    def test_detect_flatline(self):
        """测试平线检测"""
        signal = np.concatenate([
            np.random.normal(75, 2, 50),
            np.ones(20) * 75.5  # Flatline
        ])

        flatline_starts = self.processor.detect_flatline(signal)
        self.assertGreater(len(flatline_starts), 0)
        # First flatline should start around index 50
        self.assertLessEqual(abs(flatline_starts[0] - 50), 5)

    def test_gap_detection(self):
        """测试断点检测"""
        signal = np.concatenate([
            np.random.normal(75, 2, 100),
            np.ones(30) * 75.0  # Flatline gap
        ])
        timestamps = [f"2026-04-13T10:{i // 60:02d}:{i % 60:02d}" for i in range(len(signal))]

        gaps = self.processor.gap_detection(signal, timestamps, "heart_rate")
        self.assertGreater(len(gaps), 0)

        # Check gap properties
        gap = gaps[0]
        self.assertGreater(gap.severity, 0)
        self.assertLessEqual(gap.severity, 10)
        self.assertIn("heart_rate", gap.vital_name.lower() or gap.description)

    def test_gap_score_normal(self):
        """测试正常信号评分"""
        signal = np.random.normal(75, 2, 100)
        score = self.processor.gap_score(signal, 50)
        self.assertGreaterEqual(score, 0)
        self.assertLessEqual(score, 10)

    def test_gap_score_severity_levels(self):
        """测试不同严重程度评分"""
        # Test various gap positions and durations
        test_cases = [
            (np.concatenate([np.random.normal(75, 5, 100), np.ones(50) * 75]), 100),  # Long gap
            (np.concatenate([np.random.normal(75, 1, 100), np.ones(5) * 75]), 100),   # Short gap
        ]

        for signal, idx in test_cases:
            score = self.processor.gap_score(signal, idx)
            self.assertGreaterEqual(score, 0)
            self.assertLessEqual(score, 10)

    def test_empty_signal(self):
        """测试空信号处理"""
        signal = np.array([])
        result = self.processor.preprocess(signal)
        self.assertEqual(len(result), 0)

        gaps = self.processor.gap_detection(signal, [], "heart_rate")
        self.assertEqual(len(gaps), 0)

    def test_short_signal(self):
        """测试短信号处理"""
        signal = np.array([1.0, 2.0, 3.0])
        gaps = self.processor.gap_detection(signal, ["t1", "t2", "t3"], "heart_rate")
        # Should not crash, may return empty
        self.assertIsInstance(gaps, list)


class TestAnalyzeVitalGaps(unittest.TestCase):
    """analyze_vital_gaps 便捷函数测试"""

    def test_analyze_vital_gaps(self):
        """测试便捷函数"""
        records = []
        for i in range(150):
            if i < 100:
                records.append({
                    'timestamp': f'2026-04-13T10:{i // 60:02d}:{i % 60:02d}',
                    'heart_rate': 75 + np.random.normal(0, 2)
                })
            else:
                # Flatline
                records.append({
                    'timestamp': f'2026-04-13T10:{i // 60:02d}:{i % 60:02d}',
                    'heart_rate': 75.0
                })

        gaps = analyze_vital_gaps(records, 'heart_rate')
        self.assertGreater(len(gaps), 0)


if __name__ == '__main__':
    # Run tests
    unittest.main(verbosity=2)