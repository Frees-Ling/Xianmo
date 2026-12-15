import hashlib, io, json, sys, tempfile, unittest
from pathlib import Path
from zipfile import ZipFile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
import xianmo_updater as x
def h(value): return hashlib.sha256(value).hexdigest()
def archive(paths, base, target):
    memory=io.BytesIO()
    with ZipFile(memory,"w") as z:
        z.writestr("update.json",json.dumps({"schema":1,"from":"0.3.2","to":"0.3.3","base_mods":base,"target_mods":target,"files":[p[0] for p in paths]}))
        for row,data in paths:
            if data is not None: z.writestr("files/"+row["path"],data)
    return memory.getvalue()
class Updater(unittest.TestCase):
    def test_lowest_bytes_and_no_downgrade(self):
        available=[("0.3.1","0.3.3","a",12),("0.3.1","0.3.2","b",2),("0.3.2","0.3.3","c",3)]
        self.assertEqual([p[2] for p in x.best_chain("0.3.1",available)],["b","c"])
        self.assertEqual(x.best_chain("0.3.3",available),[])
    def test_atomic_apply_backup_jei_and_saves(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            (root/"mods").mkdir()
            (root/"mods/original.jar").write_bytes(b"old")
            (root/"saves").mkdir()
            save=root/"saves/keep.dat";save.write_bytes(b"save")
            conf=root/"config/jei/jei-client.ini";conf.parent.mkdir(parents=True)
            conf.write_bytes(b"[search]\r\nResourceLocationSearchMode = DISABLED\r\nMaxRows = 8\r\n")
            src=b"resourceLocationSearchMode = REQUIRE_PREFIX\n"
            rows=[
                ({"path":"mods/original.jar","old":h(b"old"),"new":None},None),
                ({"path":"mods/replacement.jar","old":None,"new":h(b"new")},b"new"),
                ({"path":"config/jei/jei-client.ini","old":h(b"baseline"),"new":h(src),"merge":"jei_resource_id"},src)
            ]
            update=root/"patch.zip";update.write_bytes(archive(rows,{"original.jar":h(b"old")},{"replacement.jar":h(b"new")}))
            with x.instance_lock(root) as home:
                x.apply_edge(root,home,update,"0.3.2","0.3.3")
                self.assertEqual((home/"version").read_text().strip(),"0.3.3")
                self.assertEqual(next((home/"backups").glob("*/mods/original.jar")).read_bytes(),b"old")
            self.assertFalse((root/"mods/original.jar").exists())
            self.assertEqual((root/"mods/replacement.jar").read_bytes(),b"new")
            self.assertIn(b"REQUIRE_PREFIX\r\nMaxRows = 8",conf.read_bytes())
            self.assertEqual(save.read_bytes(),b"save")
    def test_unsafe_manifest_and_bad_digest(self):
        for n in ["saves/w.dat","config/../saves/w.dat","mods/evil.exe","config/access_token.json","config/jei/blacklist.json"]:
            self.assertFalse(x.managed(n))
        self.assertTrue(x.managed("mods/[万法秘境]xiaoxiang_secretrealm-0.1.2.jar"))
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);(root/"mods").mkdir()
            keep=root/"mods/old.jar";keep.write_bytes(b"old")
            bad=archive([({"path":"mods/old.jar","old":h(b"old"),"new":h(b"new")},b"bad")],{"old.jar":h(b"old")},{"old.jar":h(b"new")})
            path=root/"update.zip"; path.write_bytes(bad)
            with x.instance_lock(root) as home,self.assertRaises(ValueError):
                x.apply_edge(root,home,path,"0.3.2","0.3.3")
            self.assertEqual(keep.read_bytes(),b"old")
            self.assertFalse((root/".xianmo-update/version").exists())
if __name__=="__main__": unittest.main()
