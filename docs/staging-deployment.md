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
  └─ HTTPS :443 ┴─> Caddy (TLS otomatis)
                      ├─ /api/* ─────> backend:3000 (token login, X-Api-Key untuk ingest)
                      └─ halaman lain > frontend:80 (halaman login aplikasi)

Backend ── jaringan Docker privat ──> PostgreSQL
Pipeline ML di luar VPS ── HTTPS + X-Api-Key ──> /api/ingest/runs
```

Database, backend, dan frontend tidak menerbitkan port ke host. Hanya proxy yang membuka port TCP 80 dan 443. Volume bernama menyimpan database serta sertifikat Caddy. Service `migrate` berjalan satu kali di setiap deploy sebelum backend dimulai. Service ini menjalankan `prisma migrate deploy` lalu `prisma db seed`.

Seed dan backend membaca CSV dari `ml/data` (daftar UKO serta data DPK, loan, CKPN, dan rasio). Image backend hanya dibangun dari folder `backend/`, jadi setiap deploy menyalin `ml/data` ke `/opt/capstone/ml/data` di VPS. Compose me-mount `/opt/capstone/ml-live` (data terakhir yang lolos pemeriksaan) read-only ke `migrate` dan `backend` dengan `ML_DATA_DIR=/ml/data`. Perubahan CSV di `main` ikut tersalin pada deploy berikutnya; daftar UKO baru ikut ter-seed pada deploy yang sama. Cara memperbarui data dijelaskan di bagian [Memperbarui data CSV](#memperbarui-data-csv).

## Prasyarat

- VPS Ubuntu LTS 64-bit dengan KVM, sudo, akses SSH, dan IPv4 publik.
- Domain atau subdomain yang dapat diberi DNS A record.
- Port TCP 22, 80, dan 443 dapat diakses.
- Repository GitHub dengan workflow `CI` yang sukses pada `main`.
- Akun organisasi diizinkan membuat package GHCR.

### Domain dan HTTPS

Belum ada domain bawaan pada konfigurasi ini. Dapatkan domain dari registrar yang dipilih tim, atau gunakan subdomain dari domain yang sudah dimiliki. Buat DNS A record, misalnya host `staging`, yang menunjuk ke IPv4 VPS. Nama `staging.example.com` pada berkas contoh hanya placeholder; ganti dengan domain sungguhan.

Nilai `STAGING_DOMAIN` di GitHub Environment dan `/opt/capstone/.env` harus sama dan hanya berisi nama host, tanpa `https://`. Periksa resolusi DNS sebelum deploy, misalnya dengan `dig +short <domain-asli>`.

Caddy mengurus sertifikat dan redirect HTTP ke HTTPS. HTTPS otomatis membutuhkan DNS yang sudah mengarah ke VPS dan port 80/443 terbuka dari internet. Jangan melayani login melalui HTTP polos dan jangan memakai `localhost` untuk deployment VPS.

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

Isi nilai sebenarnya hanya di server. Atur `STAGING_DOMAIN` sama dengan GitHub Environment variable. Pilih kredensial database yang kuat dan URL-safe; Compose memakai nilainya di connection URL PostgreSQL.
Staging tidak memakai Basic Auth. Satu-satunya sign in adalah halaman login aplikasi. Kalau `.env` lama masih berisi `BASIC_AUTH_USER` dan `BASIC_AUTH_HASH`, keduanya boleh dihapus karena tidak dibaca lagi.

`SEED_PASSWORD` adalah password semua akun demo di halaman login. Kalau kosong, seed memakai password default `Demo1234!` yang tertulis di repository. Untuk staging yang dibagikan ke luar tim, isi dengan password sendiri dan bagikan lewat kanal privat. Karena seed berjalan di setiap deploy, perubahan `SEED_PASSWORD` baru berlaku pada deploy berikutnya. `SESSION_TTL_HOURS` mengatur berapa jam sesi login berlaku (default 12).

`INGEST_API_KEY` boleh kosong untuk menonaktifkan ingest. Saat kosong, backend menolak `POST /api/ingest/runs` dengan HTTP 403. Sebelum mengaktifkannya, konfirmasikan format dan masa berlaku key dengan tim ML.

## GitHub Actions setup

Buat GitHub Environment bernama `staging` di **Settings → Environments**. Simpan deployment credentials sebagai environment secrets:

| Secret | Isi |
| --- | --- |
| `STAGING_HOST` | IPv4 publik atau hostname SSH VPS |
| `STAGING_USER` | `deploy` |
| `STAGING_SSH_KEY` | Private key khusus deployment |
| `STAGING_KNOWN_HOSTS` | Baris host key yang sudah diverifikasi |
| `INGEST_API_KEY` | Opsional. Key ingest staging (huruf, angka, `._~+/=-`). Jika diisi, deploy menuliskannya ke `/opt/capstone/.env` di VPS, dan workflow **Forecast staging**, **Clustering staging**, serta **LLM staging** memakainya untuk mengirim hasilnya ke `/api/ingest/*`. Jika kosong, `.env` di VPS tidak diubah. |

Workflow **Forecast staging** (`.github/workflows/forecast-staging.yml`) berjalan otomatis setelah setiap deploy staging yang berhasil, atau manual lewat **Actions → Forecast staging → Run workflow**. Ia menjalankan prediksi t+1 (Chronos-Bolt, ±1 GB RAM) di runner GitHub, bukan di VPS, lalu mengirim hasilnya ke staging. Laporan backtest muncul di ringkasan run dan sebagai artifact `forecast-report`.

Workflow **Clustering staging** (`.github/workflows/clustering-staging.yml`) juga berjalan setelah setiap deploy dan mengirim hasil klaster anomali ke `POST /api/ingest/clusters`.

Workflow **EWS staging** (`.github/workflows/ews-staging.yml`) berjalan setelah setiap deploy. Ia menjalankan `run_ews.py` dan mengirim alert ke `POST /api/ingest/ews`; batch pertama mengganti semua alert lama. Status UKO, daftar alert, dan tanda anomali di grafik DPK berasal dari sini.

Keempat job ML (EWS, clustering, forecast, LLM) tidak memakai `ml/data` dari checkout. Job mengambil data yang sedang dipakai dashboard dari VPS lewat SSH (`.github/actions/staging-live-data`), dan juga berjalan setelah CSV diganti langsung di VPS. Lihat [Memperbarui data CSV](#memperbarui-data-csv).

Workflow **LLM staging** (`.github/workflows/llm-staging.yml`) juga berjalan setelah setiap deploy. Ia menjalankan EWS lalu `run_llm.py` untuk UKO di `LLM_UKO_CODES`, dan mengirim satu run rekomendasi per UKO ke `POST /api/ingest/runs`, sehingga panel **Rekomendasi tindakan** menampilkan rekomendasi LLM, bukan run `rules-v1`. Ollama dan model `qwen2.5:7b-instruct` (±4,7 GB disk, ±6 GB RAM) berjalan di runner GitHub, bukan di VPS: VPS staging hanya punya RAM 2 GB, yang sudah dipakai backend dan database. Untuk repository private, runner `ubuntu-latest` hanya punya 2 CPU dan RAM 7 GB, sehingga satu jawaban model 7B bisa makan belasan menit. Kalau run sering timeout (`Ollama /api/chat gave no answer within ...`), isi variable `OLLAMA_MODEL` dengan `qwen2.5:3b-instruct` (±2 GB, 2–3× lebih cepat). Model disimpan di cache GitHub Actions, jadi hanya diunduh pada run pertama. Tanpa GPU, satu run untuk 5 UKO bisa memakan puluhan menit. Ringkasan run menampilkan log per UKO serta jumlah run yang terkirim, ditolak (UKO tanpa user operasional aktif), dan yang memakai template karena jawaban model terus gagal validasi (`model_version` berakhiran `+template-…`). Hasil lengkapnya ada di artifact `llm-recommendations`. Run manual lewat **Actions → LLM staging → Run workflow** bisa memilih `provider` `template` (teks rule-based dengan kontrak yang sama, tanpa model) atau `model` lain, misalnya `qwen2.5:3b-instruct`.

Ketiga workflow melewati run yang tidak perlu. Langkah pertama menghitung hash dari input job (blob git `ml/data`, model, script, requirements, dan input manual seperti `model` atau `as_of`), lalu membandingkannya dengan hash yang disimpan staging lewat `GET /api/ingest/fingerprints/<job>`. Kalau sama, staging sudah menampilkan hasil yang persis sama, jadi instalasi dan run dilewati dan ringkasan run menyebutkannya. Kalau berbeda, belum ada hash (misalnya database baru), atau staging tidak terjangkau, job tetap berjalan. Untuk memaksa run, centang **force** saat **Run workflow**.

Ambil host key dari jaringan tepercaya, verifikasi fingerprint melalui konsol/provider VPS, lalu simpan baris `known_hosts` yang sudah diverifikasi. `ssh-keyscan -H <host>` dapat mengambil kandidat key, tetapi hasilnya harus diverifikasi sebelum disimpan. Workflow memakai `StrictHostKeyChecking=yes`; ia tidak mengambil key secara otomatis dan tidak mematikan pemeriksaan host.

Atur environment variables:

| Variable | Nilai |
| --- | --- |
| `STAGING_DOMAIN` | Domain staging asli, tanpa skema |
| `VITE_API_URL` | `/api` agar browser memakai proxy satu origin |
| `LLM_UKO_CODES` | Opsional. Kode UKO untuk workflow **LLM staging**, dipisah koma. Default `1001,1005,1007,1027,1074`, yaitu UKO yang punya user operasional aktif; UKO lain ditolak backend. |
| `OLLAMA_MODEL` | Opsional. Model Ollama untuk workflow **LLM staging**. Default `qwen2.5:7b-instruct`. |

Frontend staging selalu dibangun dengan `VITE_USER_ID` kosong, sehingga aplikasi selalu membuka halaman login. Variable `VITE_USER_ID` di GitHub Environment tidak dipakai lagi dan boleh dihapus. Jangan menyimpan secret pada variabel `VITE_*`.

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
4. Kredensial PostgreSQL dan SSH secrets sudah diisi.

Push/merge ke `main` akan menjalankan CI; setelah CI sukses, `Deploy staging` checkout SHA persis dari CI run, membangun tiga image, menyalin konfigurasi ke `/opt/capstone`, login GHCR dengan `GITHUB_TOKEN` melalui SSH stdin, lalu deploy dan memeriksa `https://<domain-asli>/api/health`. Jika perlu menjalankan manual: **Actions → Deploy staging → Run workflow → main**, hanya setelah CI untuk commit itu sukses.

Seed tidak perlu dijalankan manual. Service `migrate` menjalankan seed di setiap deploy. Seed hanya melakukan upsert, jadi aman dijalankan berulang, dan hash password akun demo selalu mengikuti `SEED_PASSWORD`. Daftar akun yang dibuat bisa dilihat di log:

```bash
cd /opt/capstone
docker compose logs migrate
```

Setelah health check, workflow memastikan header `X-User-Id` ditolak (`401 Missing bearer token`). Kalau backend masih menerima header itu, deploy dinyatakan gagal. Workflow juga memastikan `GET /api/health/data` melaporkan tanggal data terakhir yang sama dengan CSV di commit tersebut.

Jika database staging masih berisi seed lama (kode UKO tidak sesuai CSV di `ml/data`), ambil backup lalu buat ulang volume database saja. Jangan memakai `docker compose down -v`, karena perintah itu juga menghapus volume sertifikat Caddy:

```bash
cd /opt/capstone
/opt/capstone/backup.sh
docker compose stop
docker compose rm -f db
docker volume rm capstone-staging_db_data
docker compose up -d
```

Buka `https://<domain-asli>` lalu masuk di halaman login dengan salah satu akun demo (lihat `backend/README.md`) dan `SEED_PASSWORD`. `GET /api/health` terbuka tanpa login. `/api/ingest/*` dapat diakses pipeline ML di luar VPS, tetapi tetap memerlukan header `X-Api-Key`.

## Memperbarui data CSV

Ada dua cara memperbarui data: lewat `main` (disarankan, karena tercatat di git) atau langsung di VPS. Keduanya memperbarui KPI dashboard, alert EWS, klaster, forecast, dan rekomendasi LLM.

Di VPS ada dua folder data:

- `/opt/capstone/ml/data` adalah **kotak masuk**. Deploy menaruh CSV dari repository di sini, dan CSV boleh diganti langsung di sini.
- `/opt/capstone/ml-live/data` adalah **data yang dipakai**, yang di-mount read-only ke `migrate` dan `backend`. CSV baru hanya pindah ke sini kalau lolos pemeriksaan format dan berhasil dimuat backend. Restart container atau reboot VPS tidak pernah memuat data rusak. Data sebelumnya disimpan di `ml-live/data.prev` untuk rollback.

### Pemeriksaan format (data rusak)

`data-watch.sh` memeriksa CSV baru sebelum dipakai. CSV ditolak kalau:

- file wajib (`meta/uko_profile.csv` dengan kolom `Kode uker`, `dpk/dpk_dpk_iws_harian.csv` dengan kolom `TANGGAL`) hilang atau kosong;
- ada file dari data yang dipakai yang hilang, atau kolomnya (header) berbeda;
- ada baris dengan jumlah kolom yang salah, tanggal bukan `YYYY-MM-DD` (`BULAN` bukan `YYYY-MM`), atau nilai yang bukan angka (`NaN` dan kosong boleh);
- jumlah baris sebuah file tinggal kurang dari separuh data yang dipakai (upload terpotong).

CSV yang lolos pemeriksaan lalu diterapkan: database dibackup, `migrate` (seed ulang) dan `backend` dibuat ulang, dan backend harus melaporkan tanggal data baru lewat `/api/health/data`. Kalau seed atau backend gagal, data **di-rollback otomatis** ke data terakhir yang bekerja. Pada semua kasus penolakan, dashboard tetap memakai data terakhir yang bekerja, dan alasannya tercatat.

### Lewat main (disarankan)

Tanpa git, CSV bisa diunggah lewat web GitHub: buka folder `ml/data/...`, pilih **Add file → Upload files** dengan nama file yang sama, lalu buat PR dan merge.

1. Buat branch, ganti file di `ml/data` dengan CSV baru (nama file dan kolom tetap sama), lalu buat PR ke `main`.
2. CI menjalankan test. Setelah PR di-merge, **Deploy staging** berjalan otomatis.
3. Deploy mencatat tanggal terakhir dan CSV yang berubah di ringkasan run, membackup database, menyalin CSV ke kotak masuk, lalu memeriksa dan menerapkannya seperti di atas. Pemicu seed ulang adalah `ML_DATA_VERSION`, yaitu id git folder `ml/data`.
4. Kalau CSV ditolak, rilis aplikasi tetap terpasang dengan data terakhir yang bekerja, tetapi run deploy **gagal** dengan pesan "CSVs refused" dan daftar masalahnya. Kalau backend gagal memuat CSV baru, deploy mengembalikan data lama lalu gagal.
5. Setelah deploy sukses, **EWS staging**, **Clustering staging**, **Forecast staging**, dan **LLM staging** berjalan pada data yang dipakai.

### Langsung di VPS

Ganti CSV di `/opt/capstone/ml/data` (nama file dan kolom tetap sama). `data-watch.sh` berjalan lewat cron setiap 5 menit:

1. Script membandingkan hash isi semua CSV dengan data terakhir yang diterapkan (`/opt/capstone/ml-data.state`). Kalau berbeda, script menunggu 30 detik dan memastikan file tidak sedang diunggah.
2. CSV diperiksa dan diterapkan seperti di atas, dengan image rilis yang sedang berjalan. Data yang ditolak dicatat sekali saja, dan script mencoba lagi begitu CSV diganti. Selama deploy berjalan, script tidak melakukan apa pun.
3. Setelah backend memakai data baru, script meminta GitHub menjalankan ulang EWS, clustering, forecast, dan LLM (`repository_dispatch` `staging-data-changed`). Job-job itu mengambil data yang dipakai dari VPS lewat SSH, jadi alert dan rekomendasi ikut diperbarui. Waktunya beberapa menit untuk EWS, dan bisa puluhan menit untuk LLM.

Permintaan ke GitHub memerlukan token yang disiapkan satu kali. Tanpa token, hanya KPI yang ikut diperbarui, dan log mencatat peringatan.

1. Di GitHub, buat **fine-grained personal access token** dengan akses hanya ke repository ini dan permission **Contents: Read and write** (syarat `repository_dispatch`). Beri masa berlaku, lalu catat tanggal kedaluwarsanya.
2. Simpan di VPS sebagai pengguna `deploy`, terpisah dari `.env`:

   ```bash
   cd /opt/capstone
   umask 077
   printf 'GITHUB_REPOSITORY=%s
GITHUB_DISPATCH_TOKEN=%s
' if-capstone-26/CAPSTONE-01 'TOKEN_BARU' > github-dispatch.env
   ```

   Ganti `TOKEN_BARU` dengan token tersebut. Token tidak pernah dicetak ke log, dan dikirim ke `curl` lewat stdin.

Hasilnya tercatat di `/opt/capstone/data-watch.log`:

```bash
tail -n 30 /opt/capstone/data-watch.log
cat /opt/capstone/ml-data.state
```

Deploy berikutnya tetap memakai CSV dari repository. Sebelum menimpa kotak masuk, deploy menyimpan salinan CSV server di `/opt/capstone/ml-data-server/<waktu>` (tiga terakhir) dan menampilkan peringatan "CSVs changed on the server" di run deploy. Agar data itu tetap dipakai, commit CSV tersebut ke `ml/data`.

### Mengecek data yang tampil

Cek tanggal data yang sedang tampil kapan saja, tanpa login:

```bash
curl https://<domain-asli>/api/health/data
```

## Alur deploy normal dan rollback

Deploy normal berjalan otomatis setelah CI sukses pada `main`. Workflow memakai tag SHA untuk deployment, sementara tag `staging` tetap menunjuk build staging terbaru. Image di VPS dikelola sebagai cache LRU. `/opt/capstone/release-history` mencatat tag yang di-deploy, dari yang paling lama sampai yang terbaru. Image dari `KEEP_RELEASES` (3) rilis terakhir tetap disimpan, sedangkan rilis yang lebih lama dihapus sebelum image baru ditarik. Bila setelah itu ruang disk masih di bawah `MIN_FREE_MB` (2048 MB), semua rilis lama ikut dihapus. Bila ruang masih kurang juga, deploy berhenti dengan pesan yang jelas. Image yang dipakai container tidak pernah dihapus. Setelah health check lolos, host mencetak `docker compose ps`, mencatat rilis ini sebagai yang terbaru, lalu menghapus rilis di luar tiga terakhir.

Untuk rollback, pilih tag `sha-<commit-lama>` dari GitHub Packages. Pada VPS, jalankan kedua perintah dengan tag yang sama:

```bash
cd /opt/capstone
IMAGE_TAG=sha-TAG_LAMA docker compose pull
IMAGE_TAG=sha-TAG_LAMA docker compose up -d --remove-orphans
```

Ganti `TAG_LAMA` dengan 12 karakter SHA yang ingin dipakai. Untuk tiga rilis terakhir di `/opt/capstone/release-history`, image-nya masih ada di VPS sehingga `pull` langsung selesai; rilis yang lebih lama ditarik ulang dari GHCR. Perintah `IMAGE_TAG=...` hanya berlaku untuk command tersebut; nilai `.env` tetap dipakai setelahnya. Untuk rollback menetap, ubah `IMAGE_TAG` di `/opt/capstone/.env` ke tag SHA lama. Perhatikan bahwa rollback image tidak otomatis membatalkan perubahan schema database; periksa kompatibilitas migrasi sebelum rollback backend.

## Backup dan restore database

Workflow menyalin `backup.sh` ke `/opt/capstone/backup.sh`. Script membuat dump gzip bertimestamp dalam `/opt/capstone/backups`, memakai lock agar backup cron tidak bertumpuk, memberi permission privat, dan menyimpan tujuh backup terbaru.

Backup berjalan otomatis di dua waktu:

- **Sebelum setiap deploy**, karena deploy menjalankan migrasi dan seed. Kalau backup gagal, deploy berhenti sebelum mengubah apa pun.
- **Setiap hari pukul 02:00 UTC** lewat cron pengguna `deploy`. Deploy memasang entri cron ini sendiri, jadi tidak perlu diatur manual.

Jalankan manual:

```bash
/opt/capstone/backup.sh
```

Entri cron yang dipasang deploy (cek dengan `crontab -l` sebagai pengguna `deploy`):

```cron
0 2 * * * /opt/capstone/backup.sh >> /opt/capstone/backup.log 2>&1
*/5 * * * * /opt/capstone/monitor.sh >> /opt/capstone/monitor.log 2>&1
*/5 * * * * /opt/capstone/data-watch.sh >> /opt/capstone/data-watch.log 2>&1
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

## Monitoring

Ada dua lapis pemantauan:

- **`monitor.sh` di VPS, setiap 5 menit** (cron pengguna `deploy`). Script ini memeriksa status container `db`, `backend`, `frontend`, dan `proxy`, `/api/health` dan `/api/health/data` dari dalam container backend, sisa disk (minimal 1024 MB), dan umur backup terbaru (maksimal 26 jam). Container yang mati atau unhealthy dinyalakan ulang satu kali, memakai tag rilis dan versi data yang sedang berjalan. Script hanya menulis ke `/opt/capstone/monitor.log` bila ada masalah atau tindakan, dan memangkas log itu sendiri. Selama deploy berjalan, script tidak melakukan apa pun.
- **Workflow Monitor staging, setiap 6 jam** dari luar VPS (`.github/workflows/monitor-staging.yml`, juga bisa dijalankan manual). Workflow ini memeriksa halaman dan `/api/health`, memastikan tanggal data di staging sama dengan CSV terbaru di `main`, dan memastikan sertifikat HTTPS masih berlaku minimal 14 hari. Run yang gagal dikirim GitHub lewat email ke anggota tim yang mengaktifkan notifikasi workflow gagal (**Settings → Notifications → Actions** di akun GitHub masing-masing).

Melihat temuan monitor di VPS:

```bash
tail -n 50 /opt/capstone/monitor.log
/opt/capstone/monitor.sh && echo "semua sehat"
```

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
| Browser masih memunculkan jendela sign in bawaan browser | `Caddyfile` di VPS masih versi lama dengan `basic_auth`. Jalankan ulang deploy agar `Caddyfile` terbaru tersalin, lalu `docker compose restart proxy`. |
| Backend tidak healthy | Lihat log `migrate`, `backend`, dan `db`; periksa credential database, migrasi, serta status PostgreSQL. |
| Ingest mendapat 403 | `INGEST_API_KEY` kosong membuat endpoint nonaktif (403). Konfirmasikan key dan header `X-Api-Key` dengan tim ML. |
| Ingest mendapat 401 | Key tidak cocok dengan `INGEST_API_KEY`; konfirmasikan format dan rotasi key bersama tim ML. |
| Login gagal dengan 401 | Email atau password salah. Password semua akun demo adalah `SEED_PASSWORD` (atau `Demo1234!` jika kosong) dari deploy terakhir. Periksa `docker compose logs migrate`. Lima kegagalan per email dalam 15 menit memberi 429. |
| Setelah login langsung kembali ke halaman login | Sesi kedaluwarsa (`SESSION_TTL_HOURS`) atau request ber-token tidak diteruskan ke backend. |
| API dashboard mendapat 401 tanpa token | Staging memakai `AUTH_ALLOW_USER_HEADER=false`, jadi header `X-User-Id` selalu ditolak. Masuk lewat halaman login. |
| Deploy gagal dengan `no space left on device` atau `Only ... MB free` | Disk VPS penuh. Lihat bagian [Disk penuh](#disk-penuh) di bawah. |
| Health check deployment timeout | Periksa DNS, sertifikat Caddy, `docker compose ps`, dan log proxy/backend. Workflow juga mencetak log service saat timeout. |

### Disk penuh

Sebelum perbaikan ini, deploy hanya memangkas dangling images, sehingga image `sha-<commit>` lama tidak pernah terhapus dan menumpuk sampai disk penuh. Sekarang workflow hanya menyimpan tiga rilis terakhir (cache LRU, lihat [Alur deploy normal dan rollback](#alur-deploy-normal-dan-rollback)). Bila disk sudah terlanjur penuh, atau penyebabnya di luar Docker, bebaskan ruang secara manual di VPS:

```bash
df -h / /var/lib/docker /var/lib/containerd
docker system df
cd /opt/capstone
docker image prune --all --force
docker builder prune --all --force
docker container prune --force
```

Perintah di atas hanya menghapus image, build cache, dan container yang tidak dipakai; container yang sedang berjalan dan volume data tetap aman. Jangan memakai `docker system prune --volumes` atau `docker compose down -v`, karena keduanya bisa menghapus volume database dan sertifikat Caddy.

Bila ruang masih kurang, cari folder terbesar dengan `sudo du -xh --max-depth=2 / | sort -h | tail -20`. Penyebab umum di luar Docker adalah journal sistem (`sudo journalctl --vacuum-size=200M`), cache paket (`sudo apt-get clean`), dan backup di `/opt/capstone/backups` yang disimpan tujuh buah. Setelah ruang cukup, jalankan ulang workflow **Deploy staging** dari tab Actions.

## Catatan keamanan staging

- Gunakan hanya data dummy/hasil seed. Jangan masukkan data atau kredensial nasabah.
- Identitas di staging hanya berasal dari token login. `AUTH_ALLOW_USER_HEADER` ditulis tetap `"false"` di compose (tidak dibaca dari `.env`), jadi header `X-User-Id` tidak bisa dipakai untuk menyamar sebagai user lain.
- Tidak ada Basic Auth di depan situs. Halaman frontend bisa dibuka siapa saja, tetapi semua data hanya keluar dari API setelah login. Endpoint login membatasi 5 kegagalan per email dalam 15 menit (429). Karena halaman login terbuka ke internet, isi `SEED_PASSWORD` dengan password yang kuat, jangan memakai default `Demo1234!`.
- Backend mengunci `/api/ingest/*` dengan `X-Api-Key`.
- Pastikan tim ML menyetujui akses internet dan protokol `X-Api-Key`; rotasi `INGEST_API_KEY` jika key pernah terbuka.
- Jangan jalankan `docker compose down -v` pada staging. Volume database dan sertifikat bersifat persisten.
- Jangan menerbitkan port database/backend/frontend ke host atau mengandalkan UFW untuk menutupi port container yang sengaja dipublish.
