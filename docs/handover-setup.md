# Handover: Handover Project CAPSTONE-01

Panduan ini hanya mencakup tiga hal: **pull** (menarik aplikasi), **run** (menjalankannya), dan **deploy** (memperbarui ke versi baru).

Aplikasi berjalan sebagai lima container Docker:

| Container | Isi |
| --- | --- |
| `db` | Database PostgreSQL 17 |
| `migrate` | Menyiapkan tabel dan mengisi data dari CSV, lalu berhenti |
| `backend` | API |
| `frontend` | Dashboard |
| `proxy` | Caddy, pintu masuk di port 80 dan 443 |

## Yang dibutuhkan

| Dari | Item |
| --- | --- |
| Mitra | Server Linux dengan akses `sudo` dan internet. Docker dan tools lain dipasang di [langkah 0](#0-persiapan-tools) kalau belum ada. |
| Mitra | Alamat server yang dipakai pengguna: domain, atau IP/hostname |
| Tim | Akses ke repository GitHub `if-capstone-26/CAPSTONE-01` |
| Tim | Token GitHub (PAT classic) dengan izin `read:packages`, karena image di GHCR bersifat private. Dikirim lewat kanal privat. |

## 0. Persiapan tools

Langkah ini memastikan semua tools yang dipakai panduan ini sudah ada di server: **Docker Engine, Docker Compose, git, openssl, nano, dan curl**. Tools yang sudah terpasang dilewati, jadi aman dijalankan di server yang sudah punya sebagian atau semuanya.

Perintah di bawah untuk **Ubuntu atau Debian**. Untuk distro lain, pasang Docker dari <https://docs.docker.com/engine/install/>.

### Pasang yang belum ada

Salin seluruh blok ini ke terminal:

```bash
# 1. git, openssl, nano, curl
missing=""
for cmd in git openssl nano curl; do
  command -v "$cmd" >/dev/null 2>&1 || missing="$missing $cmd"
done
if [ -n "$missing" ]; then
  echo "Memasang:$missing"
  sudo apt-get update
  sudo apt-get install -y $missing ca-certificates
else
  echo "git, openssl, nano, curl sudah ada"
fi

# 2. Docker Engine dan Docker Compose, dari repository resmi Docker
if ! command -v docker >/dev/null 2>&1; then
  echo "Memasang Docker"
  os_id=$(. /etc/os-release && echo "$ID")
  os_codename=$(. /etc/os-release && echo "$VERSION_CODENAME")
  sudo apt-get install -y ca-certificates curl
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL "https://download.docker.com/linux/$os_id/gpg" -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$os_id $os_codename stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
  sudo apt-get update
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
elif ! docker compose version >/dev/null 2>&1; then
  echo "Docker sudah ada, memasang Docker Compose"
  sudo apt-get update
  sudo apt-get install -y docker-compose-plugin || sudo apt-get install -y docker-compose-v2
else
  echo "Docker dan Docker Compose sudah ada"
fi
sudo systemctl enable --now docker

# 3. User ini boleh menjalankan docker tanpa sudo
if id -nG "$USER" | grep -qw docker; then
  echo "User $USER sudah di grup docker"
else
  sudo usermod -aG docker "$USER"
  echo "User $USER ditambahkan ke grup docker: LOGOUT lalu LOGIN lagi"
fi
```

Kalau muncul pesan **LOGOUT lalu LOGIN lagi**, keluar dari terminal atau SSH lalu masuk lagi. Tanpa itu, perintah `docker` berikutnya ditolak dengan `permission denied`.

### Cek hasilnya

```bash
docker --version
docker compose version
git --version
openssl version
docker ps
```

Semua perintah harus menampilkan versi, dan `docker ps` menampilkan tabel (boleh kosong) tanpa `permission denied`. Setelah itu lanjut ke [langkah 1](#1-pull).

Perintah `sudo install`, `mkdir`, `cp`, dan `chmod` di langkah berikutnya sudah bawaan Linux, jadi tidak perlu dipasang.

## 1. Pull

### Ambil file konfigurasi

```bash
git clone https://github.com/if-capstone-26/CAPSTONE-01.git ~/CAPSTONE-01

sudo install -d -o "$USER" -g "$USER" -m 750 /opt/capstone
mkdir -p /opt/capstone/ml-live /opt/capstone/backups

cd ~/CAPSTONE-01
cp infrastructure/staging/docker-compose.staging.yml /opt/capstone/docker-compose.yml
cp infrastructure/staging/Caddyfile /opt/capstone/Caddyfile
cp infrastructure/staging/backup.sh /opt/capstone/backup.sh
cp infrastructure/staging/.env.staging.example /opt/capstone/.env
cp -r ml/data /opt/capstone/ml-live/data
chmod 750 /opt/capstone/backup.sh
```

Gunakan folder `/opt/capstone`, karena `backup.sh` dan pesan error di file compose mengacu ke folder ini.

### Isi `.env`

```bash
openssl rand -hex 24    # jalankan dua kali: untuk POSTGRES_PASSWORD dan SEED_PASSWORD
nano /opt/capstone/.env
chmod 600 /opt/capstone/.env
```

| Variabel | Isi |
| --- | --- |
| `STAGING_DOMAIN` | Alamat server tanpa `https://`. Pengguna membuka dashboard dengan alamat yang persis sama. |
| `POSTGRES_USER` / `POSTGRES_DB` | Misalnya `capstone` |
| `POSTGRES_PASSWORD` | Hasil `openssl rand -hex 24` |
| `INGEST_API_KEY` | Kosongkan |
| `IMAGE_TAG` | `staging` (versi terbaru) |
| `SEED_PASSWORD` | Password semua akun demo di halaman login. Kalau kosong, dipakai `Demo1234!`. |
| `SESSION_TTL_HOURS` | `12` |

Kalau `STAGING_DOMAIN` adalah domain publik yang mengarah ke server, Caddy mengambil sertifikat HTTPS otomatis. Kalau berupa IP atau hostname internal, Caddy memakai sertifikat lokal dan browser menampilkan peringatan sertifikat.

### Pull image

```bash
cd /opt/capstone
docker login ghcr.io -u USERNAME-GITHUB     # tempel token sebagai password, teksnya tidak terlihat
docker compose pull
docker logout ghcr.io
```

## 2. Run

```bash
cd /opt/capstone
docker compose up -d
docker compose ps -a
```

Tunggu 1–2 menit, lalu ulangi `docker compose ps -a` sampai:

- `migrate`: **Exited (0)**
- `db`, `backend`, `frontend`, `proxy`: **Up (healthy)**

Container menyala sendiri setelah server reboot.

### Cek

1. `https://ALAMAT-SERVER/api/health/data` menampilkan `"status":"ok"`, `dataAsOf` (tanggal data terakhir), dan `ukoCount` (jumlah UKO).
2. `https://ALAMAT-SERVER` menampilkan halaman login. Masuk dengan akun demo dari `backend/README.md`, misalnya `regional.sumut@example.com`, dan `SEED_PASSWORD`.

| Gejala | Cek |
| --- | --- |
| `docker login` ditolak | Token harus punya izin `read:packages` dan akses ke organisasi `if-capstone-26` |
| `migrate` Exited (1) | `docker compose logs migrate` |
| `backend` tidak healthy | `docker compose logs --tail=50 backend` |
| Halaman tidak terbuka | `docker compose logs --tail=50 proxy`. Alamat di browser harus sama dengan `STAGING_DOMAIN`. |

## 3. Deploy

Saat tim mengabarkan ada versi baru:

```bash
# Backup database
/opt/capstone/backup.sh

# Konfigurasi terbaru
cd ~/CAPSTONE-01 && git pull
cp infrastructure/staging/docker-compose.staging.yml /opt/capstone/docker-compose.yml
cp infrastructure/staging/Caddyfile /opt/capstone/Caddyfile

# Image terbaru
cd /opt/capstone
docker login ghcr.io -u USERNAME-GITHUB
docker compose pull
docker logout ghcr.io
docker compose up -d
docker compose ps -a
```

Database tetap ada. `migrate` menjalankan migrasi dan mengisi ulang data dari CSV di setiap deploy. Backup tersimpan di `/opt/capstone/backups` (7 terakhir).

### Kembali ke versi sebelumnya

Setiap versi punya tag `sha-...` (tanyakan ke tim). Ubah `IMAGE_TAG` di `.env` ke tag itu, lalu jalankan `docker compose pull` dan `docker compose up -d`.

### Mengganti data CSV

Salin CSV baru ke `/opt/capstone/ml-live/data` dengan struktur folder yang sama, lalu:

```bash
/opt/capstone/backup.sh
cd /opt/capstone
docker compose up -d --force-recreate migrate backend
```

`dataAsOf` di `/api/health/data` harus berubah ke tanggal data baru.

## Perintah dasar

```bash
cd /opt/capstone
docker compose ps                         # status container
docker compose logs --tail=100 backend    # log (ganti dengan db, proxy, frontend, migrate)
docker compose restart                    # nyalakan ulang aplikasi
docker compose stop                       # hentikan aplikasi, data tetap ada
```

**Jangan pernah** menjalankan `docker compose down -v` atau `docker volume prune`. Keduanya menghapus database.