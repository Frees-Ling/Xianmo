"""Regression tests for the patch, without pretending to boot Forge/Minecraft."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import zipfile

HERE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("registryfix_build", HERE / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

SPELL = """
package com.xiaoxiang.cultivation.cultivation.spell;
public final class Spell {
    public static volatile Spell[] entries = new Spell[0];
    private final String id;
    public Spell(String id) { this.id = id; }
    public String id() { return id; }
    public static Spell[] values() { return entries.clone(); }
}
"""
INSTALLER = """
package com.xiaoxiang.linggen.voidtransfer;
import com.xiaoxiang.cultivation.cultivation.spell.Spell;
public final class VoidTransferSpell {
    public static synchronized void install() {
        String mode = System.getProperty("mode", "ok");
        if (mode.equals("throw")) throw new IllegalArgumentException("installer failed");
        if (mode.equals("silent")) return;
        if (Spell.entries.length > 0) return;
        Spell.entries = mode.equals("duplicate")
            ? new Spell[] {new Spell("void_transfer"), new Spell("void_transfer")}
            : new Spell[] {new Spell("void_transfer")};
    }
}
"""
HARNESS = """
import com.kx.registryfix.bootstrap.VoidTransferBootstrap;
public class Harness {
    public static void main(String[] args) throws Exception {
        if (!System.getProperty("mode", "ok").equals("ok")) {
            VoidTransferBootstrap.ensureInstalled();
            return;
        }
        java.util.List<Thread> threads = new java.util.ArrayList<>();
        java.util.List<Throwable> failures = java.util.Collections.synchronizedList(new java.util.ArrayList<>());
        for (int i = 0; i < 16; i++) {
            Thread thread = new Thread(() -> {
                try { VoidTransferBootstrap.ensureInstalled(); }
                catch (Throwable failure) { failures.add(failure); }
            });
            threads.add(thread); thread.start();
        }
        for (Thread thread : threads) thread.join();
        if (!failures.isEmpty()) throw new AssertionError(failures.toString());
        if (com.xiaoxiang.cultivation.cultivation.spell.Spell.values().length != 1)
            throw new AssertionError("duplicate registration");
    }
}
"""


class RegistryFixTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        cls.output = builder.build()
        cls.compile_fixture("normal", True)
        cls.compile_fixture("missing", False)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    @classmethod
    def compile_fixture(cls, name, include_installer):
        root = cls.root / name
        root.mkdir()
        sources = {"Spell.java": SPELL, "Harness.java": HARNESS}
        if include_installer:
            sources["VoidTransferSpell.java"] = INSTALLER
        paths = []
        for filename, text in sources.items():
            path = root / filename
            path.write_text(text)
            paths.append(str(path))
        helper = HERE / "src/main/java/com/kx/registryfix/bootstrap/VoidTransferBootstrap.java"
        subprocess.run([builder.java_tool("javac"), "--release", "17", "-d", str(root),
                        str(helper), *paths], check=True, capture_output=True)

    def run_fixture(self, mode, folder="normal"):
        return subprocess.run([builder.java_tool("java"), "-Dmode=" + mode,
                               "-cp", str(self.root / folder), "Harness"],
                              text=True, capture_output=True)

    def test_repeated_and_concurrent_install_is_idempotent(self):
        result = self.run_fixture("ok")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_upstream_silent_failure_is_rejected(self):
        result = self.run_fixture("silent")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("found 0", result.stderr)

    def test_duplicate_spell_is_rejected(self):
        result = self.run_fixture("duplicate")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("found 2", result.stderr)

    def test_installer_exception_retains_cause(self):
        result = self.run_fixture("throw")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("installer failed", result.stderr)
        self.assertIn("Cannot install void_transfer", result.stderr)

    def test_missing_upstream_is_rejected(self):
        result = self.run_fixture("missing", "missing")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ClassNotFoundException", result.stderr)

    def test_package_preserves_existing_classes_and_registers_mixin(self):
        base = builder.ROOT / "disabled-mods/original" / builder.BASE_NAME
        if not base.exists():
            base = builder.ROOT / "mods" / builder.BASE_NAME
        with zipfile.ZipFile(base) as original, zipfile.ZipFile(self.output) as patched:
            for name in original.namelist():
                if name.endswith(".class"):
                    self.assertEqual(original.read(name), patched.read(name), name)
            config = json.loads(patched.read("kxtest.registryfix.mixins.json"))
            self.assertTrue(config["required"])
            self.assertEqual(config["mixins"], ["ModItemsLinggenMixin", "XiaoYanSpawnerMixin", "NightVisionMessagesMixin"])
            self.assertIn(b"MixinConfigs: kxtest.registryfix.mixins.json",
                          patched.read("META-INF/MANIFEST.MF"))
        javap = subprocess.run([builder.java_tool("javap"), "-p", "-v", "-classpath", str(self.output),
                               "com.kx.registryfix.mixin.ModItemsLinggenMixin"],
                              check=True, text=True, capture_output=True).stdout
        for expected in ("<clinit>", "HEAD", "require=1", "remap=false",
                         "com.xiaoxiang.cultivation.registry.ModItems"):
            self.assertIn(expected, javap)

    def test_rebuild_is_reproducible(self):
        before = builder.digest(self.output)
        builder.build()
        self.assertEqual(before, builder.digest(self.output))


if __name__ == "__main__":
    unittest.main(verbosity=2)
