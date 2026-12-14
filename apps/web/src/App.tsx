import React, { useEffect, useState } from "react";
import { Routes, Route, Link, Navigate, useLocation } from "react-router-dom";
import { HealthPage } from "./pages/HealthPage";
import { RepositoriesPage } from "./pages/RepositoriesPage";
import { RepoOverviewPage } from "./pages/RepoOverviewPage";
import { RepoChatPage } from "./pages/RepoChatPage";
import { DefectRiskPage } from "./pages/DefectRiskPage";
import { GraphAnalysisPage } from "./pages/GraphAnalysisPage";
import { ToastProvider } from "./components/ToastProvider";

export const App: React.FC = () => {
  const location = useLocation();
  const isHealth = location.pathname.startsWith("/health");
  const isRepos = !isHealth;

  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = window.localStorage.getItem("repopilot-theme");
    return saved === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    window.localStorage.setItem("repopilot-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  };

  return (
    <ToastProvider>
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "var(--bg-app)",
          color: "var(--text-primary)",
        }}
      >
        {/* Sticky Frosted Header */}
        <header
          style={{
            position: "sticky",
            top: 0,
            zIndex: 40,
            borderBottom: "1px solid var(--border)",
            backgroundColor: theme === "dark" ? "rgba(17, 24, 39, 0.88)" : "rgba(255, 255, 255, 0.88)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            padding: "0.75rem 2rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <Link
              to="/"
              style={{
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.6rem",
              }}
            >
              <span
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "8px",
                  background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 2px 6px rgba(37, 99, 235, 0.3)",
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </span>
              <span
                style={{
                  fontSize: "1.2rem",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: theme === "dark" ? "#f8fafc" : "#0f172a",
                }}
              >
                RepoPilot AI
              </span>
            </Link>

            <span
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
                border: "1px solid rgba(37, 99, 235, 0.25)",
                fontSize: "0.72rem",
                fontWeight: 700,
                padding: "0.18rem 0.55rem",
                borderRadius: "9999px",
                letterSpacing: "0.02em",
              }}
            >
              ML + RAG
            </span>
          </div>

          <nav style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Link
              to="/"
              style={{
                textDecoration: "none",
                color: isRepos ? "var(--accent)" : "var(--text-secondary)",
                backgroundColor: isRepos ? "var(--accent-soft)" : "transparent",
                fontWeight: isRepos ? 600 : 500,
                fontSize: "0.9rem",
                padding: "0.45rem 0.9rem",
                borderRadius: "8px",
              }}
            >
              Repositories
            </Link>
            <Link
              to="/health"
              style={{
                textDecoration: "none",
                color: isHealth ? "var(--accent)" : "var(--text-secondary)",
                backgroundColor: isHealth ? "var(--accent-soft)" : "transparent",
                fontWeight: isHealth ? 600 : 500,
                fontSize: "0.9rem",
                padding: "0.45rem 0.9rem",
                borderRadius: "8px",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
              }}
            >
              <span className="rp-pulse-dot" style={{ backgroundColor: "#10b981" }} />
              Health & Status
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              style={{
                marginLeft: "0.35rem",
                backgroundColor: "var(--surface-muted)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-strong)",
                borderRadius: "8px",
                padding: "0.4rem 0.7rem",
                fontSize: "0.85rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {theme === "light" ? "🌙 Dark" : "☀️ Light"}
            </button>
          </nav>
        </header>

        {/* Main Content Area */}
        <main style={{ flex: 1 }}>
          <Routes>
            <Route path="/" element={<RepositoriesPage />} />
            <Route path="/repositories/:id" element={<RepoOverviewPage />} />
            <Route path="/repositories/:id/chat" element={<RepoChatPage />} />
            <Route path="/repositories/:id/defect-risk" element={<DefectRiskPage />} />
            <Route path="/repositories/:id/graph" element={<GraphAnalysisPage />} />
            <Route path="/health" element={<HealthPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        {/* Subtle Footer */}
        <footer
          style={{
            borderTop: "1px solid var(--border)",
            backgroundColor: "var(--surface)",
            padding: "0.9rem 2rem",
            textAlign: "center",
            fontSize: "0.8rem",
            color: "var(--text-muted)",
          }}
        >
          RepoPilot AI · Tree-sitter AST · XGBoost / Random Forest Defect Risk · NetworkX Impact · Grounded Gemini RAG
        </footer>
      </div>
    </ToastProvider>
  );
};
