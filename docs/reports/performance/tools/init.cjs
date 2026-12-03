const fs=require('node:fs');const crypto=require('node:crypto');
const root='.local/perf-0';fs.mkdirSync(root,{recursive:true});
if(fs.existsSync(root+'/.env'))throw Error('Existing audit environment; refusing to overwrite credentials');
const nonce=()=>crypto.randomBytes(24).toString('hex');
fs.writeFileSync(root+'/.env',`DB_PASSWORD=${nonce()}\nDB_RUNTIME_PASSWORD=${nonce()}\nDEMO_PASSWORD=${nonce()}\nAPI_IMAGE=jkc-perf0-api:a7ae769\nWEB_IMAGE=jkc-perf0-web:a7ae769\nAPP_HOST=localhost\nAPP_ORIGIN=http://localhost:18181\nTEST_DATABASE_NAME=jkc_test_perf0_regression\nBACKUP_SET=perf0\n`);
console.log('Private audit credentials created; no production credentials used.');
