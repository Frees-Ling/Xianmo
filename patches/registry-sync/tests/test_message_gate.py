import importlib.util,pathlib,subprocess,tempfile,unittest
HERE=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('builder',HERE/'build.py');builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
class SilentNightVisionTests(unittest.TestCase):
 def test_no_output_or_player_interaction(self):
  source='''public class Check {
   public static class Sentinel { public String toString(){throw new AssertionError("message/player accessed");} }
   public static void main(String[] args) throws Exception {
    Class<?> mixin=Class.forName("com.kx.registryfix.mixin.NightVisionMessagesMixin");
    java.lang.reflect.Method handler=mixin.getDeclaredMethod("kx$routeNightVisionMessage",Object.class,Object.class,boolean.class);
    handler.setAccessible(true);
    for(int i=0;i<1000;i++)handler.invoke(null,new Sentinel(),new Sentinel(),false);
   }
  }'''
  with tempfile.TemporaryDirectory() as t:
   p=pathlib.Path(t)/'Check.java';p.write_text(source);subprocess.run([builder.java_tool('javac'),'--release','17','-d',t,str(p)],check=True,capture_output=True)
   import os
   artifact=HERE/'build'/('kxtest-'+builder.VERSION+'.jar')
   r=subprocess.run([builder.java_tool('java'),'-cp',t+os.pathsep+str(artifact)+os.pathsep+str(builder.mixin_jar()),'Check'],capture_output=True,text=True)
   self.assertEqual(r.returncode,0,r.stderr);self.assertEqual(r.stdout,'');self.assertEqual(r.stderr,'')
if __name__=='__main__':unittest.main(verbosity=2)
