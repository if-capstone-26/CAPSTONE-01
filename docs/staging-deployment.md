# Deployment staging ke VPS

Dokumen ini menyiapkan deployment staging CAPSTONE-01 pada satu VPS Ubuntu LTS. VPS provider tetap bebas dipilih. Tidak ada data produksi di staging; gunakan data demo hasil seed.

## Arsitektur

```text
GitHub Actions
  ├─ CI sukses pada main
  ├─ build dan push tiga image bertag sha-<commit> dan staging ke GHCR
  └─ SSH dengan host key yang dipin, salin konfigurasi, deploy image SHA

Internet
  ├─ HTTP :80 ─┐
  └─ HTTPS :443 ┴─> Caddy (TLS otomatis, Basic Auth)
                      ├─ /api/health ──────────────> backend:3000
                      ├─ /api/ingest/* ────────────> backend:3000
                      ├─ /api/* lain (Basic Auth) ─> backend:3000
                      └─ halaman lain (Basic Auth) > frontend:80

Backend ── jaringan Docker privat ──> PostgreSQL
Pipeline ML di luar VPS ── HTTPS + X-Api-Key ──> /api/ingest/runs
```

Database, backend, dan frontend tidak menerbitkan port ke host. Hanya proxy yang membuka port TCP 80 dan 443. Volume bernama menyimpan database serta sertifikat Caddy. Migrasi dijalankan oleh service satu kali sebelum backend dimulai.

Seed dan backend membaca CSV dari `ml/data` (daftar UKO serta data DPK, loan, CKPN, dan rasio). Image backend hanya dibangun dari folder `backend/`, jadi setiap deploy menyalin `ml/data` ke `/opt/capstone/ml/data` di VPS. Compose me-mount `/opt/capstone/ml` read-only ke `migrate` dan `backend` dengan `ML_DATA_DIR=/ml/data`. Perubahan CSV di `main` ikut tersalin pada deploy berikutnya; seed ulang diperlukan jika daftar UKO berubah.

## Prasyarat

- VPS Ubuntu LTS 64-bit dengan KVM, sudo, akses SSH, dan IPv4 publik.
- Domain atau subdomain yang dapat diberi DNS A record.
- Port TCP 22, 80, dan 443 dapat diakses.
- Repository GitHub dengan workflow `CI` yang sukses pada `main`.
- Akun organisasi diizinkan membuat package GHCR.

### Domain dan HTTPS

Belum ada domain bawaan pada konfigurasi ini. Dapatkan domain dari registrar yang dipilih tim, atau gunakan subdomain dari domain yang sudah dimiliki. Buat DNS A record, misalnya host `staging`, yang menunjuk ke IPv4 VPS. Nama `staging.example.com` pada berkas contoh hanya placeholder; ganti dengan domain sungguhan.

Nilai `STAGING_DOMAIN` di GitHub Environment dan `/opt/capstone/.env` harus sama dan hanya berisi nama host, tanpa `https://`. Periksa resolusi DNS sebelum deploy, misalnya dengan `dig +short <domain-asli>`.

Caddy mengurus sertifikat dan redirect HTTP ke HTTPS. HTTPS otomatis membutuhkan DNS yang sudah mengarah ke VPS dan port 80/443 terbuka dari internet. Jangan melayani Basic Auth melalui HTTP polos dan jangan memakai `localhost` untuk deployment VPS.

## Setup server satu kali

Jalankan setup melalui konsol provider atau akun admin. Jangan tutup sesi admin sampai login SSH baru sebagai `deploy` sudah diuji.

### 1. Buat akun deploy dan pasang kunci SSH

Buat pengguna tanpa password lokal, pasang public key khusus deploy ke `authorized_keys`, lalu berikan akses sudo. Contoh berikut dijalankan sebagai admin; ganti path public key sesuai proses tim.

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
sudo install -m 600 -o deploy -g deploy /path/yang-aman/staging-deploy.pub /home/deploy/.ssh/authorized_keys
sudo usermod -aG sudo deploy
```

Setelah Docker dipasang, masukkan pengguna ke grup `docker` agar workflow dapat menjalankan Compose tanpa password sudo:

```bash
sudo usermod -aG docker deploy
```

Keanggotaan grup `docker` memberi kemampuan setara root pada host. Batasi private key deploy dan akses GitHub Environment `staging` kepada anggota tim yang dipercaya.

Di `/etc/ssh/sshd_config.d/99-capstone-staging.conf`, pastikan login password dan root dinonaktifkan:

```text
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
```

Validasi lalu reload SSH:

```bash
sudo sshd -t
sudo systemctl reload ssh
```

Uji login `deploy` dengan kunci baru dari terminal lain sebelum menutup akses admin.

### 2. Firewall host

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

Jika provider punya firewall jaringan, izinkan port yang sama di sana. Docker dapat mengatur aturan firewall sendiri; karena itu Compose hanya boleh menerbitkan port proxy. Jangan menambahkan port database atau backend ke host. Lihat [catatan Docker tentang firewall dan UFW](https://docs.docker.com/engine/network/packet-filtering-firewalls/).

### 3. Docker Engine dan Compose plugin

Pasang Docker Engine dari repository apt resmi Docker, bukan convenience script. Ikuti langkah Ubuntu pada [dokumentasi Docker](https://docs.docker.com/engine/install/ubuntu/); paket yang diperlukan mencakup `docker-ce`, `docker-ce-cli`, `containerd.io`, `docker-buildx-plugin`, dan `docker-compose-plugin`.

Setelah instalasi:

```bash
sudo systemctl enable --now docker
sudo usermod -aG docker deploy
docker compose version
```

Keluar lalu login kembali sebagai `deploy` agar grup Docker baru berlaku.

### 4. Swap dan security updates

Periksa dahulu apakah VPS sudah memiliki swap dengan `swapon --show`. Jika belum, buat swap 2 GiB sekali saja:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
swapon --show
```

Ubuntu umumnya sudah mengaktifkan pembaruan keamanan otomatis. Pastikan `unattended-upgrades` aktif:

```bash
sudo apt update
sudo apt install unattended-upgrades
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

Lihat [dokumentasi automatic updates Ubuntu](https://ubuntu.com/server/docs/how-to/software/automatic-updates/).

### 5. Siapkan direktori dan environment server

```bash
sudo install -d -o deploy -g deploy -m 750 /opt/capstone
sudo install -d -o deploy -g deploy -m 700 /opt/capstone/backups
```

Salin contoh environment ke VPS dan edit **di server saja**:

```bash
scp infrastructure/staging/.env.staging.example deploy@<IPv4-VPS>:/opt/capstone/.env
ssh deploy@<IPv4-VPS>
nano /opt/capstone/.env
chmod 600 /opt/capstone/.env
```

Isi nilai sebenarnya hanya di server. Atur `STAGING_DOMAIN` sama dengan GitHub Environment variable. Pilih kredensial database yang kuat dan URL-safe; Compose memakai nilainya di connection URL PostgreSQL. Buat `BASIC_AUTH_HASH` dengan prompt interaktif Caddy:

```bash
docker run --rm -it caddy:2.11.7-alpine caddy hash-password
```

Simpan hasil hash pada `BASIC_AUTH_HASH` di `.env`, sebaiknya sebagai nilai single-quoted agar karakter `$` tetap literal, misalnya `BASIC_AUTH_HASH='$2a$...'`. Jangan memasukkan password Basic Auth atau hash ke GitHub variables atau file repository.

`INGEST_API_KEY` boleh kosong untuk menonaktifkan ingest. Saat kosong, backend menolak `POST /api/ingest/runs` dengan HTTP 403. Sebelum mengaktifkannya, konfirmasikan format dan masa berlaku key dengan tim ML.

## GitHub Actions setup

Buat GitHub Environment bernama `staging` di **Settings → Environments**. Simpan deployment credentials sebagai environment secrets:

| Secret | Isi |
| --- | --- |
| `STAGING_HOST` | IPv4 publik atau hostname SSH VPS |
| `STAGING_USER` | `deploy` |
| `STAGING_SSH_KEY` | Private key khusus deployment |
| `STAGING_KNOWN_HOSTS` | Baris host key yang sudah diverifikasi |

Ambil host key dari jaringan tepercaya, verifikasi fingerprint melalui konsol/provider VPS, lalu simpan baris `known_hosts` yang sudah diverifikasi. `ssh-keyscan -H <host>` dapat mengambil kandidat key, tetapi hasilnya harus diverifikasi sebelum disimpan. Workflow memakai `StrictHostKeyChecking=yes`; ia tidak mengambil key secara otomatis dan tidak mematikan pemeriksaan host.

Atur environment variables:

| Variable | Nilai |
| --- | --- |
| `STAGING_DOMAIN` | Domain staging asli, tanpa skema |
| `VITE_API_URL` | `/api` agar browser memakai proxy satu origin |
| `VITE_USER_ID` | ID user demo hasil seed yang berhak melihat UKO |

`VITE_USER_ID` ditanam ke bundle saat build dan mengirim header `X-User-Id`. Itu identitas demo, bukan autentikasi production. Jangan menyimpan secret pada variabel `VITE_*`.

Workflow membangun tiga image lowercase di GHCR:

- `ghcr.io/if-capstone-26/capstone-01-backend`
- `ghcr.io/if-capstone-26/capstone-01-frontend`
- `ghcr.io/if-capstone-26/capstone-01-migrate`

Setiap image mendapat tag `sha-<commit>` dan tag bergerak `staging`. `docker/metadata-action` menambahkan label OCI `org.opencontainers.image.source` yang menghubungkan package ke repository. Workflow menggunakan `GITHUB_TOKEN`; tidak ada PAT tetap yang disimpan di VPS.

Jika publish GHCR gagal dengan 403, periksa **Settings → Actions → General → Workflow permissions** agar workflow boleh menulis package, dan kebijakan organisasi tentang pembuatan package. Pastikan `packages: write` pada workflow tidak ditimpa kebijakan organisasi.

Pastikan proteksi branch `main` mewajibkan job CI yang relevan sebelum merge. Deployment otomatis hanya berjalan setelah workflow `CI` selesai dengan sukses pada `main`. Workflow manual hanya untuk operator setelah memastikan CI pada commit `main` yang dipilih sukses.

## Deploy pertama dan seed

Sebelum deploy pertama, pastikan:

1. DNS A record domain sudah menunjuk ke IPv4 VPS.
2. Port TCP 80 dan 443 dapat dicapai dari internet.
3. Nilai `STAGING_DOMAIN` pada Environment GitHub dan `/opt/capstone/.env` identik.
4. `BASIC_AUTH_USER`, `BASIC_AUTH_HASH`, kredensial PostgreSQL, dan SSH secrets sudah diisi.
5. `VITE_USER_ID` menunjuk ke user demo yang akan dibuat saat seed.

Push/merge ke `main` akan menjalankan CI; setelah CI sukses, `Deploy staging` checkout SHA persis dari CI run, membangun tiga image, menyalin konfigurasi ke `/opt/capstone`, login GHCR dengan `GITHUB_TOKEN` melalui SSH stdin, lalu deploy dan memeriksa `https://<domain-asli>/api/health`. Jika perlu menjalankan manual: **Actions → Deploy staging → Run workflow → main**, hanya setelah CI untuk commit itu sukses.

Setelah deploy awal dan migrasi selesai, seed database secara manual. Pada VPS, lakukan login GHCR baru terlebih dahulu bila kredensial workflow sudah tidak tersedia:

```bash
cd /opt/capstone
docker login ghcr.io --username <akun-GitHub-yang-diizinkan>
docker compose run --rm migrate npx prisma db seed
docker logout ghcr.io
```

`docker login` akan meminta token dengan akses `read:packages`. Jangan menaruh token pada command line atau `.env`; logout setelah operasi. Seed menyiapkan data demo dan menampilkan ID user. Jika ID user demo berbeda dari GitHub variable `VITE_USER_ID`, ubah variable tersebut dan jalankan ulang deployment agar frontend dibangun ulang.

Jika database staging masih berisi seed lama (kode UKO tidak sesuai CSV di `ml/data`), ambil backup lalu buat ulang volume database saja. Jangan memakai `docker compose down -v`, karena perintah itu juga menghapus volume sertifikat Caddy:

```bash
cd /opt/capstone
/opt/capstone/backup.sh
docker compose stop
docker compose rm -f db
docker volume rm capstone-staging_db_data
docker compose up -d
docker compose run --rm migrate npx prisma db seed
```

Buka `https://<domain-asli>` dan masukkan Basic Auth. `GET /api/health` tidak meminta Basic Auth. `/api/ingest/*` juga melewati Basic Auth agar pipeline ML di luar VPS dapat mengaksesnya, tetapi route ingest tetap memerlukan header `X-Api-Key`.

## Alur deploy normal dan rollback

Deploy normal berjalan otomatis setelah CI sukses pada `main`. Workflow memakai tag SHA untuk deployment, sementara tag `staging` tetap menunjuk build staging terbaru. Host memeriksa health melalui proxy, mencetak `docker compose ps`, dan hanya memangkas dangling images.

Untuk rollback, pilih tag `sha-<commit-lama>` dari GitHub Packages. Pada VPS, jalankan kedua perintah dengan tag yang sama:

```bash
cd /opt/capstone
IMAGE_TAG=sha-TAG_LAMA docker compose pull
IMAGE_TAG=sha-TAG_LAMA docker compose up -d --remove-orphans
```

Ganti `TAG_LAMA` dengan 12 karakter SHA yang ingin dipakai. Perintah `IMAGE_TAG=...` hanya berlaku untuk command tersebut; nilai `.env` tetap dipakai setelahnya. Untuk rollback menetap, ubah `IMAGE_TAG` di `/opt/capstone/.env` ke tag SHA lama. Perhatikan bahwa rollback image tidak otomatis membatalkan perubahan schema database; periksa kompatibilitas migrasi sebelum rollback backend.

## Backup dan restore database

Workflow menyalin `backup.sh` ke `/opt/capstone/backup.sh`. Script membuat dump gzip bertimestamp dalam `/opt/capstone/backups`, memakai lock agar backup cron tidak bertumpuk, memberi permission privat, dan menyimpan tujuh backup terbaru.

Jalankan manual:

```bash
/opt/capstone/backup.sh
```

Contoh cron setiap hari pukul 02:00 UTC, jalankan dengan pengguna `deploy`:

```cron
0 2 * * * /opt/capstone/backup.sh >> /opt/capstone/backup.log 2>&1
```

Simpan salinan backup terpisah dari VPS untuk pemulihan jika host hilang. Sebelum restore, ambil backup kondisi saat ini dan hentikan backend:

```bash
cd /opt/capstone
/opt/capstone/backup.sh
docker compose stop backend frontend proxy
```

Restore ke database baru yang belum ada agar data saat ini tetap tersedia jika verifikasi gagal. Ganti nama `caps01_restore_YYYYMMDD` dengan nama database unik:

```bash
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" caps01_restore_YYYYMMDD'
gzip -dc /opt/capstone/backups/capstone-db-YYYYMMDDTHHMMSSZ.sql.gz |
  docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d caps01_restore_YYYYMMDD'
```

Setelah data diverifikasi, ubah `POSTGRES_DB` di `/opt/capstone/.env` menjadi nama database hasil restore, lalu jalankan `docker compose up -d`. Jangan menjalankan `docker compose down -v` pada staging.

Setiap `docker compose pull` manual di server memerlukan login GHCR baru. Setelah selesai, jalankan `docker logout ghcr.io`.

## Log dan status

```bash
cd /opt/capstone
docker compose ps
docker compose logs --tail=100 proxy
docker compose logs --tail=100 backend
docker compose logs --tail=100 migrate
docker compose logs --tail=100 db
```

## Troubleshooting

| Gejala | Yang diperiksa |
| --- | --- |
| Workflow deploy tidak jalan | Pastikan nama workflow CI tetap `CI`, run dari `main`, dan kesimpulannya `success`. Manual dispatch hanya dari branch `main`. |
| GHCR push gagal 403 | Periksa `packages: write`, Workflow permissions, dan kebijakan package organisasi. |
| SSH gagal atau host key berubah | Pastikan secret key cocok dengan `authorized_keys`; verifikasi ulang fingerprint sebelum memperbarui `STAGING_KNOWN_HOSTS`. Jangan mematikan host key checking. |
| Caddy tidak mendapat sertifikat | Pastikan DNS A record sudah menuju IPv4 VPS, `STAGING_DOMAIN` cocok, serta 80/443 terbuka di UFW dan firewall provider. |
| Browser meminta Basic Auth terus-menerus | Periksa username/hash Caddy pada `.env`; hash bcrypt harus utuh dan nilai di `.env` single-quoted. |
| Backend tidak healthy | Lihat log `migrate`, `backend`, dan `db`; periksa credential database, migrasi, serta status PostgreSQL. |
| Ingest mendapat 403 | `INGEST_API_KEY` kosong membuat endpoint nonaktif (403). Konfirmasikan key dan header `X-Api-Key` dengan tim ML. |
| Ingest mendapat 401 | Key tidak cocok dengan `INGEST_API_KEY`; konfirmasikan format dan rotasi key bersama tim ML. |
| API dashboard mendapat 401/403 | Basic Auth melindungi `/api/*` selain health dan ingest. `X-User-Id` adalah identitas demo saja, bukan autentikasi. |
| Health check deployment timeout | Periksa DNS, sertifikat Caddy, `docker compose ps`, dan log proxy/backend. Workflow juga mencetak log service saat timeout. |

## Catatan keamanan staging

- Gunakan hanya data dummy/hasil seed. Jangan masukkan data atau kredensial nasabah.
- Header `X-User-Id` bukan autentikasi. Pertahankan Basic Auth untuk seluruh situs/API selain health dan ingest, atau tempatkan staging di balik VPN.
- Bypass Caddy untuk `/api/ingest/*` sengaja dibuat terpisah dan diberi komentar. Backend tetap mengunci endpoint dengan `X-Api-Key`. Menghapus dua baris bypass ingest di `Caddyfile` akan membuat ingest juga meminta Basic Auth.
- Pastikan tim ML menyetujui akses internet dan protokol `X-Api-Key`; rotasi `INGEST_API_KEY` jika key pernah terbuka.
- Jangan jalankan `docker compose down -v` pada staging. Volume database dan sertifikat bersifat persisten.
- Jangan menerbitkan port database/backend/frontend ke host atau mengandalkan UFW untuk menutupi port container yang sengaja dipublish.
