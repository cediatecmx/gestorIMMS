create table if not exists users(
  id serial primary key, username text unique not null, password_hash text not null,
  name text, role text not null check (role in ('instalador','supervisor','admin')));
create table if not exists sites(
  id char(5) primary key, name text, drive_folder_id text, drive_phase1_id text, drive_phase2_id text, created_at timestamptz default now());
alter table sites add column if not exists ooad text;
alter table sites add column if not exists domicilio text;
alter table sites add column if not exists contrato text;
alter table sites add column if not exists cuenta text;
alter table sites add column if not exists municipio text;
alter table sites add column if not exists localidad text;
alter table sites add column if not exists cp text;
alter table sites add column if not exists lat text;
alter table sites add column if not exists lng text;
create table if not exists site_plan(
  user_id int references users(id) on delete cascade, site_id char(5) references sites(id) on delete cascade,
  data jsonb not null default '{}', primary key(user_id,site_id));
create table if not exists evidences(
  site_id char(5) references sites(id) on delete cascade, phase int not null, idx int not null,
  final_name text not null, drive_file_id text, drive_url text, mime text, size int,
  uploaded_by text, uploaded_at timestamptz default now(), primary key(site_id,phase,idx));
