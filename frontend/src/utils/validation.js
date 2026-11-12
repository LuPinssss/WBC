const REQUIRED_SIGNUP_FIELDS = [
  "fullName",
  "email",
  "phone",
  "username",
  "password",
  "confirmPassword",
  "role",
  "purpose",
];

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

/** Returns an error message string, or null when the login form is valid. */
export function validateLogin({ username, password }) {
  if (!username.trim() || !password) {
    return "Enter your username or email and your password.";
  }
  return null;
}

/** Returns an error message string, or null when the sign-up form is valid. */
export function validateSignup(values) {
  const hasEmptyField = REQUIRED_SIGNUP_FIELDS.some(
    (field) => !values[field].trim()
  );

  if (hasEmptyField) return "Complete every required field before registering.";
  if (!EMAIL_PATTERN.test(values.email)) return "Enter a valid email address.";
  if (values.password.length < 8) return "Use a password with at least 8 characters.";
  if (values.password !== values.confirmPassword) return "Passwords do not match.";

  return null;
}
