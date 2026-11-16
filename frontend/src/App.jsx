import HeroPanel from "./components/HeroPanel";
import AuthTabs from "./components/AuthTabs";
import LoginForm from "./components/LoginForm";
import SignupForm from "./components/SignupForm";
import ThemeToggle from "./components/ThemeToggle";
import useAuthMode from "./hooks/useAuthMode";
import useTheme from "./hooks/useTheme";

export default function App() {
  const [mode, setMode] = useAuthMode();
  const [theme, toggleTheme] = useTheme();

  return (
    <div className="shell">
      <HeroPanel />

      <main className="panel">
        <ThemeToggle theme={theme} onToggle={toggleTheme} />

        <div className="box">
          <AuthTabs mode={mode} onChange={setMode} />
          <div className="pane" key={mode}>
            {mode === "login" ? (
              <LoginForm onSwitchMode={setMode} />
            ) : (
              <SignupForm onSwitchMode={setMode} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
