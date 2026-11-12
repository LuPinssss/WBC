import Icon from "./Icon";

/** A full-width field with a bold label above its control (select or input). */
export default function LabeledField({ icon, label, trailing, children }) {
  return (
    <label className="field has-label full">
      <Icon name={icon} size="34px" />

      <span className="lbl">
        <b>{label}</b>
        {children}
      </span>

      {trailing}
    </label>
  );
}
