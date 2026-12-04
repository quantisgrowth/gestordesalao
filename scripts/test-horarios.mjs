// Isolated PostgreSQL fixtures; never connects to a hosted project.
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(
  process.env.PGLITE_MODULE_PATH
    ? pathToFileURL(process.env.PGLITE_MODULE_PATH).href
    : "@electric-sql/pglite"
);
const db = new PGlite();
let checks = 0;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const check = (a, b) => {
  assert.deepEqual(a, b);
  checks++;
};
async function fail(fn, code) {
  try {
    await fn();
    assert.fail("Expected " + code);
  } catch (e) {
    assert.equal(e.code, code, e.message);
    checks++;
  }
}
async function as(n, role = "authenticated") {
  await db.exec("reset role");
  await q("select set_config('request.jwt.claim.sub',$1,false)", [n ? id(n) : ""]);
  await db.exec("set role " + role);
}
async function rpc(name, args) {
  return (
    await q(`select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")}) as v`, args)
  )[0].v;
}
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema gs_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create table organizations(id uuid primary key,timezone text,status text);
 create table professionals(id uuid primary key,organization_id uuid references organizations,active boolean);
 create table profiles(user_id uuid primary key,display_name text);
 create table settings(organization_id uuid primary key,buffer_minutes int);
 create table working_hours(id uuid primary key,organization_id uuid not null references organizations,professional_id uuid not null references professionals,weekday smallint not null check(weekday between 0 and 6),start_time time not null,end_time time not null check(end_time>start_time));
 create table time_blocks(id uuid primary key,organization_id uuid not null references organizations,professional_id uuid references professionals,start_at timestamptz not null,end_at timestamptz not null,reason text);
 create table appointments(id uuid primary key,organization_id uuid,professional_id uuid,start_at timestamptz,end_at timestamptz,status text);
 create table queue_entries(organization_id uuid,assigned_professional_id uuid,status text);
 create table gs_private.test_members(organization_id uuid,user_id uuid,roles text[],active boolean default true);
 create function gs_private.has_org_role(p_org uuid,p_roles text[]) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from gs_private.test_members m join public.organizations o on o.id=m.organization_id where m.organization_id=p_org and m.user_id=auth.uid() and m.active and m.roles&&p_roles and o.status in ('active','trial'))$$;
 alter table working_hours enable row level security;alter table time_blocks enable row level security;
 grant select,insert,update,delete on working_hours,time_blocks to authenticated;
 alter table working_hours add constraint one_period_per_day unique(organization_id,professional_id,weekday);
 grant insert(weekday),update(start_time) on working_hours to authenticated;
 grant insert(reason),update(reason) on time_blocks to authenticated;`);
  await q(
    "insert into organizations values($1,'America/Sao_Paulo','active'),($2,'America/New_York','active')",
    [id(10), id(20)],
  );
  await q("insert into professionals values($1,$2,true),($3,$4,true),($5,$2,false),($6,$2,true)", [
    id(11),
    id(10),
    id(21),
    id(20),
    id(12),
    id(13),
  ]);
  await q("insert into settings values($1,5),($2,0)", [id(10), id(20)]);
  for (const [org, user, role] of [
    [10, 1, "owner"],
    [10, 2, "manager"],
    [10, 3, "receptionist"],
    [10, 4, "professional"],
    [20, 5, "owner"],
  ])
    await q("insert into gs_private.test_members values($1,$2,$3,true)", [
      id(org),
      id(user),
      [role],
    ]);
  await q(
    "insert into appointments values($1,$2,$3,'2099-01-05T06:00Z','2099-01-05T07:00Z','confirmed')",
    [id(90), id(10), id(12)],
  );
  const sql = fs.readFileSync(
    new URL("../docs/sql/12_horarios_e_bloqueios.sql", import.meta.url),
    "utf8",
  );
  await db.exec(sql);
  await db.exec(sql);
  checks++;
  check((await q("select status from appointments where id=$1", [id(90)]))[0].status, "confirmed");
  await q("update appointments set status='checked_in' where id=$1", [id(90)]);
  check((await q("select status from appointments where id=$1", [id(90)]))[0].status, "checked_in");
  await q("update appointments set status='cancelled' where id=$1", [id(90)]);
  check((await q("select status from appointments where id=$1", [id(90)]))[0].status, "cancelled");
  const state = (org = 10, pro = 11, from = "2099-01-01", to = "2099-12-31") =>
    rpc("gs_get_professional_schedule", [id(org), id(pro), from, to]);
  const week = [
    { weekday: 1, start_time: "09:00", end_time: "12:00" },
    { weekday: 1, start_time: "13:00", end_time: "18:00" },
  ];
  const save = (w, rev, org = 10, pro = 11) =>
    rpc("gs_save_working_week", [id(org), id(pro), w, rev]);
  const block = (n, start, end, rev, org = 10, pro = 11) =>
    rpc("gs_save_time_block", [id(org), id(pro), id(n), start, end, "Ausência", rev]);
  const remove = (n, rev, org = 10, pro = 11) =>
    rpc("gs_delete_time_block", [id(org), id(pro), id(n), rev]);
  await as(0, "anon");
  await fail(() => state(), "42501");
  await fail(() => save([], 0), "42501");
  await as(5);
  await fail(() => state(), "42501");
  await fail(() => save([], 0), "42501");
  await as(3);
  check((await state()).revision, 0);
  await fail(() => save(week, 0), "42501");
  check((await state()).events, []);
  await as(4);
  check((await state()).intervals, []);
  await fail(() => block(30, "2099-01-05T09:00", "2099-01-05T10:00", 0), "42501");
  await as(1);
  await fail(() => state(10, 21), "42501");
  await fail(() => save(week, 0, 10, 12), "22023");
  await fail(() => save([{}], 0), "22023");
  await fail(() => save([{ weekday: 1, start_time: "09:00", end_time: "08:00" }], 0), "22023");
  await fail(
    () => save([...week, { weekday: 1, start_time: "11:00", end_time: "14:00" }], 0),
    "22023",
  );
  check(await save(week, 0), 2);
  let s = await state();
  check(s.intervals.length, 2);
  check(s.revision, 2);
  check(s.events.length, 2);
  await db.exec("reset role");
  const originalIds = await q("select id from working_hours order by id");
  await as(1);
  check(await save(week, 2), 2);
  await db.exec("reset role");
  check(await q("select id from working_hours order by id"), originalIds);
  await db.exec(sql);
  await as(1);
  check((await state()).revision, 2);
  await fail(() => save([], 0), "40001");
  await fail(() => q("update working_hours set start_time='08:00'"), "42501");
  await fail(() => q("insert into working_hours(weekday) values(2)"), "42501");
  await fail(() => q("update time_blocks set reason='x'"), "42501");
  await fail(
    () => q("select gs_private.schedule_local_instant($1,$2)", ["2099-01-01T09:00", "UTC"]),
    "42501",
  );
  await db.exec("reset role");
  // 2099-01-05 is a Monday. UTC-3 and a five-minute buffer.
  check((await q("select extract(dow from date '2099-01-05') as dow"))[0].dow, "1");
  await q(
    "insert into appointments values($1,$2,$3,'2099-01-05T12:00Z','2099-01-05T12:30Z','confirmed')",
    [id(40), id(10), id(11)],
  );
  checks++;
  await fail(
    () =>
      q(
        "insert into appointments values($1,$2,$3,'2099-01-05T15:00Z','2099-01-05T15:30Z','confirmed')",
        [id(41), id(10), id(11)],
      ),
    "P0001",
  );
  await fail(
    () =>
      q(
        "insert into appointments values($1,$2,$3,'2099-01-05T20:30Z','2099-01-05T21:00Z','confirmed')",
        [id(41), id(10), id(11)],
      ),
    "P0001",
  );
  await fail(
    () =>
      q(
        "insert into appointments values($1,$2,$3,'2099-01-05T12:30Z','2099-01-05T13:00Z','confirmed')",
        [id(41), id(10), id(11)],
      ),
    "P0001",
  );
  await q(
    "insert into appointments values($1,$2,$3,'2099-01-05T12:35Z','2099-01-05T13:00Z','confirmed')",
    [id(41), id(10), id(11)],
  );
  checks++;
  await as(1);
  await fail(() => save([], 2), "P0001");
  check((await state()).revision, 2);
  await fail(() => block(30, "2099-01-05T09:30", "2099-01-05T10:00", 2), "P0001");
  check(await block(30, "2099-01-05T10:05", "2099-01-05T11:00", 2), id(30));
  s = await state();
  check(s.revision, 3);
  check(s.blocks[0].start_at, "2099-01-05T13:05:00+00:00");
  await fail(() => block(31, "2099-01-05T10:30", "2099-01-05T11:30", 3), "P0001");
  await fail(() => block(30, "2099-01-05T11:00", "2099-01-05T12:00", 2), "40001");
  await db.exec("reset role");
  await fail(
    () =>
      q(
        "insert into appointments values($1,$2,$3,'2099-01-05T13:10Z','2099-01-05T13:30Z','confirmed')",
        [id(42), id(10), id(11)],
      ),
    "P0001",
  );
  await q(
    "insert into time_blocks values($1,$2,null,'2099-01-06T12:00Z','2099-01-06T13:00Z','Geral')",
    [id(32), id(10)],
  );
  await as(1);
  check((await state()).revision, 4);
  check((await state()).blocks.length, 2);
  await fail(() => remove(32, 4), "40001");
  await fail(() => block(33, "2099-01-06T09:30", "2099-01-06T10:30", 4), "P0001");
  check(await remove(30, 4), id(30));
  s = await state();
  check(s.revision, 5);
  check(s.events[0].action, "time_blocks_delete");
  await fail(() => remove(30, 4), "40001");
  check(await block(30, "2099-01-07T00:00", "2099-01-09T00:00", 5), id(30));
  check((await state()).revision, 6);
  await as(2);
  check(await remove(30, 6), id(30));
  check((await state()).revision, 7);
  await as(5);
  await fail(() => block(50, "2099-03-08T02:30", "2099-03-08T04:00", 0, 20, 21), "22023");
  // Explicit known DST transitions in 2030 (future to this project's 2026 date).
  await fail(() => block(50, "2030-03-10T02:30", "2030-03-10T04:00", 0, 20, 21), "22023");
  await fail(() => block(50, "2030-11-03T01:30", "2030-11-03T03:00", 0, 20, 21), "22023");
  check(await block(50, "2099-01-10T09:00", "2099-01-10T10:00", 0, 20, 21), id(50));
  check((await state(20, 21)).blocks[0].start_at, "2099-01-10T14:00:00+00:00");
  check(await save([{ weekday: 1, start_time: "00:00", end_time: "24:00" }], 1, 20, 21), 2);
  await db.exec("reset role");
  await q("insert into queue_entries values($1,$2,$3)", [id(10), id(13), "in_service"]);
  await as(1);
  await fail(() => save([], 1, 10, 13), "P0001"); // global block previously incremented this professional's revision
  await db.exec("reset role");
  let now = (
    await q(
      "select to_char(now() at time zone 'America/Sao_Paulo'-interval '1 minute','YYYY-MM-DD\"T\"HH24:MI:SS') as st,to_char(now() at time zone 'America/Sao_Paulo'+interval '1 hour','YYYY-MM-DD\"T\"HH24:MI:SS') as en",
    )
  )[0];
  await as(1);
  await fail(() => block(60, now.st, now.en, 1, 10, 13), "P0001");
  await db.exec("reset role");
  await q("delete from queue_entries");
  await as(1);
  check(await save([], 1, 10, 13), 1);
  // Cancelled appointments do not prevent blocks; unchanged legacy records remain editable.
  await db.exec("reset role");
  await q("update appointments set status='cancelled' where id=$1", [id(40)]);
  await as(1);
  check(await block(70, "2099-01-05T09:00", "2099-01-05T09:35", 7), id(70));
  await fail(() => state(10, 11, "2099-01-01", "2101-01-01"), "22023");
  await db.exec("reset role");
  check(
    (
      await q(
        "select has_table_privilege('authenticated','gs_private.schedule_events','SELECT') as allowed",
      )
    )[0].allowed,
    false,
  );
  const verify = await q(
    fs.readFileSync(new URL("../docs/sql/13_verificar_horarios.sql", import.meta.url), "utf8"),
  );
  for (const value of Object.values(verify[0])) check(value, "OK");
  console.log(
    `${checks} checks passed: schedules, permissions, revisions, conflicts, timezone, DST and audit.`,
  );
} finally {
  await db.close();
}
