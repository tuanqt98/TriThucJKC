import os,json,time
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
with psycopg.connect(os.environ['OWNER_DATABASE_URL'],row_factory=dict_row) as c:
 assert c.info.dbname=='jkc_test_perf0'
 result={'database':c.execute('SELECT pg_database_size(current_database()) bytes').fetchone(),'relations':c.execute("SELECT relname,n_live_tup,n_dead_tup FROM pg_stat_user_tables ORDER BY relname").fetchall(),'connections':c.execute("SELECT usename,state,count(*) n FROM pg_stat_activity WHERE datname=current_database() GROUP BY usename,state").fetchall(),'attachments':c.execute('SELECT count(*) n FROM attachments').fetchone()}
 result['tables']=c.execute("SELECT relname,pg_total_relation_size(relid) bytes FROM pg_catalog.pg_statio_user_tables ORDER BY pg_total_relation_size(relid) DESC").fetchall()
Path('/audit/facts-final.json').write_text(json.dumps(result,indent=2,default=str))
print('Safe database capacity facts captured')
