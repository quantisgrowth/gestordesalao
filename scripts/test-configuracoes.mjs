// Isolated PostgreSQL fixtures. Never connects to the hosted project.
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(
  process.env.PGLITE_MODULE_PATH
    ? pathToFileURL(process.env.PGLITE_MODULE_PATH).href
    : "@electric-sql/pglite"
);
const db = new PGlite();
const sql = fs.readFileSync(
  new URL("../docs/sql/08_configuracoes_gestor.sql", import.meta.url),
  "utf8",
);
let checks = 0;
const check = (value, expected) => {
  assert.deepEqual(value, expected);
  checks++;
};
async function fail(query, code) {
  try {
    await db.exec(query);
    assert.fail("Expected rejection");
  } catch (e) {
    check(e.code, code);
  }
}
try {
  await db.exec(`
 create role authenticated;create role anon;
 create table public.organizations(id int primary key,name text,slug text unique,address text,contact_phone text,timezone text,status text);
 create table public.settings(organization_id int primary key,specific_queue_enabled boolean,any_available_queue_enabled boolean,
 online_booking_enabled boolean,public_page_enabled boolean,public_queue_enabled boolean,
 buffer_minutes int,call_response_minutes int not null default 5 check(call_response_minutes=5),lateness_minutes int,
 cancellation_hours int,minimum_booking_lead_minutes int,maximum_booking_horizon_days int);
 insert into public.organizations(id,name,slug) values(1,'Alpha','alpha'),(2,'Beta','beta');
 insert into public.settings(organization_id) values(1),(2);
 alter table public.organizations enable row level security;alter table public.settings enable row level security;
 grant select on public.organizations,public.settings to authenticated;
 create policy org_read on public.organizations for select to authenticated using(true);
 create policy settings_read on public.settings for select to authenticated using(true);
 create policy org_update on public.organizations for update to authenticated
 using(id=nullif(current_setting('test.org',true),'')::int and current_setting('test.role',true) in ('owner','manager'))
 with check(id=nullif(current_setting('test.org',true),'')::int and current_setting('test.role',true) in ('owner','manager'));
 create policy settings_update on public.settings for update to authenticated
 using(organization_id=nullif(current_setting('test.org',true),'')::int and current_setting('test.role',true) in ('owner','manager'))
 with check(organization_id=nullif(current_setting('test.org',true),'')::int and current_setting('test.role',true) in ('owner','manager'));
 `);
  await db.exec(sql);
  await db.exec(sql);
  checks++;
  await db.exec("set role authenticated;set test.org='1';set test.role='manager'");
  check(
    (
      await db.query(
        "update public.organizations set slug='alpha-nova',name='Alpha nova' where id=1 returning slug",
      )
    ).rows,
    [{ slug: "alpha-nova" }],
  );
  check(
    (
      await db.query(
        "update public.settings set call_response_minutes=12 where organization_id=1 returning call_response_minutes",
      )
    ).rows,
    [{ call_response_minutes: 12 }],
  );
  check(
    (await db.query("update public.organizations set name='Outra empresa' where id=2 returning id"))
      .rows,
    [],
  );
  check(
    (
      await db.query(
        "update public.settings set call_response_minutes=15 where organization_id=2 returning organization_id",
      )
    ).rows,
    [],
  );
  await fail("update public.settings set call_response_minutes=0 where organization_id=1", "23514");
  await fail(
    "update public.settings set call_response_minutes=61 where organization_id=1",
    "23514",
  );
  await fail("update public.organizations set status='active' where id=1", "42501");
  await fail("update public.settings set organization_id=3 where organization_id=1", "42501");
  await fail("update public.organizations set slug='beta' where id=1", "23505");
  for (const role of ["receptionist", "professional"]) {
    await db.query("select set_config('test.role',$1,false)", [role]);
    check(
      (await db.query("update public.organizations set name='Sem acesso' where id=1 returning id"))
        .rows,
      [],
    );
    check(
      (
        await db.query(
          "update public.settings set buffer_minutes=10 where organization_id=1 returning organization_id",
        )
      ).rows,
      [],
    );
  }
  await db.exec("set test.role='owner'");
  check(
    (
      await db.query(
        "update public.settings set public_page_enabled=true where organization_id=1 returning public_page_enabled",
      )
    ).rows,
    [{ public_page_enabled: true }],
  );
  await db.exec("reset role;set role anon");
  await fail("select * from public.settings", "42501");
  await db.exec(
    "reset role;alter table public.settings add constraint unexpected_window check(call_response_minutes<45)",
  );
  await fail(sql, "P0001");
  await db.exec("rollback");
  check(
    (
      await db.query(
        "select count(*)::int as count from pg_constraint where conname='unexpected_window'",
      )
    ).rows,
    [{ count: 1 }],
  );
  console.log(
    `${checks} verificações de SQL passaram em fixtures locais (não é homologação do banco hospedado).`,
  );
} finally {
  await db.close();
}
