import { useState } from "react";
import "./Login.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  "https://pranali-jwellers-billing.onrender.com"
).replace(/\/+$/, "");

const API_URL = `${API_BASE_URL}/api/auth`;

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function sendOtp(event) {
    event.preventDefault();
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setLoading(true);
    setMessage("");
    setError(false);

    try {
      const response = await fetch(`${API_URL}/send-otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to send OTP.");
      }

      setOtpSent(true);
      setMessage("OTP sent successfully! Check your email.");
    } catch (err) {
      setError(true);
      setMessage(err.message || "Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(event) {
    event.preventDefault();

    setLoading(true);
    setMessage("");
    setError(false);

    try {
      const response = await fetch(`${API_URL}/verify-otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          otp,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "OTP verification failed.");
      }

      if (
        data.authenticated !== true ||
        !data.token ||
        !data.user
      ) {
        throw new Error("Authentication could not be completed.");
      }

      // Save JWT token for 24-hour login session
      localStorage.setItem("token", data.token);

      // Save user information
      localStorage.setItem(
        "user",
        JSON.stringify(data.user)
      );

      // Update React login state
      onLogin(data.user);

    } catch (err) {
      setError(true);
      setMessage(err.message || "OTP verification failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-shell">
        <div className="login-brand-panel">
          <div className="login-brand">
            <span className="login-brand-mark" aria-hidden="true">✧</span>
            <span>Pranali<small>Jewellers</small></span>
          </div>
          <p>Jewellery <br />billing</p>
        </div>

        <section className="login-card" aria-labelledby="login-title">
          <div className="login-content">
            <ol className="login-steps" aria-label="Sign-in progress">
              <li aria-current={!otpSent ? "step" : undefined}>
                <span aria-hidden="true">{otpSent ? "✓" : "1"}</span> Email
              </li>
              <li aria-current={otpSent ? "step" : undefined}>
                <span aria-hidden="true">2</span> Verify code
              </li>
            </ol>

            <h1 id="login-title">{otpSent ? "Check your email" : "Sign in"}</h1>
            <p className="login-intro">
              {otpSent ? (
                <>Enter the six-digit code sent to <strong>{email}</strong>.</>
              ) : (
                "Enter your authorized Gmail address to receive a one-time code."
              )}
            </p>

            {!otpSent ? (
              <form onSubmit={sendOtp}>
                <label htmlFor="email">Gmail address</label>
                <input
                  id="email"
                  type="email"
                  placeholder="you@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
                <button className="login-submit" type="submit" disabled={loading}>
                  {loading ? "Sending OTP..." : "Send OTP"}
                  <span aria-hidden="true">→</span>
                </button>
              </form>
            ) : (
              <form onSubmit={verifyOtp}>
                <label htmlFor="otp">Verification code</label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  value={otp}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  maxLength={6}
                  required
                />
                <button
                  className="login-submit"
                  type="submit"
                  disabled={loading || otp.length !== 6}
                >
                  {loading ? "Verifying..." : "Verify OTP"}
                  <span aria-hidden="true">→</span>
                </button>
                <button
                  type="button"
                  className="login-change-email"
                  onClick={() => {
                    setOtpSent(false);
                    setOtp("");
                    setMessage("");
                    setError(false);
                  }}
                >
                  <span aria-hidden="true">←</span> Change email
                </button>
              </form>
            )}

            {message && (
              <p
                className={`login-notice ${error ? "login-notice-error" : "login-notice-success"}`}
                role="status"
              >
                {message}
              </p>
            )}

            <p className="login-footer">Authorized access only</p>
          </div>
        </section>
      </div>
    </main>
  );
}
