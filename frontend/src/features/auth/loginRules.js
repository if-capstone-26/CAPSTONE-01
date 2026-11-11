const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin({ email, password }) {
  const errors = {};
  const trimmed = email.trim();
  if (!trimmed) errors.email = "Email wajib diisi.";
  else if (!EMAIL_PATTERN.test(trimmed)) errors.email = "Format email belum benar, contoh: nama@example.com.";
  if (!password) errors.password = "Kata sandi wajib diisi.";
  return errors;
}

const ERROR_MESSAGES = {
  0: "Tidak dapat terhubung ke server. Periksa koneksi Anda, lalu coba lagi.",
  401: "Email atau kata sandi salah.",
  403: "Akun Anda tidak aktif. Hubungi administrator sistem.",
  404: "Layanan masuk belum tersedia. Hubungi administrator sistem.",
  429: "Terlalu banyak percobaan masuk. Coba lagi beberapa saat lagi.",
};

export function loginErrorMessage(error) {
  return ERROR_MESSAGES[error?.status] ?? "Terjadi kesalahan saat masuk. Coba lagi beberapa saat lagi.";
}

export const NOTICES = {
  expired: "Sesi Anda telah berakhir. Silakan masuk kembali.",
  loggedOut: "Anda sudah keluar.",
};
