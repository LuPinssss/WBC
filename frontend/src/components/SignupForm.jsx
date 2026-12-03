
import { useState } from "react";
import Icon from "./Icon";
import InputField from "./InputField";
import FormMessage from "./FormMessage";
import { apiRequest } from "../api/client";

const INITIAL_VALUES = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  relationshipToPrisoner: "",
  validIDType: "",
  validIDNumber: "",
  password: "",
  confirmPassword: "",
};

export default function SignupForm({ onSwitchMode }) {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const validateForm = () => {
    if (values.firstName.trim().length < 2) {
      return "First name must contain at least 2 characters.";
    }

    if (values.lastName.trim().length < 2) {
      return "Last name must contain at least 2 characters.";
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
      return "Please enter a valid email address.";
    }

    if (!/^[0-9+\-()\s]{7,20}$/.test(values.phone)) {
      return "Please enter a valid contact number.";
    }

    if (!values.validIDType.trim()) {
      return "Please enter your valid ID type.";
    }

    if (!values.validIDNumber.trim()) {
      return "Please enter your valid ID number.";
    }

    if (values.password.length < 8 || values.password.length > 128) {
      return "Password must contain 8 to 128 characters.";
    }

    if (
      !/[A-Z]/.test(values.password) ||
      !/[a-z]/.test(values.password) ||
      !/[0-9]/.test(values.password) ||
      !/[^A-Za-z0-9]/.test(values.password)
    ) {
      return "Password must contain uppercase, lowercase, a number, and a special character.";
    }

    if (values.password !== values.confirmPassword) {
      return "Passwords do not match.";
    }

    return null;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage(null);

    const error = validateForm();

    if (error) {
      setMessage({ type: "err", text: error });
      return;
    }

    setLoading(true);

    try {
      const payload = {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        contactNumber: values.phone.trim(),
        relationshipToPrisoner:
          values.relationshipToPrisoner.trim() || null,
        validIDType: values.validIDType.trim(),
        validIDNumber: values.validIDNumber.trim(),
        password: values.password,
      };

      await apiRequest("/Auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setMessage({
        type: "ok",
        text: "Registration successful! Your account is pending verification by an Administrator or Super Admin. You can log in once it has been approved.",
      });

      setValues(INITIAL_VALUES);
    } catch (error) {
      setMessage({
        type: "err",
        text: error.message || "Registration failed. Please try again.",
      });
    } finally {
      setLoading(false);
    }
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
          icon="user"
          className="compact"
          name="relationshipToPrisoner"
          placeholder="Relationship to Prisoner (Optional)"
          value={values.relationshipToPrisoner}
          onChange={handleChange}
        />

        <InputField
          icon="idCard"
          className="compact"
          name="validIDType"
          placeholder="Valid ID Type (e.g. National ID)"
          value={values.validIDType}
          onChange={handleChange}
        />

        <InputField
          icon="idCard"
          className="compact"
          name="validIDNumber"
          placeholder="Valid ID Number"
          value={values.validIDNumber}
          onChange={handleChange}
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

      <button
        type="submit"
        className="primary"
        disabled={loading}
      >
        <Icon name="userPlus" />
        {loading ? "Submitting..." : "Register Account"}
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
