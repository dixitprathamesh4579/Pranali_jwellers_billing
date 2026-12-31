import { useState } from "react";
import "./Login.css";
const API_URL = `${(import.meta.env.VITE_API_BASE_URL || "https://pranali-jwellers-billing.onrender.com").replace(/\/+$/, "")}/api/auth`;
export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otp, setOtp] = useState("");
  const [mode, setMode] = useState("login");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  function changeMode(next) { setMode(next); setPassword(""); setConfirm(""); setOtp(""); setShow(false); setMessage(""); setError(false); }
  async function submit(event) {
    event.preventDefault();
    if (mode === "reset" && password !== confirm) { setError(true); setMessage("Passwords do not match."); return; }
    setLoading(true); setMessage(""); setError(false);
    try {
      const endpoint = mode === "login" ? "login" : mode === "forgot" ? "forgot-password" : "reset-password";
      const body = mode === "login" ? { email, password } : mode === "forgot" ? { email } : { email, otp, password };
      const response = await fetch(`${API_URL}/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Request failed.");
      if (mode === "login") {
        if (!data.authenticated || !data.token || !data.user) throw new Error("Authentication failed.");
        localStorage.setItem("token", data.token); localStorage.setItem("user", JSON.stringify(data.user)); onLogin(data.user);
      } else { changeMode(mode === "forgot" ? "reset" : "login"); setMessage(data.message); }
    } catch (err) { setError(true); setMessage(err.message || "Unable to connect."); }
    finally { setLoading(false); }
  }
  return <main className="login-page"><div className="login-shell">
        <div className="login-brand-panel">
          <div className="login-brand">
            <span className="login-brand-mark" aria-hidden="true">✧</span>
            <span>Pranali<small>Jewellers</small></span>
          </div>
          <p>Jewellery <br />billing</p>
        </div>

<section className="login-card" aria-labelledby="login-title"><div className="login-content">
<h1 id="login-title">{mode === "login" ? "Sign in" : mode === "forgot" ? "Forgot password" : "Reset password"}</h1>
<p className="login-intro">{mode === "login" ? "Sign in with your authorized email and password." : mode === "forgot" ? "Request a code to set or reset your password." : `Enter the code sent to ${email} and choose a new password.`}</p>
<form onSubmit={submit}>
<label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} readOnly={mode === "reset"} required />
{mode === "reset" && <><label htmlFor="otp">Verification code</label><input id="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} required /></>}
{mode !== "forgot" && <><label htmlFor="password">{mode === "reset" ? "New password" : "Password"}</label><input id="password" type={show ? "text" : "password"} autoComplete={mode === "reset" ? "new-password" : "current-password"} minLength={mode === "reset" ? 8 : undefined} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} required /><button type="button" className="login-change-email" onClick={() => setShow(!show)}>{show ? "Hide password" : "Show password"}</button></>}
{mode === "reset" && <><label htmlFor="confirm">Confirm password</label><input id="confirm" type={show ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} required /></>}
<button className="login-submit" disabled={loading} type="submit">{loading ? "Please wait..." : mode === "login" ? "Sign in" : mode === "forgot" ? "Send OTP" : "Reset password"}<span aria-hidden="true">→</span></button>
<button type="button" className="login-change-email" disabled={loading} onClick={() => changeMode(mode === "login" ? "forgot" : "login")}>{mode === "login" ? "Forgot password? / First-time setup" : "Back to sign in"}</button>
{mode === "reset" && <button type="button" className="login-change-email" disabled={loading} onClick={() => changeMode("forgot")}>Request another code</button>}
</form>{message && <p role="status" className={`login-notice ${error ? "login-notice-error" : "login-notice-success"}`}>{message}</p>}
<p className="login-footer">Authorized access only</p></div></section></div></main>;
}
