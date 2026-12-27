"""Live host hardware detection without fabricating GPU capabilities."""

from __future__ import annotations

import importlib.util
import os
import platform
from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class HardwareProfile:
    platform: str
    python_version: str
    cpu_count: int
    torch_installed: bool
    cuda_available: bool
    mps_available: bool
    recommended_device: str
    gpu_devices: tuple[dict[str, Any], ...]

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["gpu_devices"] = list(self.gpu_devices)
        return data


def detect_hardware() -> HardwareProfile:
    """Inspect available CPU/GPU compute using stdlib and optional PyTorch."""
    cpu_count = os.cpu_count() or 1
    torch_installed = importlib.util.find_spec("torch") is not None
    cuda_available = False
    mps_available = False
    gpu_devices: list[dict[str, Any]] = []

    if torch_installed:
        try:
            import torch

            cuda_available = bool(torch.cuda.is_available())
            if cuda_available:
                for idx in range(torch.cuda.device_count()):
                    props = torch.cuda.get_device_properties(idx)
                    gpu_devices.append(
                        {
                            "index": idx,
                            "name": props.name,
                            "total_memory_gb": round(props.total_memory / (1024**3), 2),
                        }
                    )
            mps_backend = getattr(torch.backends, "mps", None)
            if mps_backend is not None and mps_backend.is_available():
                mps_available = True
        except Exception:
            cuda_available = False
            mps_available = False

    if cuda_available:
        recommended = "cuda"
    elif mps_available:
        recommended = "mps"
    else:
        recommended = "cpu"

    return HardwareProfile(
        platform=platform.platform(),
        python_version=platform.python_version(),
        cpu_count=cpu_count,
        torch_installed=torch_installed,
        cuda_available=cuda_available,
        mps_available=mps_available,
        recommended_device=recommended,
        gpu_devices=tuple(gpu_devices),
    )
