const REQUIRED_SIGNUP_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "username",
  "password",
  "confirmPassword",
];

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

/**
 * Same rule as the API (Services/Security/PasswordPolicy.cs): 8-128 characters with an
 * uppercase letter, a lowercase letter, a number and a special character.
 * Returns an error message string, or null when the password is strong enough.
 */
export function passwordStrengthError(password) {
  const value = String(password || "");
  if (value.length < 8 || value.length > 128) {
    return "Use a password with 8 to 128 characters.";
  }
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
    return "Use uppercase and lowercase letters, a number and a special character in your password.";
  }
  return null;
}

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
  const passwordError = passwordStrengthError(values.password);
  if (passwordError) return passwordError;
  if (values.password !== values.confirmPassword) return "Passwords do not match.";

  return null;
}
