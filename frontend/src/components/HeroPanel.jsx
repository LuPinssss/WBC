import prisonPhoto from "../assets/prison.png";
import wbcLogo from "../assets/wbc-logo.png";

const ShieldIcon = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <path
      d="M32 4 8 12v18c0 14 10 24 24 30 14-6 24-16 24-30V12z"
      fill="#1a2480"
      stroke="#5167b5"
      strokeWidth="5"
    />
    <path
      d="m32 20 4 8 9 1-6.5 6 2 9L32 40.5 23.5 44l2-9-6.5-6 9-1z"
      fill="#3b49b8"
    />
  </svg>
);

const CalendarIcon = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="30" fill="#14205f" />
    <rect x="15" y="17" width="34" height="30" rx="4" fill="#fff" />
    <rect x="21" y="12" width="4" height="9" rx="2" fill="#fff" />
    <rect x="39" y="12" width="4" height="9" rx="2" fill="#fff" />
    <g fill="#14205f">
      {[29, 36].flatMap((y) =>
        [19, 26, 33, 40].map((x) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="5" height="4" />
        ))
      )}
    </g>
  </svg>
);

const DatabaseIcon = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <g fill="#10185c" stroke="#8b94cc" strokeWidth="2">
      <path d="M8 14c0-5 11-8 24-8s24 3 24 8v8c0 5-11 8-24 8S8 27 8 22z" />
      <path d="M8 30c0 5 11 8 24 8s24-3 24-8v10c0 5-11 8-24 8S8 45 8 40z" />
      <path d="M8 46c0 5 11 8 24 8s24-3 24-8v4c0 5-11 8-24 8S8 55 8 50z" />
    </g>
  </svg>
);

const FEATURES = [
  { label: "Separation Management", Icon: ShieldIcon },
  { label: "Visitation Management", Icon: CalendarIcon },
  { label: "Secure Records", Icon: DatabaseIcon },
];

export default function HeroPanel() {
  return (
    <aside className="hero" style={{ "--hero-image": `url(${prisonPhoto})` }}>
      <div className="brand">
        <img className="logo" src={wbcLogo} alt="W.B.C logo" />
        <h1>White Blood Cell</h1>
      </div>

      <h2>
        Prisoner Cell Separation and
        <br />
        Visitation Management System
      </h2>

      <div className="rule" />

      <p>
        Manage Prison Classification, Visitation, and Facility Records
        Efficiently
      </p>

      <div className="feats">
        {FEATURES.map(({ label, Icon }) => (
          <div className="feat" key={label}>
            <Icon />
            {label}
          </div>
        ))}
      </div>
    </aside>
  );
}
