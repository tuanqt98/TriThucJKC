import sys, subprocess, time, json
from pathlib import Path
n=int(sys.argv[1]);steps=['plans','security','http']
if n==100 and not Path('/audit/attachment.json').exists():steps.insert(0,'attachment')
results=[]
for step in steps:
    t=time.perf_counter();r=subprocess.run([sys.executable,'/audit/bench.py',step,str(n)])
    results.append({'step':step,'returncode':r.returncode,'wall_seconds':time.perf_counter()-t})
    Path(f'/audit/stage-{n}.json').write_text(json.dumps(results,indent=2))
    if r.returncode and step in ('security',):raise SystemExit('Stop: baseline security matrix failed or could not complete; no fake pass')
