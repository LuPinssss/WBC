import { useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import FormMessage from "./FormMessage";
import { validateLogin } from "../utils/validation";
import { parseJwtPayload, setStoredSession, wbcApi } from "../services/wbcApi";

export default function LoginForm({ onSwitchMode, onSuccess }) {
  const [values, setValues] = useState({ username: "", password: "" });
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);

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

    setSubmitting(true);
    setMessage({ type: "ok", text: `Signing in as ${values.username.trim()}…` });

    try {
      const res = await wbcApi.auth.login({
        email: values.username.trim(),
        username: values.username.trim(),
        password: values.password,
      });

      const token =
        res?.token || res?.accessToken || res?.jwt || (typeof res === "string" ? res : "");
      if (!token) {
        throw new Error("Server did not return a JWT authentication token.");
      }

      const claims = parseJwtPayload(token);
      const userPayload = {
        ...(res?.user || {}),
        userId: res?.user?.userID ?? res?.user?.userId ?? claims?.userId,
        email: res?.user?.email || claims?.email || values.username.trim(),
        name: res?.user?.fullName || claims?.name || values.username.trim(),
        role: res?.user?.roleName || res?.role || claims?.role || "Visitor",
      };

      setStoredSession(token, userPayload, rememberMe);

      if (onSuccess) {
        onSuccess(userPayload);
      }
    } catch (err) {
      setMessage({
        type: "err",
        text: err.message || "Invalid credentials or backend unavailable.",
      });
    } finally {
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
        placeholder="Username or Email"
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
        {submitting ? "Signing In..." : "Login"} <Icon name="login" />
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