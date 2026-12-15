#!/usr/bin/env python3
"""Build the patch reproducibly with JDK 17; --install preserves the original JAR."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
VERSION = "0.2.11"
BASE_NAME = "kxtest-0.2.7.jar"
BASE_SHA256 = "667ffc0d6f4fefef066e6078e4b8f66200ad847d82a2fce0925c771a568ab5e6"
MIXIN_SHA256 = "ca15a907e4d1f6b38cefed51d7df96a83347dcfb0bc8ced53111519e991d887d"
MIXIN_URL = "https://maven.minecraftforge.net/org/spongepowered/mixin/0.8.5/mixin-0.8.5.jar"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def java_tool(name):
    java_home = os.environ.get("JAVA_HOME")
    candidates = ([Path(java_home) / "bin" / name] if java_home else [])
    candidates += [Path("/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home/bin") / name]
    located = shutil.which(name)
    if located:
        candidates.append(Path(located))
    for path in candidates:
        if path.is_file():
            return str(path)
    raise RuntimeError("Install JDK 17+ and set JAVA_HOME (javac is required).")


def mixin_jar():
    jar = ROOT / ".cache/mixin-0.8.5.jar"
    if not jar.is_file() or digest(jar) != MIXIN_SHA256:
        jar.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=jar.parent) as temp:
            download = Path(temp) / "mixin.jar"
            subprocess.run(["curl", "-fL", "--retry", "2", "--connect-timeout", "20",
                            "--max-time", "180", "-o", str(download), MIXIN_URL], check=True)
            if digest(download) != MIXIN_SHA256:
                raise RuntimeError("Mixin dependency checksum mismatch")
            download.replace(jar)
    return jar


def build():
    base = ROOT / "disabled-mods/original" / BASE_NAME
    if not base.exists():
        base = ROOT / "mods" / BASE_NAME
    if not base.is_file() or digest(base) != BASE_SHA256:
        raise RuntimeError("Original kxtest 0.2.7 is missing or has changed; refusing to patch it.")
    dependency = mixin_jar()
    output = HERE / "build" / ("kxtest-" + VERSION + ".jar")
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        classes = Path(temp) / "classes"
        classes.mkdir()
        sources = sorted((HERE / "src/main/java").rglob("*.java"))
        subprocess.run([java_tool("javac"), "--release", "17", "-encoding", "UTF-8",
                        "-proc:none", "-cp", str(dependency), "-d", str(classes),
                        *map(str, sources)], check=True)
        with zipfile.ZipFile(base) as original:
            entries = {info.filename: original.read(info) for info in original.infolist()
                       if not info.is_dir()}
        if any(re.match(r"META-INF/[^/]+\.(SF|RSA|DSA)$", name, re.I) for name in entries):
            raise RuntimeError("Signed base JAR cannot be modified by this builder.")
        manifest = entries["META-INF/MANIFEST.MF"].decode().replace("\r\n", "\n").strip()
        manifest = manifest.replace("Implementation-Version: 0.1.0", "Implementation-Version: " + VERSION)
        manifest += "\nMixinConfigs: kxtest.registryfix.mixins.json\n\n"
        entries["META-INF/MANIFEST.MF"] = manifest.replace("\n", "\r\n").encode()
        metadata = entries["META-INF/mods.toml"].decode()
        metadata = metadata.replace('version = "0.1.0"', 'version = "' + VERSION + '"', 1)
        metadata = metadata.replace('versionRange = "[0.3.377,)"', 'versionRange = "[0.3.377]"')
        metadata += '\n[[dependencies.kxtest]]\nmodId = "xiaoxiang_linggen"\nmandatory = true\nversionRange = "[2.9.2]"\nordering = "AFTER"\nside = "BOTH"\n'
        metadata += '\n[[dependencies.kxtest]]\nmodId = "fenjue"\nmandatory = true\nversionRange = "*"\nordering = "AFTER"\nside = "BOTH"\n'
        metadata += '\n[[dependencies.kxtest]]\nmodId = "bazhou"\nmandatory = true\nversionRange = "[1.100.0]"\nordering = "AFTER"\nside = "BOTH"\n'
        entries["META-INF/mods.toml"] = metadata.encode()
        for source_root in (classes, HERE / "src/main/resources"):
            for path in source_root.rglob("*"):
                if path.is_file():
                    entries[path.relative_to(source_root).as_posix()] = path.read_bytes()
        staged = Path(temp) / output.name
        with zipfile.ZipFile(staged, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as jar:
            for name, data in sorted(entries.items()):
                info = zipfile.ZipInfo(name, date_time=(2026, 12, 14, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                jar.writestr(info, data, compresslevel=9)
        staged.replace(output)
    print(f"Built: {output}\nSHA256: {digest(output)}")
    return output


def install(output):
    previous = ROOT / "mods" / BASE_NAME
    backup = ROOT / "disabled-mods/original" / BASE_NAME
    destination = ROOT / "mods" / output.name
    if destination.exists() and digest(destination) != digest(output):
        raise RuntimeError("Destination differs; preserve the existing patched JAR before replacing it.")
    if previous.exists():
        if digest(previous) != BASE_SHA256 or (backup.exists() and digest(backup) != BASE_SHA256):
            raise RuntimeError("Original/backup checksum mismatch; refusing to replace it.")
        backup.parent.mkdir(parents=True, exist_ok=True)
        if not backup.exists():
            shutil.copy2(previous, backup)
    shutil.copy2(output, destination)
    if previous.exists():
        previous.unlink()  # An identical, verified backup is already present outside mods/.
    print(f"Installed: {destination}; original preserved: {backup}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    artifact = build()
    if args.install:
        install(artifact)
