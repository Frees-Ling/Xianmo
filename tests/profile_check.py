import json, pathlib, subprocess, sys, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class ProfileCheck(unittest.TestCase):
 def test_no_removed_mods_or_map_hotkeys(self):
  d=json.loads((ROOT/'mods.lock.json').read_text());ids={m['id'] for r in d['mods'] for m in r['mod_ids']}
  self.assertTrue({'xaeroworldmap','xaerominimap','xmxw','yet_another_config_lib_v3','ftbquests','ftbteams','ftblibrary','ftbultimine'}<=ids)
  self.assertFalse({'ftbchunks','journeymap','voxy','sophisticatedcore'}&ids)
  s=(ROOT/'options.txt').read_text();self.assertNotIn('key_key.ftbchunks.',s)
  self.assertIn('key_gui.xaero_open_map:key.keyboard.m',s)
  self.assertIn('key_key.ftbultimine:key.keyboard.grave.accent',s)
 def test_launcher_not_pretouching_max_heap(self):
  s=(ROOT/'PCL/Setup.ini').read_text();self.assertIn('-Xms1G',s);self.assertIn('-XX:-AlwaysPreTouch',s);self.assertNotIn('-XX:+AlwaysPreTouch',s);self.assertIn('LaunchRamCustom:25',s)
 def test_dependency_and_bridge_links(self):
  subprocess.run([sys.executable,str(ROOT/'tools/audit_mod_links.py')],cwd=ROOT,check=True,capture_output=True)
 def test_map_link_redirect(self):
  s=(ROOT/'config/waystones-common.toml').read_text();self.assertIn('displayWaystonesOnJourneyMap = false',s)
 def test_index_and_lock_agree(self):
  lock={r['file']:r for r in json.loads((ROOT/'mods.lock.json').read_text())['mods']}
  index=json.loads((ROOT/'modrinth.index.json').read_text())
  for row in index['files']:
   if row['path'].startswith('mods/'):self.assertIn(pathlib.Path(row['path']).name,lock)
if __name__=='__main__':unittest.main(verbosity=2)
