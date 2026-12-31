-- Jalankan sekali di proyek Supabase (SQL Editor) sebelum mengisi SUPABASE_URL dan SUPABASE_SECRET_KEY.
-- Penyimpanan dokumen JSON untuk akun kelas. Hanya dibaca dan ditulis oleh server (secret key):
-- RLS aktif tanpa kebijakan, jadi kunci publik tidak bisa membaca apa pun.
create table public.dokumen (
  path text collate "C" primary key,
  isi jsonb not null,
  versi text not null
);

alter table public.dokumen enable row level security;

revoke all on table public.dokumen from anon, authenticated;
grant select, insert, update, delete on table public.dokumen to service_role;
