"""
信号处理层
实现监护信号预处理、变点检测、断点检测与评分
"""
import numpy as np
from typing import List, Dict, Any, Optional, Tuple
from dataclasses import dataclass


@dataclass
class GapPoint:
    """断点信息"""
    index: int
    timestamp: str
    vital_name: str
    severity: float  # 0-10
    description: str
    value_before: float
    value_after: float


@dataclass
class ChangePoint:
    """变点信息"""
    index: int
    timestamp: str
    vital_name: str
    change_type: str  # 'mean_shift', 'trend_change', 'flatline'
    magnitude: float
    confidence: float


class SignalProcessor:
    """信号处理器：预处理、变点检测、断点识别"""

    def __init__(self, window_size: int = 5, threshold_sigma: float = 3.0):
        """
        初始化信号处理器

        Args:
            window_size: 滤波窗口大小（移动平均）
            threshold_sigma: 变点检测阈值（标准差倍数）
        """
        self.window_size = window_size
        self.threshold_sigma = threshold_sigma

    def preprocess(self, signal: np.ndarray) -> np.ndarray:
        """
        信号预处理：去噪 + 缺失值插值

        Args:
            signal: 原始信号数组

        Returns:
            处理后的信号数组
        """
        if len(signal) == 0:
            return signal

        # Fill NaN values with linear interpolation
        signal = self._interpolate_nan(signal)

        # Apply moving average filter for denoising
        denoised = self._moving_average(signal)

        return denoised

    def _interpolate_nan(self, signal: np.ndarray) -> np.ndarray:
        """线性插值填充NaN值"""
        signal = signal.astype(float)
        nan_mask = np.isnan(signal)

        if not np.any(nan_mask):
            return signal

        # Find indices of non-NaN values
        valid_indices = np.where(~nan_mask)[0]
        if len(valid_indices) == 0:
            return signal

        # Interpolate
        invalid_indices = np.where(nan_mask)[0]
        signal[invalid_indices] = np.interp(invalid_indices, valid_indices, signal[valid_indices])

        return signal

    def _moving_average(self, signal: np.ndarray) -> np.ndarray:
        """移动平均滤波去噪"""
        if len(signal) < self.window_size:
            return signal

        kernel = np.ones(self.window_size) / self.window_size
        # Use 'same' mode to keep same length
        smoothed = np.convolve(signal, kernel, mode='same')

        return smoothed

    def detect_mean_shift_cusum(self, signal: np.ndarray, target_mean: float = None,
                                 target_std: float = None) -> List[ChangePoint]:
        """
        CUSUM算法检测均值突变

        Args:
            signal: 输入信号
            target_mean: 目标均值（如果为None，使用信号前半段均值）
            target_std: 目标标准差（如果为None，使用信号前半段标准差）

        Returns:
            变点列表
        """
        if len(signal) < 10:
            return []

        signal = self.preprocess(signal)
        n = len(signal)

        # Auto-detect target mean and std from first half
        if target_mean is None:
            target_mean = np.mean(signal[:n // 2])
        if target_std is None:
            target_std = np.std(signal[:n // 2])

        if target_std == 0:
            target_std = 1.0

        # CUSUM cumulative sum
        cusum_pos = np.zeros(n)  # Positive drift (increase)
        cusum_neg = np.zeros(n)  # Negative drift (decrease)

        k = 0.5 * target_std  # Allowable slack
        h = 5 * target_std  # Decision boundary

        change_points = []

        for i in range(1, n):
            deviation = signal[i] - target_mean

            cusum_pos[i] = max(0, cusum_pos[i - 1] + deviation - k)
            cusum_neg[i] = max(0, cusum_neg[i - 1] - deviation - k)

            # Check if CUSUM exceeds threshold
            if cusum_pos[i] > h or cusum_neg[i] > h:
                change_points.append(ChangePoint(
                    index=i,
                    timestamp="",
                    vital_name="",
                    change_type="mean_shift",
                    magnitude=float(deviation),
                    confidence=float(min(cusum_pos[i], cusum_neg[i]) / h)
                ))

        return change_points

    def detect_page_hinkley(self, signal: np.ndarray, alpha: float = 0.005,
                           threshold: float = 5.0) -> List[ChangePoint]:
        """
        Page-Hinkley算法检测趋势变化

        Args:
            signal: 输入信号
            alpha: 遗忘因子
            threshold: 检测阈值

        Returns:
            变点列表
        """
        if len(signal) < 10:
            return []

        signal = self.preprocess(signal)
        n = len(signal)

        # Use running mean as reference
        mean_estimate = np.mean(signal[:max(1, n // 4)])
        cumulative_sum = 0.0

        change_points = []

        for i in range(1, n):
            deviation = signal[i] - mean_estimate
            cumulative_sum = cumulative_sum + deviation - alpha * cumulative_sum

            if abs(cumulative_sum) > threshold:
                change_points.append(ChangePoint(
                    index=i,
                    timestamp="",
                    vital_name="",
                    change_type="trend_change",
                    magnitude=float(cumulative_sum),
                    confidence=float(abs(cumulative_sum) / threshold)
                ))
                # Reset after detection
                cumulative_sum = 0.0
                mean_estimate = np.mean(signal[i:min(i + n // 4, n)])

        return change_points

    def detect_flatline(self, signal: np.ndarray, min_length: int = 3) -> List[int]:
        """
        检测信号中变成常数（平线）的时间点 - 监护仪断电或停止监护的标志

        Args:
            signal: 输入信号
            min_length: 平线最小持续长度

        Returns:
            平线开始位置列表
        """
        if len(signal) < min_length:
            return []

        signal = self.preprocess(signal)
        flatline_starts = []

        # Calculate first-order difference
        diff = np.abs(np.diff(signal))

        # Find points where signal becomes constant (diff near 0)
        constant_threshold = 0.01  # Consider values within this range as constant

        i = 0
        while i < len(diff) - min_length:
            if np.all(diff[i:i + min_length] < constant_threshold):
                flatline_starts.append(i)
                i += min_length
            else:
                i += 1

        return flatline_starts

    def gap_detection(self, signal: np.ndarray, timestamps: List[str],
                     vital_name: str = "unknown") -> List[GapPoint]:
        """
        综合检测监护趋势突然变为常数的时间点（信息断点）

        Args:
            signal: 生命体征信号数组
            timestamps: 对应时间戳列表
            vital_name: 体征名称

        Returns:
            断点列表
        """
        if len(signal) < 10:
            return []

        signal = np.array(signal, dtype=float)
        gap_points = []

        # Detect flatlines (监护仪断开/停止趋势)
        flatline_starts = self.detect_flatline(signal)

        for start_idx in flatline_starts:
            # Analyze the signal before and after the flatline
            window_before = max(0, start_idx - 10)
            window_after = min(len(signal), start_idx + 5)

            values_before = signal[window_before:start_idx]
            values_after = signal[start_idx:window_after]

            # Skip if not a real gap (e.g., stable signal naturally)
            # Require: before has meaningful variation, after is nearly constant
            if len(values_before) > 3 and len(values_after) > 2:
                std_before = np.std(values_before)
                std_after = np.std(values_after)

                # Real gap: signal was varying before, becomes constant after
                # std_before > 0.1 ensures physiological variation existed
                # std_after < 0.02 ensures true flatline (not natural stability)
                if std_before > 0.1 and std_after < 0.02:
                    severity = self.gap_score(signal, start_idx)

                    gap_points.append(GapPoint(
                        index=start_idx,
                        timestamp=timestamps[start_idx] if start_idx < len(timestamps) else "",
                        vital_name=vital_name,
                        severity=severity,
                        description=self._describe_gap(severity, vital_name, start_idx),
                        value_before=float(np.mean(values_before)),
                        value_after=float(values_after[0])
                    ))

        return gap_points

    def gap_score(self, signal: np.ndarray, gap_index: int) -> float:
        """
        量化断点的严重程度（0-10分）

        评分依据：
        1. 断点前信号的变化幅度（波动越大，信息量越高）
        2. 断点后信号的持续时间（越长越严重）
        3. 断点位置（越接近PACU转运时刻越严重）

        Args:
            signal: 信号数组
            gap_index: 断点位置

        Returns:
            严重程度评分（0-10）
        """
        if gap_index >= len(signal) - 1:
            return 0.0

        # Component 1: Signal variance before gap (information content)
        window_before = max(0, gap_index - 30)
        signal_before = signal[window_before:gap_index]

        if len(signal_before) > 3:
            std_before = np.std(signal_before)
            # Scale: std of 1.0 = severity 1.5
            variance_score = min(4.5, std_before * 1.5)
        else:
            variance_score = 0.0

        # Component 2: Duration of flatline after gap
        flatline_length = 0
        for i in range(gap_index, len(signal)):
            if i + 1 < len(signal):
                if abs(signal[i] - signal[i + 1]) < 0.02:
                    flatline_length += 1
                else:
                    break
            else:
                flatline_length += 1

        # Scale: longer flatline = more severe
        # 30s flatline = 1.5, 60s = 3.0, capped at 4.5
        duration_score = min(4.5, flatline_length * 0.05)

        # Component 3: Position penalty (gaps near transfer time are more severe)
        relative_position = gap_index / len(signal)
        if 0.85 < relative_position < 0.98:
            position_score = 1.0
        elif 0.7 < relative_position < 0.85:
            position_score = 0.7
        elif 0.5 < relative_position < 0.7:
            position_score = 0.4
        else:
            position_score = 0.2

        total_score = variance_score + duration_score + position_score
        return min(10.0, max(0.0, total_score))

    def _describe_gap(self, severity: float, vital_name: str, index: int) -> str:
        """生成断点描述"""
        if severity < 2:
            level = "轻微"
        elif severity < 4:
            level = "轻度"
        elif severity < 6:
            level = "中度"
        elif severity < 8:
            level = "重度"
        else:
            level = "极端"

        vital_descriptions = {
            "heart_rate": "心率",
            "systolic_bp": "收缩压",
            "diastolic_bp": "舒张压",
            "spo2": "血氧饱和度",
            "etco2": "呼气末二氧化碳",
            "resp_rate": "呼吸频率",
            "temp": "体温"
        }

        vital_cn = vital_descriptions.get(vital_name, vital_name)

        return f"【{level}】{vital_cn}监护趋势在转运时中断，信息断点"


def analyze_vital_gaps(records: List[Dict[str, Any]], vital_name: str) -> List[GapPoint]:
    """
    便捷函数：分析单个生命体征的断点

    Args:
        records: 监护记录列表
        vital_name: 体征名称

    Returns:
        断点列表
    """
    processor = SignalProcessor()

    # Extract signal and timestamps
    signal = [r.get(vital_name) for r in records if vital_name in r]
    timestamps = [r.get('timestamp', '') for r in records if vital_name in r]

    if len(signal) == 0:
        return []

    return processor.gap_detection(np.array(signal), timestamps, vital_name)


if __name__ == "__main__":
    # Simple test
    print("SignalProcessor module loaded successfully")

    # Create test signal with a gap (normal -> flatline)
    test_signal = np.concatenate([
        np.random.normal(75, 2, 50),  # Normal heart rate
        np.ones(20) * 75.5  # Flatline (gap)
    ])

    processor = SignalProcessor()
    gaps = processor.gap_detection(test_signal, ["2026-04-13T10:00:00"] * len(test_signal), "heart_rate")

    print(f"Detected {len(gaps)} gap(s)")
    for gap in gaps:
        print(f"  Gap at index {gap.index}: severity={gap.severity:.2f}, {gap.description}")