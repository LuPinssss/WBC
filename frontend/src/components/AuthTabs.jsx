import Icon from "./Icon";

const TABS = [
  { id: "login", label: "Login", icon: "lock" },
  { id: "signup", label: "Sign Up", icon: "userPlus" },
];

export default function AuthTabs({ mode, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          className="tab"
          aria-selected={mode === tab.id}
          onClick={() => onChange(tab.id)}
        >
          <Icon name={tab.icon} />
          {tab.label}
        </button>
      ))}
    </div>
  );
}
