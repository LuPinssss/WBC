
import { useEffect, useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import FormMessage from "./FormMessage";
import { passwordStrengthError, validateLogin } from "../utils/validation";
import { apiRequest, setAuthSession } from "../api/client";

const REMEMBER_KEY = "wbc_remembered_login";

function getRoleFromResponse(data) {
  return String(
    data?.role ??
      data?.Role ??
      data?.user?.role ??
      data?.user?.Role ??
      data?.user?.roleName ??
      data?.user?.RoleName ??
      ""
  ).trim();
}

export default function LoginForm({
  onSwitchMode,
  onSuccess,
  onLoginSuccess,
}) {
  const [values, setValues] = useState({
    username: "",
    password: "",
  });

  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  // Forgot and reset password state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [tokenRequested, setTokenRequested] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotStatus, setForgotStatus] = useState(null);

  // Restore remembered username
  useEffect(() => {
    try {
      const savedLogin = localStorage.getItem(REMEMBER_KEY);

      if (savedLogin) {
        setValues((prev) => ({
          ...prev,
          username: savedLogin,
        }));

        setRememberMe(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setValues((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const handleRememberChange = (event) => {
    const checked = event.target.checked;

    setRememberMe(checked);

    try {
      if (!checked) {
        localStorage.removeItem(REMEMBER_KEY);
      } else if (values.username.trim()) {
        localStorage.setItem(
          REMEMBER_KEY,
          values.username.trim()
        );
      }
    } catch {
      // Ignore storage errors
    }
  };

  // Login
  const handleSubmit = async (event) => {
    event.preventDefault();

    const error = validateLogin(values);

    if (error) {
      setMessage({
        type: "err",
        text: error,
      });
      return;
    }

    const loginId = values.username.trim();

    setLoading(true);
    setMessage({
      type: "ok",
      text: `Signing in as ${loginId}...`,
    });

    try {
      const { data } = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: loginId,
          password: values.password,
        }),
      });

      const userData = data?.user ?? data;
      const role = getRoleFromResponse(data);
      const normalizedRole = role.toLowerCase();

      const token =
        data?.token ??
        data?.Token ??
        data?.accessToken ??
        data?.jwt ??
        userData?.token ??
        userData?.Token ??
        "";

      if (!token) {
        throw new Error(
          "Server did not return an authentication token."
        );
      }

      if (!normalizedRole) {
        throw new Error(
          "Login succeeded, but no account role was returned."
        );
      }

      const sessionPayload = {
        ...userData,
        ...data,
        role,
        token,
        rememberMe,
      };

      // Save session
      setAuthSession(sessionPayload);

      // Remember username, never password
      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBER_KEY, loginId);
        } else {
          localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {
        // Ignore storage errors
      }

      setMessage({
        type: "ok",
        text: `Welcome${userData?.firstName || userData?.FirstName
          ? `, ${userData.firstName || userData.FirstName}`
          : ""} (${role})!`,
      });

      // Let App.jsx handle role-based routing
      const callback =
        typeof onSuccess === "function"
          ? onSuccess
          : onLoginSuccess;

      if (typeof callback === "function") {
        callback(sessionPayload);
        return;
      }

      // Fallback routing
      if (normalizedRole === "visitor") {
        window.location.replace("/");
      } else if (normalizedRole === "personnel") {
        window.location.replace("/employee/home");
      } else if (normalizedRole === "administrator") {
        window.location.hash = "#/admin";
      } else if (normalizedRole === "super admin") {
        window.location.hash = "#/superadmin";
      } else {
        throw new Error("Unsupported account role.");
      }
    } catch (err) {
      setMessage({
        type: "err",
        text: err?.message || "Login failed. Check your credentials.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Request password reset token
  const handleRequestResetToken = async (event) => {
    event.preventDefault();

    const targetEmail = (
      forgotEmail || values.username
    ).trim();

    if (!targetEmail || !targetEmail.includes("@")) {
      setForgotStatus({
        type: "err",
        text: "Please enter a valid account email address.",
      });
      return;
    }

    setForgotLoading(true);
    setForgotStatus(null);

    try {
      const { data } = await apiRequest(
        "/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({
            email: targetEmail,
          }),
        }
      );

      setForgotEmail(targetEmail);
      setTokenRequested(true);
      setResetToken("");

      // The code is emailed; the API never returns it.
      setForgotStatus({
        type: "ok",
        text:
          data?.message ||
          "If an active account matches that email, a reset code has been sent to it.",
      });
    } catch (err) {
      setForgotStatus({
        type: "err",
        text:
          err?.message ||
          "Could not request a reset code.",
      });
    } finally {
      setForgotLoading(false);
    }
  };

  // Reset password
  const handleResetPasswordSubmit = async (event) => {
    event.preventDefault();

    const targetEmail = (
      forgotEmail || values.username
    ).trim();

    if (!targetEmail || !resetToken.trim()) {
      setForgotStatus({
        type: "err",
        text: "Enter your email and the reset code from the email we sent you.",
      });
      return;
    }

    const passwordError = passwordStrengthError(newPassword);
    if (passwordError) {
      setForgotStatus({ type: "err", text: passwordError });
      return;
    }

    setForgotLoading(true);
    setForgotStatus(null);

    try {
      const { data } = await apiRequest(
        "/auth/reset-password",
        {
          method: "POST",
          body: JSON.stringify({
            email: targetEmail,
            token: resetToken.trim(),
            newPassword,
          }),
        }
      );

      setValues((prev) => ({
        ...prev,
        username: targetEmail,
        password: "",
      }));

      setNewPassword("");
      setResetToken("");
      setTokenRequested(false);
      setForgotOpen(false);

      setMessage({
        type: "ok",
        text:
          data?.message ||
          "Password reset successful. Please log in.",
      });
    } catch (err) {
      setForgotStatus({
        type: "err",
        text:
          err?.message ||
          "Failed to reset password.",
      });
    } finally {
      setForgotLoading(false);
    }
  };

  // Forgot password screen
  if (forgotOpen) {
    return (
      <div>
        <h3 className="title">
          Forgot &amp; Reset Password
        </h3>

        <p className="sub">
          {tokenRequested
            ? "Check your email for the reset code, then choose a new password"
            : "We will email you a one-time reset code"}
        </p>

        <FormMessage message={forgotStatus} />

        <form
          onSubmit={
            tokenRequested
              ? handleResetPasswordSubmit
              : handleRequestResetToken
          }
          noValidate
        >
          <InputField
            icon="user"
            name="forgotEmail"
            placeholder="Account Email"
            value={forgotEmail}
            onChange={(e) =>
              setForgotEmail(e.target.value)
            }
            autoComplete="email"
          />

          {tokenRequested && (
            <>
              <InputField
                icon="lock"
                name="resetToken"
                placeholder="Reset Code (from your email)"
                autoComplete="one-time-code"
                value={resetToken}
                onChange={(e) =>
                  setResetToken(e.target.value)
                }
              />

              <InputField
                icon="lock"
                type="password"
                name="newPassword"
                placeholder="New Password (8+ chars, Aa, 1, !)"
                value={newPassword}
                onChange={(e) =>
                  setNewPassword(e.target.value)
                }
                autoComplete="new-password"
              />
            </>
          )}

          <button
            type="submit"
            className="primary"
            disabled={forgotLoading}
          >
            {forgotLoading
              ? "Processing..."
              : tokenRequested
                ? "Reset Password"
                : "Email Me a Reset Code"}
          </button>

          <div
            style={{
              marginTop: "0.75rem",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            {tokenRequested && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setTokenRequested(false);
                  setResetToken("");
                  setForgotStatus(null);
                }}
              >
                Send a New Code
              </button>
            )}

            <button
              type="button"
              className="link"
              onClick={() => {
                setForgotOpen(false);
                setTokenRequested(false);
                setForgotStatus(null);
              }}
            >
              Back to Login
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Login screen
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
            onChange={handleRememberChange}
          />
          Remember Me
        </label>

        <button
          type="button"
          className="link"
          onClick={() => {
            setForgotEmail(values.username.trim());
            setTokenRequested(false);
            setForgotStatus(null);
            setForgotOpen(true);
          }}
        >
          Forgot Password?
        </button>
      </div>

      <button
        type="submit"
        className="primary"
        disabled={loading}
      >
        {loading ? "Signing in..." : "Login"}
        <Icon name="login" />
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
