import { useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import SelectField from "./SelectField";
import LabeledField from "./LabeledField";
import FormMessage from "./FormMessage";
import { ACCOUNT_ROLES, PURPOSES } from "../constants/options";
import { validateSignup } from "../utils/validation";

const INITIAL_VALUES = {
  fullName: "",
  email: "",
  phone: "",
  username: "",
  password: "",
  confirmPassword: "",
  role: "",
  purpose: "",
  prisonerId: "",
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
    <form onSubmit={handleSubmit} noValidate>
      <h3 className="title">Create An Account</h3>
      <p className="sub">
        Register to access the W.B.C system and manage your profile.
      </p>

      <FormMessage message={message} />

      <div className="grid">
        <InputField
          icon="user"
          name="fullName"
          placeholder="Full name"
          value={values.fullName}
          onChange={handleChange}
          autoComplete="name"
        />
        <InputField
          icon="mail"
          type="email"
          name="email"
          placeholder="Email Address"
          value={values.email}
          onChange={handleChange}
          autoComplete="email"
        />
        <InputField
          icon="phone"
          type="tel"
          name="phone"
          placeholder="Contact Number"
          value={values.phone}
          onChange={handleChange}
          autoComplete="tel"
        />
        <InputField
          icon="idCard"
          name="username"
          placeholder="Username"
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
          autoComplete="new-password"
        />
        <InputField
          icon="lock"
          type="password"
          name="confirmPassword"
          placeholder="Confirm Password"
          value={values.confirmPassword}
          onChange={handleChange}
          autoComplete="new-password"
        />

        <SelectField
          icon="users"
          label="Account Role"
          name="role"
          placeholder="Select your Role"
          options={ACCOUNT_ROLES}
          value={values.role}
          onChange={handleChange}
        />
        <SelectField
          icon="link"
          label="Relationship / Purpose"
          name="purpose"
          placeholder="Select Purpose"
          options={PURPOSES}
          value={values.purpose}
          onChange={handleChange}
        />

        <LabeledField icon="bars" label="Prisoner ID (If applicable)">
          <input
            name="prisonerId"
            placeholder="Enter the ID of the Prisoner you are related to"
            value={values.prisonerId}
            onChange={handleChange}
          />
        </LabeledField>
      </div>

      <div className="notice">
        <Icon name="alert" />
        Your account will be reviewed by the system administrator before you can
        access full features.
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
