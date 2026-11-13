import { useState } from "react";
import Icon from "./Icon";

export default function InputField({
  icon,
  type = "text",
  name,
  placeholder,
  value,
  onChange,
  autoComplete,
  className = "",
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";

  return (
    <label className={`field ${className}`.trim()}>
      <Icon name={icon} />

      <input
        name={name}
        type={isPassword && showPassword ? "text" : type}
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
      />

      {isPassword && (
        <button
          type="button"
          className="eye"
          aria-label={showPassword ? "Hide password" : "Show password"}
          onClick={() => setShowPassword((visible) => !visible)}
        >
          <Icon name={showPassword ? "eye" : "eyeOff"} />
        </button>
      )}
    </label>
  );
}