create table if not exists users(
  id serial primary key, username text unique not null, password_hash text not null,
  name text, role text not null check (role in ('instalador','supervisor','admin')));
create table if not exists sites(
  id char(5) primary key, name text, extra jsonb not null default '{}',
  drive_folder_id text, drive_phase1_id text, drive_phase2_id text, created_at timestamptz default now());
create table if not exists evidences(
  site_id char(5) references sites(id) on delete cascade, phase int not null, idx int not null,
  final_name text not null, drive_file_id text, drive_url text, mime text, size int,
  uploaded_by text, uploaded_at timestamptz default now(), primary key(site_id,phase,idx));
