import unittest
from pathlib import Path
class Keybindings(unittest.TestCase):
 def test_fixed_keys_and_uniqueness(self):
  b=dict(l.split(':',1) for l in (Path(__file__).resolve().parents[1]/'options.txt').read_text().splitlines() if l.startswith('key_'))
  expected={'key_gui.xaero_open_map':'key.keyboard.m','key_key.xiaoxiang_cultivation.cast_spell':'key.keyboard.r','key_key.xiaoxiang_cultivation.spell_wheel':'key.keyboard.v','key_key.ftbultimine':'key.keyboard.grave.accent','key_key.ftbquests.quests':'key.keyboard.caps.lock'}
  for k,v in expected.items():self.assertEqual(b[k],v)
  used=[v for v in b.values() if v!='key.keyboard.unknown'];self.assertEqual(len(used),len(set(used)))
  for i in range(1,10):self.assertEqual(b['key_key.hotbar.'+str(i)],'key.keyboard.'+str(i))
  self.assertEqual(b['key_key.forward'],'key.keyboard.w')
if __name__=='__main__':unittest.main(verbosity=2)
