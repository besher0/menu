"""Upgrade and restore a clone owned by the disposable editor test runner."""
import hashlib
import json
import subprocess


def rehearse(base, exe, env, db, scratch, migration):
    clone = db + '_upgrade'
    restored = db + '_restored'

    def query(database, sql):
        return subprocess.check_output([*map(str, base), '-d', database, '-At', '-c', sql], env=env).decode().strip()

    def fingerprint(database):
        tables = ['Restaurant', 'Category', 'Product', 'ProductImage', 'MediaAsset',
                  'MealDetailLibraryItem', 'Order', 'OrderItem']
        return {t: hashlib.sha256(query(database, f'''SELECT (to_jsonb(t)-'marketId')::text FROM "{t}" t ORDER BY id''').encode()).hexdigest() for t in tables}

    query('postgres', f'CREATE DATABASE {clone} TEMPLATE {db}')
    query(clone, '''INSERT INTO "Product" (id,"restaurantId","categoryId",name,slug,"basePrice",currency,"configurationVersion","configurationTree",nutrition,"updatedAt")
        VALUES ('migration-v2','migration-r','migration-c','Configured','configured',10,'SYP',1,
        '{"schemaVersion":2,"productId":"migration-v2","revision":1,"basePrice":"10","groups":[]}',
        '{"details":[{"libraryId":"migration-detail","label":"Original","value":"350 g"}]}',now());
        INSERT INTO "Order" (id,"restaurantId","totalAmount",currency,status,"cartSnapshot","whatsappMessage")
        VALUES ('history','migration-r',20,'SYP','SENT_TO_WHATSAPP','{"version":1,"quantity":2}','Synthetic historical order');
        INSERT INTO "OrderItem" (id,"orderId","productId",name,quantity,"unitPrice","totalPrice")
        VALUES ('history-line','history','migration-v2','Configured',2,10,20);''')
    before = fingerprint(clone)
    flags = list(map(str, base[base.index('-h'):]))
    backup = scratch / 'pre-market.synthetic.dump'
    subprocess.run([exe('pg_dump'), *flags, '-d', clone, '-Fc', '-f', backup], env=env, check=True)
    subprocess.run([*map(str, base), '-d', clone, '-f', migration], env=env, check=True, stdout=subprocess.DEVNULL)
    assert before == fingerprint(clone)
    assert query(clone, '''SELECT count(*) FROM pg_constraint WHERE confrelid='"Market"'::regclass AND contype='f' ''') == '3'
    assert query(clone, '''SELECT count(*) FROM "Market"''') == '0'
    query(clone, """BEGIN;
        INSERT INTO "Market"(id,code,name) VALUES ('m1','S1','Synthetic one'),('m2','S2','Synthetic two');
        DO $$ BEGIN
          BEGIN
            INSERT INTO "Market"(id,code,name) VALUES ('m3','S1','Duplicate');
            RAISE EXCEPTION 'Duplicate market code accepted';
          EXCEPTION WHEN unique_violation THEN NULL; END;
          BEGIN
            UPDATE "Restaurant" SET "marketId"='absent' WHERE id='migration-r';
            RAISE EXCEPTION 'Invalid market accepted';
          EXCEPTION WHEN foreign_key_violation THEN NULL; END;
        END $$;
        INSERT INTO "IngredientLibraryItem"(id,"marketId","adminName","adminNameNormalized","displayName","updatedAt")
          VALUES ('i1','m1','Mint','mint','Mint',now()),('i2','m2','Mint','mint','Mint',now());
        DO $$ BEGIN
          BEGIN
            INSERT INTO "IngredientLibraryItem"(id,"marketId","adminName","adminNameNormalized","displayName","updatedAt")
              VALUES ('i3','m1','Mint','mint','Mint',now());
            RAISE EXCEPTION 'Duplicate name accepted within market';
          EXCEPTION WHEN unique_violation THEN NULL; END;
        END $$;
        ROLLBACK;""")
    query('postgres', f'CREATE DATABASE {restored}')
    subprocess.run([exe('pg_restore'), *flags, '-d', restored, '--exit-on-error', backup], env=env, check=True)
    assert fingerprint(restored) == before
    assert query(restored, '''SELECT to_regclass('"Market"') IS NULL''') == 't'
    (scratch / 'i1-upgrade-restore.json').write_text(json.dumps({
        'preA4Fixture': True, 'sameHashesAfterUpgradeAndRestore': before,
        'marketForeignKeys': 3, 'marketCodeAndScopedNameConstraints': True, 'priorSchemaRestored': True,
        'backupSha256': hashlib.sha256(backup.read_bytes()).hexdigest()}, indent=2))
