import { useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import FormMessage from "./FormMessage";
import { validateLogin } from "../utils/validation";

function getCandidateApiBases() {
  const bases = [];
  const envUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
  if (envUrl) bases.push(envUrl);

  const host = window.location.hostname || "localhost";
  const isLocal = host === "localhost" || host === "127.0.0.1";

  // Same-origin / Vite proxy first when on localhost
  if (isLocal) {
    bases.push("");
  }

  // Common backend ports on current host (works across devices on LAN too)
  const commonPorts = [5214, 5000, 5001, 5155, 7080];
  for (const port of commonPorts) {
    const scheme = port === 7080 ? "https" : "http";
    const candidate = `${scheme}://${host}:${port}`;
    if (!bases.includes(candidate)) bases.push(candidate);
  }

  return bases;
}

async function postLoginToApi(payload) {
  const bases = getCandidateApiBases();
  let lastError = null;

  for (const base of bases) {
    try {
      const res = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      return { res, data, apiBase: base || window.location.origin };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("Unable to reach backend API.");
}

export default function LoginForm({ onSwitchMode }) {
  const [values, setValues] = useState({ username: "", password: "" });
  const [rememberMe, setRememberMe] = useState(false);
  const [message, setMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const error = validateLogin(values);
    if (error) {
      setMessage({ type: "err", text: error });
      return;
    }

    const loginId = values.username.trim();
    setSubmitting(true);
    setMessage({ type: "ok", text: `Signing in as ${loginId}…` });

    try {
      const { res, data, apiBase } = await postLoginToApi({
        email: loginId,
        username: loginId,
        password: values.password,
      });

      if (!res.ok) {
        setMessage({
          type: "err",
          text: data.message || "Login failed. Check credentials.",
        });
        setSubmitting(false);
        return;
      }

      localStorage.setItem(
        "wbc_auth",
        JSON.stringify({ ...data, apiBase, rememberMe })
      );
      window.location.href = "/employee/home";
    } catch {
      setMessage({
        type: "err",
        text: "Cannot reach backend API on any configured port. Make sure dotnet run is running.",
      });
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h3 className="title">Welcome Back!</h3>
      <p className="sub">
        Access your account to manage records, visitation, and operations
      </p>

      <FormMessage message={message} />

      <InputField
        icon="user"
        name="username"
        placeholder="Email"
        value={values.username}
        onChange={handleChange}
        autoComplete="username"
      />
      <InputField
        icon="lock"
        type="password"
        name="password"
        placeholder="Password"
        value={values.password}
        onChange={handleChange}
        autoComplete="current-password"
      />

      <div className="row">
        <label className="chk">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
          />
          Remember Me
        </label>

        <button type="button" className="link">
          Forgot Password?
        </button>
      </div>

      <button type="submit" className="primary" disabled={submitting}>
        {submitting ? "Signing in..." : "Login"} <Icon name="login" />
      </button>

      <div className="or">OR</div>

      <div className="cta">
        <b>Don’t have an account yet?</b>
        Register now to access the system
        <button
          type="button"
          className="outline"
          onClick={() => onSwitchMode("signup")}
        >
          <Icon name="userPlus" />
          Sign Up
        </button>
      </div>
    </form>
  );
}