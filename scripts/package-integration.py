"""Build the HACS release archive from the checked integration, excluding local caches."""

import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
component = root / "custom_components" / "soccer_live_hub"
version = json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]
manifest = json.loads((component / "manifest.json").read_text(encoding="utf-8"))
if manifest["version"] != version:
    raise ValueError("Manifest version differs from card")
bundle = "soccer-live-hub.bundle.js"
if (component / "www" / bundle).read_bytes() != (root / "dist" / bundle).read_bytes():
    raise ValueError("Build the matching card first")
target = root / "soccer_live_hub.zip"
with ZipFile(target, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for source in sorted(component.rglob("*")):
        if source.is_file() and (
            source.suffix in {".js", ".json", ".py", ".yaml", ".md", ".png"}
            or source.name == "LICENSE"
        ):
            archive.write(source, source.relative_to(component).as_posix())
with ZipFile(target) as archive:
    required = {
        "manifest.json",
        "__init__.py",
        "card.py",
        "config_flow.py",
        "sensor.py",
        "services.yaml",
        "brand/icon.png",
        "translations/en.json",
        "translations/pt.json",
        "www/" + bundle,
    }
    if not required.issubset(archive.namelist()) or archive.testzip():
        raise ValueError("Incomplete or corrupt release")
    print(f"{target.name} v{version}, {len(archive.namelist())} files")
