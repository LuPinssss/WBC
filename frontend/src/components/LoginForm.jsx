import { useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import FormMessage from "./FormMessage";
import { validateLogin } from "../utils/validation";
import { apiRequest, setAuthSession } from "../api/client";

export default function LoginForm({ onSwitchMode, onLoginSuccess }) {
  const [values, setValues] = useState({ username: "", password: "" });
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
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

    setLoading(true);
    setMessage(null);
    try {
      const { data } = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: values.username.trim(),
          password: values.password,
        }),
      });

      setAuthSession(data);
      setMessage({ type: "ok", text: `Welcome, ${data.firstName} (${data.role})!` });

      if (typeof onLoginSuccess === "function") {
        onLoginSuccess(data);
      } else if (["Personnel", "Administrator", "Super Admin"].includes(data.role)) {
        window.location.href = "/employee/home";
      }
    } catch (err) {
      setMessage({ type: "err", text: err.message });
    } finally {
      setLoading(false);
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

      <button type="submit" className="primary" disabled={loading}>
        {loading ? "Signing in..." : "Login"} <Icon name="login" />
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