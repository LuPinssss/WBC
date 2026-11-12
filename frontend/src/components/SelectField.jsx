import Icon from "./Icon";
import LabeledField from "./LabeledField";

export default function SelectField({
  icon,
  label,
  name,
  placeholder,
  options,
  value,
  onChange,
}) {
  return (
    <LabeledField
      icon={icon}
      label={label}
      trailing={<Icon name="chevronDown" size="30px" />}
    >
      <select name={name} value={value} onChange={onChange} aria-label={label}>
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </LabeledField>
  );
}
