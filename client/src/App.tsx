import { useEffect, useState } from "react";
import { useDashboardStore } from "./store/dashboardStore";
import { Tabs } from "./components/Tabs";
import { Dashboard } from "./components/Dashboard";
import { Settings } from "./components/Settings";

export function App() {
  const [tab, setTab] = useState<"dashboard" | "settings">("dashboard");
  const init = useDashboardStore((s) => s.init);
  const loading = useDashboardStore((s) => s.loading);
  const loadError = useDashboardStore((s) => s.loadError);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>FX Dashboard</h1>
        <Tabs active={tab} onChange={setTab} />
      </header>
      <main>
        {loading && <p className="loading">Loading...</p>}
        {loadError && <p className="load-error">Failed to load dashboard: {loadError}</p>}
        {!loading && !loadError && (tab === "dashboard" ? <Dashboard /> : <Settings />)}
      </main>
    </div>
  );
}
