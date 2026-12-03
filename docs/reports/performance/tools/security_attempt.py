import runpy,sys,json,time
from pathlib import Path
n=int(sys.argv[1]);sys.argv=['/audit/bench.py','security',str(n)];t=time.perf_counter()
try:
 runpy.run_path('/audit/bench.py',run_name='__main__')
 result={'scale':n,'status':'complete','wall_seconds':time.perf_counter()-t}
except Exception as e:
 result={'scale':n,'status':'incomplete','error_type':type(e).__name__,'sqlstate':getattr(e,'sqlstate',None),'wall_seconds':time.perf_counter()-t,'note':'No security pass claimed; stopped on unavailable/timed-out evidence'}
Path(f'/audit/security-attempt-{n}.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result),flush=True)
