"""Audit-only deterministic synthetic fixture; never import into application source."""
import os, sys, json, time
from pathlib import Path
from uuid import uuid5, NAMESPACE_URL
import psycopg
from psycopg.rows import dict_row
from app.demo_guard import require_demo_database
from app.seed import uid

target=int(sys.argv[1]); assert target in (100,1000,10000,50000)
url=os.environ['OWNER_DATABASE_URL']; assert url.rsplit('/',1)[-1]=='jkc_test_perf0'
started=time.perf_counter()
with psycopg.connect(url,row_factory=dict_row) as c:
    require_demo_database(c,'PERF-0 synthetic append')
    current=c.execute('SELECT count(*) n FROM contents').fetchone()['n']
    if current>target: raise RuntimeError('Refuse shrinking/deleting existing data')
    existing=c.execute("SELECT count(*) n FROM contents WHERE code LIKE 'DEMO-PERF0-%'").fetchone()['n']
    add=target-current
    c.execute("""CREATE TEMP TABLE perf_rows AS SELECT i,md5('perf0/c/'||i)::uuid AS cid,md5('perf0/v1/'||i)::uuid AS vid,('DEMO-PERF0-'||i) AS code,('DEMO · Kiểm soát lệch màu '||i) AS title,
      CASE WHEN mod(i,3)=0 THEN 'DOCUMENT' WHEN mod(i,3)=1 THEN 'ARTICLE' ELSE 'INCIDENT_GUIDE' END AS kind,
      CASE WHEN mod((i/4),2)=0 THEN %s::uuid ELSE %s::uuid END AS dept,
      CASE WHEN mod((i/4),2)=0 THEN %s::uuid ELSE %s::uuid END AS actor,
      CASE mod(i,4) WHEN 0 THEN 'COMPANY' WHEN 1 THEN 'DEPARTMENT' WHEN 2 THEN 'CROSS_DEPARTMENT' ELSE 'RESTRICTED' END::visibility_level AS visibility,
      CASE mod((i/17),10) WHEN 0 THEN 'DRAFT' WHEN 1 THEN 'PENDING' ELSE 'APPROVED' END::content_state AS status,
      (ARRAY[%s::uuid,%s::uuid,%s::uuid,%s::uuid,%s::uuid])[(mod(i,5))+1] AS proc
      FROM generate_series(%s::integer,%s::integer) i""",(uid('PRODUCTION'),uid('TECHNICAL'),uid('employee'),uid('admin'),*[uid(p) for p in ['OFFSET','FINISHING','PREPRESS','DIGITAL','FLEXO']],existing+1,existing+add))
    c.execute("INSERT INTO contents(id,code,kind,title,owner_department_id,creator_id,visibility) SELECT cid,code,kind,title,dept,actor,visibility FROM perf_rows")
    c.execute("INSERT INTO content_versions(id,content_id,version_number,title,body,status,created_by,approved_by,approved_at,process_id) SELECT vid,cid,1,title,jsonb_build_object('text','DEMO · Chỉ dùng kiểm thử hiệu năng. '||repeat('Kiểm tra chất lượng theo hướng dẫn đã duyệt. ',20)||CASE WHEN mod(i,997)=0 THEN ' hiếm alpha beta gamma ' ELSE '' END),status,actor,CASE WHEN status='APPROVED' THEN CASE WHEN dept=%s::uuid THEN %s::uuid ELSE %s::uuid END END,CASE WHEN status='APPROVED' THEN now()-(mod(i,365))*interval '1 day' END,proc FROM perf_rows",(uid('PRODUCTION'),uid('head'),uid('other')))
    c.execute("UPDATE contents c SET current_published_version_id=p.vid FROM perf_rows p WHERE c.id=p.cid AND p.status='APPROVED'")
    c.execute("INSERT INTO content_acl(content_id,department_id) SELECT cid,CASE WHEN dept=%s::uuid THEN %s::uuid ELSE %s::uuid END FROM perf_rows WHERE visibility='CROSS_DEPARTMENT'",(uid('PRODUCTION'),uid('TECHNICAL'),uid('PRODUCTION')))
    c.execute("INSERT INTO content_processes(content_id,process_id) SELECT cid,proc FROM perf_rows")
    c.execute("INSERT INTO content_versions(id,content_id,version_number,title,body,status,created_by,process_id) SELECT md5('perf0/v2/'||i)::uuid,cid,2,'DEMO · Bản nháp chưa duyệt '||i,jsonb_build_object('text','DEMO secret_draft_marker'), 'DRAFT',actor,proc FROM perf_rows WHERE status='APPROVED' AND i%5=0")
    c.execute("INSERT INTO approvals(version_id,assigned_department_id) SELECT vid,dept FROM perf_rows WHERE status='PENDING'")
    c.execute("UPDATE contents c SET archived_at=now() FROM perf_rows p WHERE c.id=p.cid AND p.i%37=0")
    for table in ['contents','content_versions','content_acl','content_processes','approvals']:
        c.execute('ANALYZE '+table)
    counts=c.execute("SELECT (SELECT count(*) FROM contents) contents,(SELECT count(*) FROM content_versions) versions,(SELECT count(*) FROM content_versions WHERE status='APPROVED') approved,(SELECT count(*) FROM content_versions WHERE status='PENDING') pending,(SELECT count(*) FROM content_versions WHERE status='DRAFT') drafts,(SELECT count(*) FROM contents WHERE visibility='RESTRICTED') restricted").fetchone()
    counts['seed_seconds']=round(time.perf_counter()-started,3)
    counts['scope']='synthetic-only; existing guards enabled; no policy/grant changes'
    Path(f'/audit/seed-{target}.json').write_text(json.dumps(counts,indent=2))
    print(json.dumps(counts))
