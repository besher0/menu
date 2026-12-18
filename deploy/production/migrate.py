"""OrderSawa unified release. Operator runs check first, then apply under a write freeze."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import unquote, urlsplit, parse_qs

ROOT = Path(__file__).resolve().parents[2]
POLICY = Path(__file__).with_name("schema-reference.json")
MIGRATIONS = ROOT / "apps/api/prisma/migrations"
MANIFEST = ROOT / "apps/api/src/common/security/release-migrations.json"
PROJECT = "twilight-fog-37390593"
PARENT = "br-snowy-tree-b9pel3tv"
BASELINE = "20260718000000_initial_legacy_baseline"
SCHEMA_SQL = {
    "columns": """SELECT c.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),''),a.attidentity,a.attgenerated
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
      LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attname""",
    "constraints": """SELECT c.relname,p.conname,p.convalidated,pg_get_constraintdef(p.oid)
      FROM pg_constraint p JOIN pg_class c ON c.oid=p.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND p.contype<>'n' ORDER BY c.relname,p.conname""",
    "indexes": "SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1,2",
    "enums": "SELECT t.typname,e.enumlabel FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid WHERE n.nspname='public' ORDER BY 1,e.enumsortorder",
    "triggers": "SELECT c.relname,t.tgname,pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal ORDER BY 1,2"
}

class Gate(Exception):
    pass

def require(test, message):
    if not test:
        raise Gate(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def executable(name):
    value = shutil.which(name)
    require(value, "Missing executable: " + name)
    return value

def clean_environment():
    return {k:v for k,v in os.environ.items() if not k.startswith("PG") and k not in ("DATABASE_URL","DIRECT_URL")}

def run_private(cmd, env, data=None, **kw):
    p = subprocess.run(cmd, env=env, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **kw)
    require(p.returncode == 0, "Command failed: " + Path(cmd[0]).stem + " (sensitive output withheld)")
    return p.stdout

def neon(*args):
    exe = executable("npx.cmd" if os.name == "nt" else "npx")
    return run_private([exe,"--yes","--package=neon@9.15.0","neon",*args,"--project-id",PROJECT,
                        "--org-id","org-hidden-mud-45974867","--profile",os.getenv("MF5_NEON_PROFILE","ordersawa-i3-staging"),
                        "--no-analytics","--output","json"],dict(clean_environment(),CI="true"))

def attested_host(branch, rehearsal):
    entries = json.loads(neon("branches","list"))
    rows = entries if isinstance(entries,list) else entries["branches"]
    row = next((r for r in rows if r["id"] == branch), {})
    require(row.get("project_id")==PROJECT, "Project or branch mismatch")
    if rehearsal:
        require(branch != PARENT and row.get("parent_id")==PARENT and row.get("name","").startswith("mf5-")
                and row.get("expires_at"), "Expected an expiring MF5 child of the approved import")
    else:
        require(branch==PARENT and row.get("name")=="import-2026-11-23T19:02:25.379Z", "Production reference mismatch")
    response = neon("connection-string",branch,"--database-name","neondb")
    match = re.search(rb'postgres(?:ql)?://[^\s"\x1b]+',response)
    require(match, "Endpoint resolution failed")
    return urlsplit(match[0].decode()).hostname

def connection(args):
    direct = os.getenv("DIRECT_URL","")
    endpoint = urlsplit(direct)
    runtime = urlsplit(os.getenv("DATABASE_URL",""))
    require(endpoint.scheme in ("postgres","postgresql") and runtime.scheme in ("postgres","postgresql"), "Both connection settings are required")
    database = unquote(endpoint.path[1:])
    require(database and database==unquote(runtime.path[1:]),"Runtime and migration database mismatch")
    for url in (endpoint,runtime):
        query = parse_qs(url.query)
        require(query.get("schema",["public"])==["public"] and not any(k in query for k in ("options","host","hostaddr","dbname","service")), "Unexpected database routing parameters")
    env=clean_environment()
    env.update(PGHOST=endpoint.hostname or "",PGPORT=str(endpoint.port or 5432),PGDATABASE=database,
               PGUSER=unquote(endpoint.username or ""),PGPASSWORD=unquote(endpoint.password or ""),
               PGCONNECT_TIMEOUT="10",PGCLIENTENCODING="UTF8",PGAPPNAME="ordersawa-mf5-migration")
    if args.local:
        require(endpoint.hostname==runtime.hostname=="127.0.0.1" and endpoint.port==runtime.port and database.startswith("mf5_"),"Disposable local target required")
    else:
        host=attested_host(args.branch,args.rehearsal)
        require(database=="neondb" and host==endpoint.hostname and host.endswith(".neon.tech") and runtime.hostname in (host,host.replace(".","-pooler.",1)) and (runtime.port or 5432)==(endpoint.port or 5432)==5432, "Both configured endpoints must match the attested Neon branch")
        require(all(parse_qs(u.query).get("sslmode",[""])[0] in ("require","verify-full") for u in (endpoint,runtime)), "Database TLS required")
        env.update(PGSSLMODE="verify-full",PGSSLROOTCERT=os.environ["PGSSLROOTCERT"])
    return env

def query(env,sql):
    data=("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSET LOCAL search_path=pg_catalog,public;\n"+sql+";\nCOMMIT;\n").encode()
    return run_private([executable("psql"),"-X","-qAt","-v","ON_ERROR_STOP=1"],env,data).decode().strip()

def structure(env):
    return {k:sha(query(env,"SELECT row_to_json(v) FROM ("+q+") v").replace("\r\n","\n").replace("\n","\r\n").encode()) for k,q in SCHEMA_SQL.items()}

def schema_columns(env):
    result=query(env,"""SELECT json_build_array(table_name,column_name,data_type) FROM information_schema.columns
      WHERE table_schema='public' AND table_name IN (SELECT tablename FROM pg_tables WHERE schemaname='public')
      AND table_name <> '_prisma_migrations' ORDER BY table_name,ordinal_position""")
    columns={}
    for line in result.splitlines():
        table,col,typ=json.loads(line)
        columns.setdefault(table,[]).append((col,typ))
    return columns

def ident(s):
    return '"' + s.replace('"','""') + '"'

def fingerprint(env,columns):
    if not columns:
        return {}
    parts=[]
    for table,cols in columns.items():
        fields=[("trim_scale("+ident(col)+"::numeric)" if typ=="numeric" else ident(col)) for col,typ in cols]
        row="encode(sha256(convert_to(jsonb_build_array("+",".join(fields)+")::text,'UTF8')),'hex')"
        parts.append("SELECT json_build_array('"+table.replace("'","''")+"',count(*),encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE \"C\"),''),'UTF8')),'hex'))::text FROM (SELECT "+row+" AS h FROM "+ident(table)+") v")
    return dict((t,{"count":n,"sha256":h}) for t,n,h in map(json.loads,query(env," UNION ALL ".join(parts)).splitlines()))

def history(env,manifest):
    if query(env,"SELECT to_regclass('public._prisma_migrations') IS NULL")=="t":
        return set()
    raw=query(env,'SELECT json_build_array(migration_name,checksum,finished_at IS NOT NULL,rolled_back_at IS NOT NULL) FROM "_prisma_migrations" ORDER BY started_at')
    names=set()
    for name,digest,finished,rolled in map(json.loads,raw.splitlines()):
        require(name in manifest and digest in manifest[name], "Unknown migration or checksum mismatch")
        if rolled:
            raise Gate("Historical rolled-back entry requires operator review")
        require(finished and name not in names,"Failed or duplicate migration")
        names.add(name)
    return names

def check_data(env,columns):
    for table,col in [("Product","basePrice"),("Order","totalAmount"),("OrderItem","unitPrice"),("OrderItem","totalPrice")]:
        field=ident(col)
        require(query(env,"SELECT NOT EXISTS(SELECT 1 FROM "+ident(table)+" WHERE "+field+"::text IN ('NaN','Infinity','-Infinity') OR abs("+field+")>=1000000000000000000 OR round("+field+",6)<>"+field+")")=="t","Monetary precision or range mismatch")
    if any(c=="configurationTree" for c,_ in columns["Product"]):
        require(query(env,"""SELECT NOT EXISTS(SELECT 1 FROM "Product" WHERE "configurationTree" IS NOT NULL AND NOT ("configurationTree" @> '{"schemaVersion":2}'::jsonb))""")=="t","Unsupported stored configuration")
    require(query(env,"SELECT NOT EXISTS(SELECT 1 FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated)")=="t","Unvalidated constraint")

def prisma(args):
    cmd=[executable("node"),str(ROOT/"node_modules/prisma/build/index.js"),"migrate",*args,"--schema",str(ROOT/"apps/api/prisma/schema.prisma")]
    run_private(cmd,dict(clean_environment(),DATABASE_URL=os.environ["DIRECT_URL"],DIRECT_URL=os.environ["DIRECT_URL"],CHECKPOINT_DISABLE="1"))

def main(args):
    env=connection(args)
    policy=json.loads(POLICY.read_text())
    manifest=json.loads(MANIFEST.read_text())
    for name,accepted in manifest.items():
        require(sha((MIGRATIONS/name/"migration.sql").read_bytes()) in accepted,"Migration file differs from release manifest")
    require(set(manifest)=={p.parent.name for p in MIGRATIONS.glob("*/migration.sql")},"Migration inventory differs")
    before=history(env,manifest); signature=structure(env)
    previous=set(policy["historical_names"])
    stages={name:set(entries) for name,entries in policy["stage_migrations"].items()}
    stages.update(empty=set(),historic=previous,baseline_recorded=previous|{BASELINE},U1=set(manifest))
    stage=next((name for name,entries in stages.items() if before==entries),None)
    require(stage,"Unexpected migration state: review before continuing")
    expected=policy["structures"]["historic" if stage=="baseline_recorded" else stage]
    require(signature==expected,"Physical schema differs from independently rebuilt history")
    cols=schema_columns(env)
    if cols:
        check_data(env,cols)
    summarized={"initialStage":stage,"initialTables":len(cols)+int(stage!="empty"),"ledgerRows":len(before),"structureMatched":True,"precisionAndConfigurationPassed":True}
    if args.action=="check" or stage=="U1":
        return summarized
    require(args.write_freeze and args.restored_backup,"Verify maintenance window and tested rollback backup before apply")
    # The operator keeps writes fenced for the complete reconcile/deploy/compare sequence.
    control=subprocess.Popen([executable("psql"),"-X","-qAt","-v","ON_ERROR_STOP=1"],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
    try:
        control.stdin.write("SELECT pg_try_advisory_lock(659893994, 20261206);\n");control.stdin.flush()
        require(control.stdout.readline().strip()=="t","Another release operator holds the deployment lock")
        require(history(env,manifest)==before and structure(env)==signature,"Schema changed after preflight")
        old=fingerprint(env,cols)
        if stage=="historic":
            prisma(["resolve","--applied",BASELINE])
        prisma(["deploy"])
        require(history(env,manifest)==set(manifest) and structure(env)==policy["structures"]["U1"],"Final schema or ledger mismatch")
        require(old==fingerprint(env,cols),"Business row fingerprints changed; keep traffic fenced")
        check_data(env,schema_columns(env))
        summarized.update(finalStage="U1",preservedTables=len(old),preservedRows=sum(v["count"] for v in old.values()),businessSHA256=sha(json.dumps(old,sort_keys=True).encode()))
        return summarized
    finally:
        control.stdin.close();control.wait()

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("action",choices=("check","apply"))
    p.add_argument("--branch",default=PARENT)
    p.add_argument("--rehearsal",action="store_true")
    p.add_argument("--local",action="store_true")
    p.add_argument("--write-freeze",action="store_true")
    p.add_argument("--restored-backup",action="store_true")
    try:
        print(json.dumps(main(p.parse_args()),sort_keys=True))
    except (Gate,KeyError,OSError,ValueError) as err:
        print(str(err) if isinstance(err,Gate) else "Preflight configuration or execution failed",file=sys.stderr)
        sys.exit(1)
