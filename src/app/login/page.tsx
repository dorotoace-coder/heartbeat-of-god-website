"use client";

import { offerHelp } from "@/lib/help/proactive";
import { PASSWORD_MIN_LENGTH, PASSWORD_RULE, passwordTooShort } from "@/lib/auth/password";
import AskH from "@/components/admin/AskH";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import styles from "./login.module.css";
import { supabase } from "@/lib/supabase";
import { profileGuidance } from "@/lib/pulseos";
import ForgotPassword from "@/components/auth/ForgotPassword";
import { safeCallback } from "@/lib/auth/callback";

export default function LoginPage() {
  return <Suspense fallback={<p role="status">Opening sign in…</p>}><LoginContent /></Suspense>;
}

function LoginContent() {
  const params = useSearchParams();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">(params.get("mode") === "signup" ? "signup" : "signin");
  function switchMode() { setMode(mode === "signin" ? "signup" : "signin"); setShowPassword(false); setError(""); setSuccess(""); }
  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true); setError(""); setSuccess("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (mode === "signup" && !fullName.trim()) throw new Error("Please enter your full name.");
      if (mode === "signup" && passwordTooShort(password)) throw new Error(PASSWORD_RULE);
      const operation = mode === "signin" ? supabase.auth.signInWithPassword({ email: email.trim(), password }) :
        supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: fullName.trim() } } });
      const result = await Promise.race([operation, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("We could not connect. Please try again.")), 15000);
      })]);
      if (result.error) throw result.error;
      if (mode === "signin" || result.data.session) router.push(safeCallback(window.location.search));
      else { setSuccess("Check your email. Open the link we sent you, then sign in."); setMode("signin"); }
    } catch (cause) {
      const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
      setError(code === "invalid_credentials" ? "We couldn’t sign you in. Check your email and password, or choose Forgot password." :
        code === "email_not_confirmed" ? "Open the link in your email first. Check your spam folder too." :
        code.includes("rate") ? "Please wait a little before trying again." :
        cause instanceof Error && (cause.message === "Please enter your full name." || cause.message === PASSWORD_RULE) ? cause.message : "Check your internet connection and try again.");
      offerHelp("signin");
    }
    finally { if (timer) clearTimeout(timer); setLoading(false); }
  }
  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true">
        <Image src="/images/pulseos-hbg-sculpture.webp" alt="" fill sizes="100vw" className={styles.backdropImage} />
      </div>
      <Link href="/" className={styles.back}><ArrowLeft size={14} aria-hidden="true" /><span>Ministry website</span></Link>

      <section className={styles.card} aria-labelledby="pulseos-title">
        <Link href="/" className={styles.brand} aria-label="Heartbeat of God home">
          <Image src="/hbg-logo-premium.png" alt="HBG Pulse OS" width={1200} height={633} className={styles.logo} preload />
        </Link>
        <h1 id="pulseos-title" className={styles.welcome}>{mode === "signin" ? "Welcome home." : "You belong here."}</h1>
        <p className={styles.intro}>{mode === "signup" ? profileGuidance : "Sign in to Pulse OS. New here? Choose Create an account below."}</p>
        <form onSubmit={handleAuth} className={styles.form} aria-label={mode === "signin" ? "Sign in" : "Create an account"} aria-busy={loading}>
          {mode === "signup" && <label className={styles.label} htmlFor="full-name">Full name<input id="full-name" className={styles.field} autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} maxLength={160} disabled={loading} required /></label>}
          <label className={styles.label} htmlFor="email">Email address<input id="email" className={styles.field} type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} disabled={loading} required /></label>
          <label className={styles.label} htmlFor="password">Password</label>
          <div className={styles.passwordField}>
            <input id="password" className={styles.field} type={showPassword ? "text" : "password"} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={e=>setPassword(e.target.value)} minLength={mode === "signup" ? PASSWORD_MIN_LENGTH : undefined} aria-describedby={mode === "signup" ? "password-rule" : undefined} disabled={loading} required />
            <button type="button" className={styles.reveal} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} disabled={loading} onClick={()=>setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
          </div>
          {mode === "signup" && <p id="password-rule" className={styles.intro}>{PASSWORD_RULE}</p>}
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div id="h-signin-assistance" />
          {success && <p role="status" className={styles.success}>{success}</p>}
          <button disabled={loading} className={styles.submit}>{loading ? <><Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true" />Please wait…</> : <>{mode === "signin" ? "Sign in" : "Create an account"}<ArrowRight size={18} aria-hidden="true" /></>}</button>
        </form>
        <div className={styles.links}>
          {mode === "signin" && <><ForgotPassword /><span className={styles.dotSep} aria-hidden="true">·</span></>}
          <button type="button" disabled={loading} onClick={switchMode} className={styles.switchMode}>{mode === "signin" ? "Create an account" : "Already have an account? Sign in"}</button>
        </div>
      </section>
      <AskH publicOnly launcher={false} />
    </main>
  );
}
