"""Belt-and-braces for the import-linter contract: domain stays pure."""

import pathlib
import re

DOMAIN = pathlib.Path(__file__).resolve().parents[2] / "apps" / "core" / "domain"


def test_domain_has_no_framework_imports():
    for f in DOMAIN.glob("*.py"):
        assert not re.search(r"^\s*(from|import)\s+(django|ninja)\b", f.read_text(), re.M), f
