// Isolated fixtures only. This runner does not access the hosted database.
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
const check = (actual, expected) => {
  assert.deepEqual(actual, expected);
  checks++;
};
async function query(sql, args = []) {
  return (await db.query(sql, args)).rows;
}
async function rpc(name, args = []) {
  const placeholders = args.map((_, i) => "$" + (i + 1)).join(",");
  return (await query(`select public.${name}(${placeholders}) as value`, args))[0].value;
}
async function as(n, role = "authenticated") {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [n ? id(n) : ""]);
  await db.exec("set role " + role);
}
async function fails(fn, code) {
  try {
    await fn();
    assert.fail("Expected failure " + code);
  } catch (e) {
    check(e.code, code);
  }
}
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema gs_private;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create table public.profiles(user_id uuid primary key,display_name text);
 create table public.plans(code text primary key);
 create table public.organizations(id uuid primary key,name text,slug text unique,status text);
 create table public.organization_subscriptions(organization_id uuid primary key,plan_code text);
 create table gs_private.test_members(organization_id uuid,user_id uuid,roles text[],active boolean default true);
 create function gs_private.is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$select auth.uid()='00000000-0000-4000-8000-000000000001'::uuid$$;
 create function gs_private.has_org_role(p_org uuid,p_roles text[]) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from gs_private.test_members m join public.organizations o on o.id=m.organization_id where m.organization_id=p_org and m.user_id=auth.uid() and m.active and m.roles&&p_roles and o.status in ('active','trial'))$$;
 create function gs_private.is_member(p_org uuid) returns boolean language sql stable security definer set search_path='' as $$select gs_private.has_org_role(p_org,array['owner','manager','receptionist','professional'])$$;
 insert into public.plans values('essencial'),('profissional');`);
  for (let n = 1; n <= 6; n++) {
    await db.query("insert into auth.users values($1)", [id(n)]);
    await db.query("insert into public.profiles values($1,$2)", [id(n), "Pessoa " + n]);
  }
  await db.query(
    "insert into public.organizations values($1,'Alpha','alpha','active'),($2,'Beta','beta','active')",
    [id(10), id(20)],
  );
  await db.query(
    "insert into public.organization_subscriptions values($1,'profissional'),($2,'essencial')",
    [id(10), id(20)],
  );
  for (const [org, user, role] of [
    [10, 2, "owner"],
    [10, 3, "manager"],
    [10, 4, "receptionist"],
    [20, 5, "owner"],
    [10, 6, "professional"],
  ])
    await db.query(
      "insert into gs_private.test_members(organization_id,user_id,roles) values($1,$2,$3)",
      [id(org), id(user), [role]],
    );
  const sql = fs.readFileSync(new URL("../docs/sql/10_white_label.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);
  checks++;
  const state = () => rpc("gs_get_branding", [id(10)]);
  const action = (act, payload, rev, version = null, org = id(10)) =>
    rpc("gs_branding_action", [org, act, payload, rev, version]);
  await as(2);
  let s = await state();
  check(s.can_edit, false);
  check(s.revision, 0);
  await fails(() => action("save_draft", { display_name: "Alpha" }, 0), "42501");
  await fails(() => rpc("gs_set_brand_access", [id(10), true, 0]), "42501");
  await as(5);
  await fails(() => state(), "42501");
  await as(4);
  await fails(() => state(), "42501");
  await as(1);
  s = await rpc("gs_set_brand_access", [id(10), true, 0]);
  check(s.can_edit, true);
  check(s.revision, 1);
  await as(3);
  s = await state();
  check(s.can_edit, true);
  s = await action(
    "save_draft",
    { display_name: "Marca Alpha", primary_color: "#123456" },
    s.revision,
  );
  check(s.draft.display_name, "Marca Alpha");
  check(s.published.display_name, "");
  await as(null, "anon");
  let live = await rpc("gs_public_brand", ["alpha"]);
  check(live.display_name, "");
  await fails(() => rpc("gs_get_branding", [id(10)]), "42501");
  await fails(() => query("select * from public.branding_assets"), "42501");
  await fails(() => query("select gs_private.brand_effective($1)", [id(10)]), "42501");
  await as(3);
  s = await state();
  await fails(() => action("save_draft", { display_name: "Old" }, s.revision - 1), "40001");
  await fails(() => action("save_draft", { primary_color: "#ffffee" }, s.revision), "22023");
  await fails(() => action("save_draft", { website: "javascript:alert(1)" }, s.revision), "22023");
  await fails(() => action("save_draft", { roles: ["owner"] }, s.revision), "22023");
  await fails(() => action("save_draft", { hide_platform: true }, s.revision), "42501");
  await fails(() => action("save_draft", { logo_id: "not-a-uuid" }, s.revision), "22023");
  await fails(() => rpc("gs_upload_brand_asset", [id(10), "image/svg+xml", "PHN2Zz4="]), "22023");
  await fails(
    () =>
      rpc("gs_upload_brand_asset", [
        id(10),
        "image/png",
        Buffer.from("not a png picture").toString("base64"),
      ]),
    "22023",
  );
  await fails(
    () => rpc("gs_upload_brand_asset", [id(10), "image/png", "A".repeat(350001)]),
    "22023",
  );
  const png = Buffer.from("89504e470d0a1a0a00000000", "hex").toString("base64");
  const img = await rpc("gs_upload_brand_asset", [id(10), "image/png", png]);
  check(img.data_url, "data:image/png;base64," + png);
  await as(1);
  const otherImg = await rpc("gs_upload_brand_asset", [id(20), "image/png", png]);
  await as(3);
  s = await state();
  await fails(() => action("save_draft", { logo_id: otherImg.asset_id }, s.revision), "22023");
  s = await action("save_draft", { ...s.draft, logo_id: img.asset_id }, s.revision).catch(
    async (e) => {
      // Strip resolved preview fields, as the client must do.
      check(e.code, "22023");
      const { logo_data, logo_dark_data, icon_data, cover_data, ...raw } = s.draft;
      return action("save_draft", { ...raw, logo_id: img.asset_id }, s.revision);
    },
  );
  await as(null, "anon");
  check((await rpc("gs_public_brand", ["alpha"])).logo_data, null);
  await as(3);
  s = await state();
  s = await action("publish", null, s.revision);
  const first = s.published_version_id;
  check(s.published.display_name, "Marca Alpha");
  check(s.versions.length, 1);
  await as(null, "anon");
  live = await rpc("gs_public_brand", ["alpha"]);
  check(live.display_name, "Marca Alpha");
  check(live.logo_data, img.data_url);
  check(live.manager_can_edit, undefined);
  check(live.draft, undefined);
  check(live.events, undefined);
  await as(3);
  s = await state();
  s = await action("save_draft", { display_name: "Novo rascunho" }, s.revision);
  check(s.published.display_name, "Marca Alpha");
  s = await action("restore_version", null, s.revision, first);
  check(s.draft.display_name, "Marca Alpha");
  check(s.published_version_id, first);
  s = await action("restore_default", null, s.revision);
  check(s.published.display_name, "");
  check(s.versions.length, 2);
  s = await action("restore_version", null, s.revision, first);
  s = await action("publish", null, s.revision);
  check(s.published.display_name, "Marca Alpha");
  check(s.versions.length, 3);
  await fails(() => action("restore_version", null, s.revision, first, id(20)), "42501");
  await as(5);
  const beta = await rpc("gs_get_branding", [id(20)]);
  check(beta.draft.display_name, "");
  check(beta.features.theme, false);
  await fails(() => rpc("gs_live_brand", [id(10)]), "42501");
  await as(1);
  let plans = await rpc("gs_get_brand_plans");
  let pro = plans.find((p) => p.plan_code === "profissional");
  await fails(
    () => rpc("gs_set_brand_plan", ["profissional", { theme: true }, pro.revision]),
    "22023",
  );
  plans = await rpc("gs_set_brand_plan", [
    "profissional",
    { identity: false, theme: false, page: false, hide_platform: false, custom_domain: false },
    pro.revision,
  ]);
  await as(null, "anon");
  live = await rpc("gs_public_brand", ["alpha"]);
  check(live.display_name, "");
  check(live.logo_data, null);
  check(live.primary_color, "#832332");
  await as(1);
  s = await state();
  s = await rpc("gs_set_brand_access", [id(10), false, s.revision]);
  await as(3);
  await fails(() => action("publish", null, s.revision), "42501");
  await fails(() => rpc("gs_upload_brand_asset", [id(10), "image/png", png]), "42501");
  await as(1);
  await db.exec("reset role");
  await db.query("update public.organizations set status='suspended' where id=$1", [id(10)]);
  await as(null, "anon");
  check(await rpc("gs_public_brand", ["alpha"]), null);
  check(await rpc("gs_public_brand", ["unknown"]), null);
  await db.exec("reset role");
  const verification = await query(
    fs.readFileSync(new URL("../docs/sql/11_verificar_white_label.sql", import.meta.url), "utf8"),
  );
  check(verification[0].resultado, "OK");
  check(verification[0].verificacoes_com_erro, []);
  console.log(`${checks} verificações white label passaram em fixtures locais.`);
} finally {
  await db.close();
}
