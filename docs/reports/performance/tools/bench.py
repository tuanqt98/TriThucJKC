"""PERF-0 measurement harness only; no application, policy or index changes."""
import os,sys,json,time,math,hashlib,statistics,inspect
from pathlib import Path
from datetime import datetime,timezone
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID
import httpx,psycopg
from psycopg.rows import dict_row
from app.seed import uid
from app.permissions import READ_ACL
from app.content import SELECT,BASE,match,like_pattern

ROOT=Path('/audit');OWNER=os.environ['OWNER_DATABASE_URL'];RUNTIME=os.environ['RUNTIME_DATABASE_URL']
assert OWNER.rsplit('/',1)[-1]=='jkc_test_perf0' and RUNTIME.rsplit('/',1)[-1]=='jkc_test_perf0'
MODE=sys.argv[1];SCALE=int(sys.argv[2]) if len(sys.argv)>2 else 0
def save(name,obj):
    obj={'recorded_at':datetime.now(timezone.utc).isoformat(),**obj}
    (ROOT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2,default=str))
def conn(url):return psycopg.connect(url,row_factory=dict_row)
def pct(values,p):return sorted(values)[max(0,math.ceil(len(values)*p)-1)] if values else None
def summary(samples):
    good=[s['ms'] for s in samples if s.get('status')==200]
    return {'samples':len(samples),'success':len(good),'errors':len(samples)-len(good),'p50_ms':pct(good,.5),'p95_ms':pct(good,.95),'p99_ms':pct(good,.99),'max_bytes':max([s.get('bytes',0) for s in samples],default=0),'raw':samples}
def client(username='employee'):
    c=httpx.Client(base_url='http://proxy',headers={'Origin':os.environ['APP_ORIGIN']},timeout=15)
    response=c.post('/api/v1/auth/login',json={'username':username,'password':os.environ['DEMO_PASSWORD']})
    if response.status_code!=200:raise RuntimeError(f'Login fixture failed: {response.status_code}')
    me=response.json();c.headers['X-CSRF-Token']=me['csrf_token'];return c,me

if MODE=='inventory':
    with conn(OWNER) as c:
        facts={
          'schema':c.execute('SELECT version_num FROM alembic_version').fetchone(),
          'version':c.execute('SELECT version() version,pg_database_size(current_database()) bytes').fetchone(),
          'settings':c.execute("SELECT name,setting,unit FROM pg_settings WHERE name IN ('shared_buffers','work_mem','effective_cache_size','max_connections','statement_timeout','track_functions','track_io_timing','max_parallel_workers_per_gather')").fetchall(),
          'rls':c.execute("SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname").fetchall(),
          'policies':c.execute("SELECT tablename,policyname,cmd,qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname").fetchall(),
          'indexes':c.execute("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname").fetchall(),
          'functions':c.execute("SELECT p.proname,p.prosecdef,p.provolatile,pg_get_functiondef(p.oid) definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('jkc_user','jkc_version_read','jkc_acl_for','jkc_review','jkc_super_admin')").fetchall(),
          'position_columns':c.execute("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND (column_name ILIKE '%position%' OR column_name ILIKE '%job%')").fetchall(),
        }
    with conn(RUNTIME) as c:
        facts['runtime']=c.execute("SELECT current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user").fetchone()
        facts['unscoped_contents']=c.execute('SELECT count(*) n FROM contents').fetchone()['n']
        assert not facts['runtime']['rolsuper'] and not facts['runtime']['rolbypassrls'] and facts['unscoped_contents']==0
    save('database-inventory.json',facts);print('Database inventory captured; runtime restrictions verified',flush=True)

elif MODE=='plans':
    user={'id':uid('employee'),'department_id':uid('PRODUCTION')}
    params={'user':user['id'],'department':user['department_id'],'kind':'ARTICLE','limit':12,'offset':0,'t0':like_pattern('lech'),'t1':like_pattern('mau')}
    where=BASE+" AND c.kind=%(kind)s"
    queries={
      'article_page':(SELECT+' WHERE '+where+' ORDER BY v.created_at DESC,c.id LIMIT %(limit)s OFFSET %(offset)s',params),
      'article_count':('SELECT count(*) n FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id WHERE '+where,params),
      'article_search':(SELECT+' WHERE '+where+' AND '+match(2)+' ORDER BY v.created_at DESC,c.id LIMIT %(limit)s OFFSET %(offset)s',params),
    }
    class Capture:
        def execute(self,q,p):self.query=q;self.params=p;return self
        def fetchone(self):return {'result':{}}
    from app.library import library
    capture=Capture();library(kind='KNOWLEDGE',q='',processId=None,equipmentId=None,tagId=None,department='',categoryId=None,version=None,reading='',required='',publication='',sort='newest',page=1,pageSize=12,user=user,conn=capture)
    queries['library']=(capture.query,capture.params)
    output={'scale':SCALE,'timeout_ms':10000,'queries':{}}
    for label,(statement,parameters) in queries.items():
      output['queries'][label]={}
      for role,url in [('owner',OWNER),('runtime',RUNTIME)]:
        started=time.perf_counter()
        try:
          with conn(url) as c:
            c.execute("SET LOCAL statement_timeout='10s'")
            c.execute("SELECT set_config('jkc.user_id',%s,true)",(str(user['id']),))
            plan=c.execute('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+statement,parameters).fetchone()['QUERY PLAN'][0]
            output['queries'][label][role]={'status':'ok','wall_ms':(time.perf_counter()-started)*1000,'plan':plan}
        except Exception as e:
          output['queries'][label][role]={'status':'error','error_type':type(e).__name__,'sqlstate':getattr(e,'sqlstate',None),'wall_ms':(time.perf_counter()-started)*1000}
        save(f'plans-{SCALE}.json',output)
        print(f'plan {SCALE} {label} {role}: '+output['queries'][label][role]['status'],flush=True)

elif MODE=='http':
    c,me=client();head,hme=client('head')
    paths=[('dashboard','/api/v1/dashboard',c),('library','/api/v1/library?kind=KNOWLEDGE&pageSize=12',c),('search_common','/api/v1/library?kind=KNOWLEDGE&q=lech+mau&pageSize=12',c),('search_rare','/api/v1/library?kind=KNOWLEDGE&q=hiem+alpha+gamma&pageSize=12',c),('articles','/api/v1/articles?pageSize=12',c),('incidents','/api/v1/incidents?pageSize=12',c),('documents','/api/v1/documents?pageSize=12',c),('workspace','/api/v1/workspace/contents',c),('approvals','/api/v1/approvals',head),('learning','/api/v1/my/learning',c),('detail','/api/v1/articles/'+str(uid('article')),c)]
    result={'scale':SCALE,'concurrency':1,'replications':30 if SCALE<=1000 else 5,'timeout_seconds':15,'database_statement_cap_seconds':10,'endpoints':{}}
    for label,path,session in paths:
      samples=[]
      for iteration in range(result['replications']+1):
        start=time.perf_counter()
        try:
          r=session.get(path);elapsed=(time.perf_counter()-start)*1000
          item={'ms':round(elapsed,3),'status':r.status_code,'bytes':len(r.content),'wire_bytes':r.num_bytes_downloaded,'content_encoding':r.headers.get('content-encoding'),'cache_control':r.headers.get('cache-control')}
          if r.status_code==200:
            j=r.json()
            if isinstance(j,dict):item.update({'total':j.get('total'),'items':len(j.get('items',[]))})
            elif isinstance(j,list):item['items']=len(j)
        except Exception as e:item={'ms':round((time.perf_counter()-start)*1000,3),'status':0,'error_type':type(e).__name__}
        if iteration: samples.append(item)
        if iteration==0:result.setdefault('first_request',{})[label]=item
        if item['status']!=200 and (not iteration or len([s for s in samples if s['status']!=200])>=2):
            if not samples:samples.append(item)
            break
      result['endpoints'][label]=summary(samples);save(f'http-{SCALE}.json',result)
      print(f'http {SCALE} {label}: '+str(result['endpoints'][label]['p95_ms'])+' ms; errors='+str(result['endpoints'][label]['errors']),flush=True)
      if SCALE>=10000:
        # Timed-out clients must not leave a sync DB request overlapping the next case.
        deadline=time.monotonic()+25
        while True:
          with conn(OWNER) as observer:
            busy=observer.execute("SELECT count(*) n FROM pg_stat_activity WHERE usename='jkc_runtime' AND datname=current_database() AND state='active'").fetchone()['n']
          if not busy:break
          if time.monotonic()>deadline:
            with conn(OWNER) as observer:
              cancelled=observer.execute("SELECT pg_cancel_backend(pid) cancelled FROM pg_stat_activity WHERE usename='jkc_runtime' AND datname='jkc_test_perf0' AND state='active'").fetchall()
            result.setdefault('safety_cancellations',{})[label]={'after_client_timeout_and_grace_seconds':25,'queries':len(cancelled),'all_cancelled':all(x['cancelled'] for x in cancelled)}
            save(f'http-{SCALE}.json',result)
            time.sleep(1)
            with conn(OWNER) as observer:
              remaining=observer.execute("SELECT count(*) n FROM pg_stat_activity WHERE usename='jkc_runtime' AND datname=current_database() AND state='active'").fetchone()['n']
            if remaining:raise RuntimeError('Audit stopped: runtime query remained after safe lab-only cancel')
            break
          time.sleep(.5)
    # Same-origin service-network concurrency probe, not a claim about production capacity.
    if SCALE<=1000:
      cookie=c.cookies.get('jkc_session')
      def request(_):
        start=time.perf_counter()
        try:
          with httpx.Client(base_url='http://proxy',cookies={'jkc_session':cookie},timeout=15) as s:r=s.get('/api/v1/library?pageSize=12')
          return {'ms':(time.perf_counter()-start)*1000,'status':r.status_code,'bytes':len(r.content)}
        except Exception as e:return {'ms':(time.perf_counter()-start)*1000,'status':0,'error_type':type(e).__name__}
      start=time.perf_counter()
      with ThreadPoolExecutor(max_workers=4) as pool:parallel=list(pool.map(request,range(20)))
      result['concurrency4']={**summary(parallel),'elapsed_s':time.perf_counter()-start,'requests_per_s':20/(time.perf_counter()-start)}
      save(f'http-{SCALE}.json',result)
    c.close();head.close()

elif MODE=='security':
    result={'scale':SCALE,'matrix':[],'note':'baseline same-policy owner explicit ACL vs runtime, not B3 before/after equivalence'}
    for name in ['employee','head','other','admin']:
      with conn(OWNER) as owner:
        u=owner.execute('SELECT id,department_id FROM users WHERE username=%s',(name,)).fetchone()
        owner.execute("SELECT set_config('jkc.user_id',%s,true)",(str(u['id']),))
        expected=owner.execute("SELECT c.id FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id WHERE "+BASE+" AND c.kind IN ('ARTICLE','INCIDENT_GUIDE')",{'user':u['id'],'department':u['department_id']}).fetchall()
      with conn(RUNTIME) as runtime:
        runtime.execute("SET LOCAL statement_timeout='10s'");runtime.execute("SELECT set_config('jkc.user_id',%s,true)",(str(u['id']),))
        actual=runtime.execute("SELECT c.id FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id WHERE "+BASE+" AND c.kind IN ('ARTICLE','INCIDENT_GUIDE')",{'user':u['id'],'department':u['department_id']}).fetchall()
      actual_ids={str(x['id']) for x in actual};expected_ids={str(x['id']) for x in expected}
      session,_=client(name);r=session.get('/api/v1/library?kind=KNOWLEDGE&pageSize=100');j=r.json();secret=session.get('/api/v1/library?q=secret_draft_marker')
      row={'actor':name,'owner_explicit_acl_count':len(expected_ids),'runtime_count':len(actual_ids),'id_difference':len(actual_ids.symmetric_difference(expected_ids)),'http_status':r.status_code,'http_total':j.get('total'),'visible_page_ids_valid':all(x['id'] in expected_ids for x in j.get('items',[])),'unpublished_marker_total':secret.json().get('total')}
      row['pass']=row['id_difference']==0 and row['http_total']==len(expected_ids) and row['visible_page_ids_valid'] and row['unpublished_marker_total']==0
      result['matrix'].append(row);session.close();save(f'security-{SCALE}.json',result)
    assert all(r['pass'] for r in result['matrix']),result
    print('Baseline ACL matrix passed',flush=True)

elif MODE=='profile':
    os.environ['DATABASE_URL']=RUNTIME
    os.environ['REQUIRE_RUNTIME_ROLE']='true'
    from app.config import settings
    settings.cache_clear()
    from fastapi.testclient import TestClient
    from app.main import create_app
    active=None;real_connect=psycopg.connect
    class MeterCursor(psycopg.Cursor):
      def execute(self,query,params=None,**kwargs):
        start=time.perf_counter()
        try:return super().execute(query,params,**kwargs)
        finally:
          if active is not None:
            q=str(query);active['queries'].append({'ms':(time.perf_counter()-start)*1000,'sql_sha256':hashlib.sha256(q.encode()).hexdigest(),'sql_prefix':q[:150]})
    def measured_connect(*args,**kwargs):
      start=time.perf_counter();connection=real_connect(*args,**kwargs);connection.cursor_factory=MeterCursor
      if active is not None:active['connect_ms'].append((time.perf_counter()-start)*1000)
      return connection
    psycopg.connect=measured_connect
    result={'scale':SCALE,'transport':'in-process ASGI, runtime role, cursor instrumentation; not network latency','requests':{}}
    with TestClient(create_app(),base_url=os.environ['APP_ORIGIN'],headers={'Origin':os.environ['APP_ORIGIN']}) as session:
      assert session.post('/api/v1/auth/login',json={'username':'employee','password':os.environ['DEMO_PASSWORD']}).status_code==200
      for path in ['/api/v1/dashboard','/api/v1/library?pageSize=12','/api/v1/articles?pageSize=12','/api/v1/workspace/contents','/api/v1/my/learning']:
        active={'queries':[],'connect_ms':[]};start=time.perf_counter();r=session.get(path);total=(time.perf_counter()-start)*1000
        measured=active;active=None
        result['requests'][path]={'status':r.status_code,'total_ms':total,'database_execute_ms':sum(x['ms'] for x in measured['queries']),'connection_ms':sum(measured['connect_ms']),'query_count':len(measured['queries']),'connections':len(measured['connect_ms']),'queries':measured['queries']}
    psycopg.connect=real_connect;save(f'profile-{SCALE}.json',result);print('ASGI/DB timing profile captured',flush=True)

elif MODE=='attachment':
    c,me=client();start=time.perf_counter()
    with conn(OWNER) as owner:
      v=owner.execute("SELECT c.id,v.id version_id,v.revision FROM contents c JOIN content_versions v ON v.content_id=c.id WHERE c.creator_id=%s AND c.kind='ARTICLE' AND c.visibility='DEPARTMENT' AND v.status='DRAFT' ORDER BY c.code LIMIT 1",(uid('employee'),)).fetchone()
    assert v,'No suitable synthetic draft'
    blob=Path('/repo/starter/apps/web/public/images/login-approved/logo.jpg').read_bytes()
    t=time.perf_counter();r=c.post(f"/api/v1/content-versions/{v['version_id']}/attachments",files={'file':('perf0-demo.jpg',blob,'image/jpeg')});upload=(time.perf_counter()-t)*1000
    result={'fixture':'repository DEMO logo; real scanner and normalizer','upload_status':r.status_code,'upload_ms':upload,'input_bytes':len(blob)}
    if r.status_code==201:
      aid=r.json()['id'];t=time.perf_counter();d=c.get(f'/api/v1/attachments/{aid}/download');result.update(download_status=d.status_code,download_ms=(time.perf_counter()-t)*1000,download_bytes=len(d.content),cache_control=d.headers.get('cache-control'))
      other,_=client('other');result['other_download_status']=other.get(f'/api/v1/attachments/{aid}/download').status_code;other.close()
      identity={'content_id':str(v['id']),'version_id':str(v['version_id']),'revision':v['revision']}
      submitted=c.post('/api/v1/workspace/contents/submit',json=identity);result['submit_status']=submitted.status_code
      if submitted.status_code==200:
        identity['revision']=submitted.json()['revision'];reviewer,_=client('head');approved=reviewer.post('/api/v1/workspace/contents/approve',json=identity);result['approval_status']=approved.status_code;reviewer.close()
      result['content_id']=str(v['id']);result['version_id']=str(v['version_id'])
    save('attachment.json',result);print(json.dumps(result),flush=True);c.close()
