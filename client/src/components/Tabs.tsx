interface Props {
  active: "dashboard" | "settings";
  onChange: (tab: "dashboard" | "settings") => void;
}

export function Tabs({ active, onChange }: Props) {
  return (
    <nav className="tabs">
      <button className={active === "dashboard" ? "tab tab-active" : "tab"} onClick={() => onChange("dashboard")}>
        Dashboard
      </button>
      <button className={active === "settings" ? "tab tab-active" : "tab"} onClick={() => onChange("settings")}>
        Settings
      </button>
    </nav>
  );
}
