# Modified by PaperShelf on 2026-12-28 for portable configuration directory.
# Upstream: https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/blob/v2.10.2/pdf2zh_next/const.py
# AGPL v3.0. See LICENSE and NOTICE.md for attribution.
__version__ = "2.10.2"
__major_version__ = "2"
__config_file_version__ = "3"

from pathlib import Path

# Constants for configuration paths
DEFAULT_CONFIG_DIR = Path(__file__).resolve().parents[2] / "data" / "config"
DEFAULT_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
DEFAULT_CONFIG_FILE = DEFAULT_CONFIG_DIR / f"config.v{__config_file_version__}.toml"
WRITE_TEMP_CONFIG_FILE = (
    DEFAULT_CONFIG_DIR / f"config.v{__config_file_version__}.temp.toml"
)
VERSION_DEFAULT_CONFIG_DIR = DEFAULT_CONFIG_DIR / "default"
VERSION_DEFAULT_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
VERSION_DEFAULT_CONFIG_FILE = VERSION_DEFAULT_CONFIG_DIR / f"{__version__}.toml"
