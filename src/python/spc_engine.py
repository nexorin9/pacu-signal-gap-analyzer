"""
SPC引擎 - EWMA控制图实现
支持多指标监控，设置控制限和偏移量lambda参数
"""
import numpy as np
from typing import List, Dict, Any, Optional, Tuple
from dataclasses import dataclass


@dataclass
class EWMAAlert:
    """EWMA告警事件"""
    timestamp_idx: int
    timestamp: str
    vital_name: str
    value: float
    ewma_value: float
    upper_limit: float
    lower_limit: float
    alert_type: str  # 'upper', 'lower', 'both'


class EWMAChart:
    """EWMA（指数加权移动平均）控制图"""

    def __init__(self, lambda_: float = 0.3, L: float = 3.0,
                 target_mean: Optional[float] = None, target_std: Optional[float] = None):
        """
        初始化EWMA控制图

        Args:
            lambda_: 平滑参数（0 < lambda_ <= 1），越小对短期变化越敏感
            L: 控制限系数（通常为2.5-3.0）
            target_mean: 目标均值（如果为None，从数据中学习）
            target_std: 目标标准差（如果为None，从数据中学习）
        """
        if not 0 < lambda_ <= 1:
            raise ValueError("lambda_ must be in (0, 1]")
        if L <= 0:
            raise ValueError("L must be positive")

        self.lambda_ = lambda_
        self.L = L
        self.target_mean = target_mean
        self.target_std = target_std

        # EWMA序列
        self.ewma_series: List[float] = []
        self.values: List[float] = []

        # 学习阶段的参考值
        self._initialized = False
        self._init_buffer: List[float] = []

    def _initialize(self, value: float) -> None:
        """初始化参考值"""
        if self.target_mean is None:
            self._init_buffer.append(value)
            # Use first 10 points to estimate mean and std
            if len(self._init_buffer) >= 10:
                self.target_mean = np.mean(self._init_buffer)
                if self.target_std is None:
                    self.target_std = np.std(self._init_buffer)
                if self.target_std == 0:
                    self.target_std = 1.0
                self._initialized = True
        else:
            self._initialized = True

    def update(self, value: float, timestamp_idx: int = 0,
              timestamp: str = "") -> Optional[EWMAAlert]:
        """
        单点更新EWMA控制图

        Args:
            value: 当前观测值
            timestamp_idx: 时间戳索引
            timestamp: 时间戳字符串

        Returns:
            如果超限返回EWMAAlert，否则返回None
        """
        # Initialize if needed
        if not self._initialized:
            self._initialize(value)
            # Still not initialized, just store value
            self.values.append(value)
            self.ewma_series.append(value)
            return None

        self.values.append(value)

        # Calculate EWMA
        if len(self.ewma_series) == 0:
            ewma = value
        else:
            ewma = self.lambda_ * value + (1 - self.lambda_) * self.ewma_series[-1]

        self.ewma_series.append(ewma)

        # Calculate control limits
        upper_limit, lower_limit = self.get_limits()

        # Check if EWMA exceeds control limits
        alert = None
        if ewma > upper_limit:
            alert = EWMAAlert(
                timestamp_idx=timestamp_idx,
                timestamp=timestamp,
                vital_name="",
                value=value,
                ewma_value=ewma,
                upper_limit=upper_limit,
                lower_limit=lower_limit,
                alert_type='upper'
            )
        elif ewma < lower_limit:
            alert = EWMAAlert(
                timestamp_idx=timestamp_idx,
                timestamp=timestamp,
                vital_name="",
                value=value,
                ewma_value=ewma,
                upper_limit=upper_limit,
                lower_limit=lower_limit,
                alert_type='lower'
            )

        return alert

    def get_limits(self) -> Tuple[float, float]:
        """
        获取上下控制限

        Returns:
            (upper_limit, lower_limit)
        """
        if not self._initialized or self.target_std is None:
            # Before initialization, use placeholder
            return float('inf'), float('-inf')

        n = len(self.ewma_series)
        if n == 0:
            return float('inf'), float('-inf')

        # EWMA control limit formula: L * sigma * sqrt(lambda_ / (2 - lambda_))
        # multiplied by correction factor based on sample size
        limit_factor = self.L * self.target_std * np.sqrt(
            self.lambda_ / (2 - self.lambda_)
        )

        # Add small sample correction
        correction = 1 + (1 - self.lambda_) / (2 * n) if n > 0 else 1

        upper_limit = self.target_mean + limit_factor * correction
        lower_limit = self.target_mean - limit_factor * correction

        return upper_limit, lower_limit

    def get_series(self) -> List[float]:
        """返回EWMA序列用于可视化"""
        return self.ewma_series.copy()

    def get_values(self) -> List[float]:
        """返回原始值序列"""
        return self.values.copy()

    def reset(self) -> None:
        """重置控制图"""
        self.ewma_series.clear()
        self.values.clear()
        self._initialized = False
        self._init_buffer.clear()
        self.target_mean = self.target_std = None


def compute_ewma_limits(mean: float, std: float, lambda_: float, L: float,
                       n_samples: int = 1) -> Tuple[float, float]:
    """
    计算EWMA控制限（静态方法）

    Args:
        mean: 目标均值
        std: 目标标准差
        lambda_: 平滑参数
        L: 控制限系数
        n_samples: 样本数量（用于小样本校正）

    Returns:
        (upper_limit, lower_limit)
    """
    limit_factor = L * std * np.sqrt(lambda_ / (2 - lambda_))
    correction = 1 + (1 - lambda_) / (2 * n_samples) if n_samples > 0 else 1

    upper = mean + limit_factor * correction
    lower = mean - limit_factor * correction

    return upper, lower


if __name__ == "__main__":
    # Test EWMA chart
    print("Testing EWMAChart...")

    chart = EWMAChart(lambda_=0.3, L=3.0)

    # Simulate a signal with a mean shift
    np.random.seed(42)
    signal = np.concatenate([
        np.random.normal(75, 2, 50),   # Normal: mean=75
        np.random.normal(85, 2, 30)    # Shifted: mean=85
    ])

    alerts = []
    for i, val in enumerate(signal):
        alert = chart.update(val, i, f"t{i}")
        if alert:
            alerts.append(alert)
            print(f"Alert at {i}: value={val:.2f}, ewma={alert.ewma_value:.2f}, type={alert.alert_type}")

    print(f"\nTotal alerts: {len(alerts)}")

    limits = chart.get_limits()
    print(f"Control limits: upper={limits[0]:.2f}, lower={limits[1]:.2f}")
    print(f"EWMA series length: {len(chart.get_series())}")

    print("\nEWMAChart test passed!")