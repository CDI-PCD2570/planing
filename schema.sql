-- รันทั้งไฟล์ใน Supabase Dashboard > SQL Editor (รันซ้ำได้)

create table if not exists public.projects (
    id             text primary key check (id ~ '^PRJ-[A-Za-z0-9-]+$'),
    title          text not null,
    activity       text not null default '',
    department     text not null,
    updated_at     date not null default current_date,
    progress_stage text not null,
    status         text not null check (status in ('รอดำเนินการ','กำลังดำเนินการ','เสร็จสิ้น','ล่าช้ากว่าแผน')),
    execution_type text not null default '',
    closing_type   text not null default '',
    details        text not null default '',
    history        jsonb not null default '[]'::jsonb
);

create table if not exists public.project_catalog (
    project           text primary key,
    activities        jsonb not null default '[]'::jsonb,
    locked_department text,
    sort_order        integer not null default 0,
    updated_at        timestamptz not null default now()
);

-- สิทธิ์การเข้าถึง
-- คำเตือน: ชุดนี้ให้ทุกคนที่เปิดเว็บได้ อ่าน/เพิ่ม/แก้ไข ได้โดยไม่ต้องล็อกอิน
alter table public.projects        enable row level security;
alter table public.project_catalog enable row level security;

grant select, insert, update, delete on public.projects to anon, authenticated;
grant select, insert, update on public.project_catalog to anon, authenticated;

drop policy if exists "projects_open" on public.projects;
create policy "projects_open" on public.projects
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "catalog_read" on public.project_catalog;
create policy "catalog_read" on public.project_catalog
    for select to anon, authenticated using (true);

drop policy if exists "catalog_insert" on public.project_catalog;
create policy "catalog_insert" on public.project_catalog
    for insert to anon, authenticated with check (true);

drop policy if exists "catalog_update" on public.project_catalog;
create policy "catalog_update" on public.project_catalog
    for update to anon, authenticated using (true) with check (true);

-- Realtime
do $$
declare t text;
begin
    foreach t in array array['projects','project_catalog'] loop
        if not exists (select 1 from pg_publication_tables
                       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
            execute format('alter publication supabase_realtime add table public.%I', t);
        end if;
    end loop;
end $$;
