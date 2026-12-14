import hashlib,json,pathlib,subprocess,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class UpdateCheck(unittest.TestCase):
 def test_preview_apply_and_backup(self):
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);package=root/'package';target=root/'game';(package/'files').mkdir(parents=True);(target/'mods').mkdir(parents=True)
   (package/'files/options.txt').write_text('new');(target/'options.txt').write_text('old');(target/'mods/old.jar').write_text('old mod');(target/'mods/user.jar').write_text('keep')
   m={'files':['options.txt'],'removed':['mods/old.jar'],'hashes':{'options.txt':hashlib.sha256(b'new').hexdigest()}};(package/'update_manifest.json').write_text(json.dumps(m))
   cmd=[sys.executable,str(ROOT/'tools/apply_profile_update.py'),'--package',str(package),'--target',str(target)]
   subprocess.run(cmd,check=True,capture_output=True);self.assertEqual((target/'options.txt').read_text(),'old')
   subprocess.run(cmd+['--apply'],check=True,capture_output=True);self.assertEqual((target/'options.txt').read_text(),'new');self.assertFalse((target/'mods/old.jar').exists());self.assertTrue((target/'mods/user.jar').exists())
   backups=list(target.glob('升级备份-*'));self.assertEqual(len(backups),1);self.assertEqual((backups[0]/'options.txt').read_text(),'old');self.assertEqual((backups[0]/'mods/old.jar').read_text(),'old mod')
   (package/'files/options.txt').write_text('corrupt');r=subprocess.run(cmd+['--apply'],capture_output=True);self.assertNotEqual(r.returncode,0)
if __name__=='__main__':unittest.main(verbosity=2)
