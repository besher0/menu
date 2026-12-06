"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, Utensils } from "lucide-react";
import { saveBrowserSession, type BrowserSession } from "@/lib/session";
import { API_URL } from "@/lib/client-api";
import styles from "./login-form.module.css";

export function LoginForm({ adminPortal }: { adminPortal: boolean }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    const reason = new URLSearchParams(location.search).get("reason");
    if (reason === "expired") setNotice("انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول من جديد.");
    if (reason === "changed") setNotice("تغيّر الحساب في تبويب آخر. سجّل الدخول للمتابعة.");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = new FormData(event.currentTarget);
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(API_URL + "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: String(form.get("email")).trim(), password: form.get("password") }),
        signal: controller.signal,
        cache: "no-store"
      });
      if (!response.ok) {
        setError(response.status === 401 ? "البريد الإلكتروني أو كلمة المرور غير صحيحة."
          : response.status === 429 ? "محاولات دخول كثيرة. حاول بعد قليل."
          : "تعذّر تسجيل الدخول الآن. حاول مجددًا.");
        return;
      }
      const { data } = await response.json() as { data?: BrowserSession };
      if (!data?.accessToken || !data.user?.id || !Array.isArray(data.memberships)) {
        setError("تعذّر بدء جلسة الدخول. حاول مجددًا.");
        return;
      }
      saveBrowserSession(data, form.get("remember") === "on");
      window.location.replace(data.user.role === "SUPER_ADMIN" ? "/admin" : "/dashboard");
    } catch {
      setError(controller.signal.aborted ? "انتهت مهلة الاتصال. حاول مجددًا." : "تعذّر إكمال تسجيل الدخول. تحقق من اتصالك وحاول مجددًا.");
    } finally {
      clearTimeout(timeout);
      pending.current = false;
      setBusy(false);
    }
  }

  return <main className={styles.page} dir="rtl" lang="ar">
    <div className={styles.setting} aria-hidden="true" />
    <section className={styles.card} aria-labelledby="login-title">
      <div className={styles.brand} dir="ltr">
        <span className={styles.brandMark}><Utensils size={27} strokeWidth={1.7} aria-hidden="true" /></span>
        <span>OrderSawa</span>
      </div>
      <h1 id="login-title">{adminPortal ? "دخول الإدارة" : "دخول صاحب المطعم"}</h1>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <form onSubmit={submit} aria-busy={busy}>
        <label className={styles.field}>البريد الإلكتروني
          <span className={styles.control}><Mail aria-hidden size={18}/><input name="email" type="email" autoComplete="username" dir="ltr" autoCapitalize="none" spellCheck={false} required /></span>
        </label>
        <div className={styles.field}>
          <label htmlFor="login-password">كلمة المرور</label>
          <div className={styles.control}>
            <LockKeyhole aria-hidden size={18} />
            <input id="login-password" name="password" type={passwordVisible ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" spellCheck={false} dir="auto" required />
            <button type="button" className={styles.reveal} aria-controls="login-password"
              aria-label={passwordVisible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              onClick={() => setPasswordVisible(visible => !visible)}>
              {passwordVisible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <label className={styles.remember}><input name="remember" type="checkbox" />أبقني مسجّل الدخول</label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button className={styles.submit} type="submit" disabled={busy}>{busy ? "جارٍ تسجيل الدخول…" : "تسجيل الدخول"}
          {busy ? <LoaderCircle size={18} aria-hidden="true" /> : <ArrowLeft size={18} aria-hidden="true" />}
        </button>
      </form>
    </section>
  </main>;
}
