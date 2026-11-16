import { useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import FormMessage from "./FormMessage";
import { validateSignup } from "../utils/validation";

const INITIAL_VALUES = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  username: "",
  password: "",
  confirmPassword: "",
};

export default function SignupForm({ onSwitchMode }) {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [message, setMessage] = useState(null);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    const error = validateSignup(values);
    if (error) {
      setMessage({ type: "err", text: error });
      return;
    }

    // TODO: replace with a real API call.
    setMessage({
      type: "ok",
      text: "Registration submitted. An administrator will review your account.",
    });
  };

  return (
    <form className="signup-form" onSubmit={handleSubmit} noValidate>
      <h3 className="title">Create An Account</h3>
      <p className="sub">
        Register to access the W.B.C system and manage your profile.
      </p>

      <FormMessage message={message} />

      <div className="grid">
        <InputField
          icon="user"
          name="firstName"
          placeholder="First name"
          value={values.firstName}
          onChange={handleChange}
          autoComplete="given-name"
        />
        <InputField
          icon="user"
          name="lastName"
          placeholder="Last name"
          value={values.lastName}
          onChange={handleChange}
          autoComplete="family-name"
        />
        <InputField
          icon="mail"
          type="email"
          className="full"
          name="email"
          placeholder="Email Address"
          value={values.email}
          onChange={handleChange}
          autoComplete="email"
        />
        <InputField
          icon="phone"
          type="tel"
          className="compact"
          name="phone"
          placeholder="Contact Number"
          value={values.phone}
          onChange={handleChange}
          autoComplete="tel"
        />
        <InputField
          icon="idCard"
          className="compact"
          name="username"
          placeholder="Username"
          value={values.username}
          onChange={handleChange}
          autoComplete="username"
        />
        <InputField
          icon="lock"
          type="password"
          className="compact"
          name="password"
          placeholder="Password"
          value={values.password}
          onChange={handleChange}
          autoComplete="new-password"
        />
        <InputField
          icon="lock"
          type="password"
          className="compact"
          name="confirmPassword"
          placeholder="Confirm Password"
          value={values.confirmPassword}
          onChange={handleChange}
          autoComplete="new-password"
        />
      </div>

      <button type="submit" className="primary">
        <Icon name="userPlus" />
        Register Account
      </button>

      <div className="foot">
        Already have an Account?
        <button
          type="button"
          className="link"
          onClick={() => onSwitchMode("login")}
        >
          Login Here →
        </button>
      </div>
    </form>
  );
}