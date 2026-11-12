import { useRef, useState } from "react";
import { CircleAlert, Info, LoaderCircle } from "lucide-react";
import TextField from "../../components/common/TextField";
import Brand from "../../components/layout/Brand";
import { login } from "../../services/authService";
import PasswordField from "./PasswordField";
import { NOTICES, loginErrorMessage, validateLogin } from "./loginRules";

export default function LoginPage({ notice, onLoggedIn }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  function update(field) {
    return (event) => {
      const value = event.target.value;
      setForm((current) => ({ ...current, [field]: value }));
      setErrors((current) => ({ ...current, [field]: undefined }));
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateLogin(form);
    setErrors(found);
    setSubmitError(null);
    if (found.email) return emailRef.current?.focus();
    if (found.password) return passwordRef.current?.focus();

    setSubmitting(true);
    try {
      const user = await login(form.email, form.password);
      onLoggedIn(user);
    } catch (error) {
      setSubmitError(loginErrorMessage(error));
      setForm((current) => ({ ...current, password: "" }));
      passwordRef.current?.focus();
      setSubmitting(false);
    }
  }

  const noticeText = !submitError && notice ? NOTICES[notice] : null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b-4 border-bri-oranye bg-bri-nusantara text-white">
        <div className="mx-auto flex max-w-[1440px] items-center px-6 py-4">
          <Brand />
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-12 sm:items-center">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-bri-navy">Masuk</h1>
          <p className="mt-1 text-sm text-slate-600">Gunakan email dan kata sandi akun Anda untuk membuka dashboard.</p>

          {submitError && (
            <p role="alert" className="mt-5 flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
              <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              {submitError}
            </p>
          )}
          {noticeText && (
            <p role="status" className="mt-5 flex gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm text-bri-navy">
              <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              {noticeText}
            </p>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <TextField
              ref={emailRef}
              id="login-email"
              label="Email"
              type="email"
              autoComplete="username"
              inputMode="email"
              placeholder="nama@example.com"
              value={form.email}
              onChange={update("email")}
              error={errors.email}
              disabled={submitting}
            />
            <PasswordField
              ref={passwordRef}
              id="login-password"
              label="Kata sandi"
              autoComplete="current-password"
              value={form.password}
              onChange={update("password")}
              error={errors.password}
              disabled={submitting}
            />
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-bri-nusantara px-4 py-2.5 text-sm font-semibold text-white hover:bg-bri-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting && <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />}
              {submitting ? "Memproses…" : "Masuk"}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">Lupa kata sandi? Hubungi administrator sistem.</p>
        </div>
      </main>
    </div>
  );
}
