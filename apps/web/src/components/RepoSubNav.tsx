import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { QuickFileJumpModal } from "./QuickFileJumpModal";

export const RepoSubNav: React.FC<{ repoId: string; repoName?: string }> = ({ repoId, repoName }) => {
  const location = useLocation();
  const [jumpOpen, setJumpOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setJumpOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const base = `/repositories/${repoId}`;
  const path = location.pathname;

  const tabs = [
    { label: "📁 Overview & Files", to: base, active: path === base },
    { label: "💬 AI Assistant", to: `${base}/chat`, active: path.startsWith(`${base}/chat`) },
    { label: "🕸️ Graph & Findings", to: `${base}/graph`, active: path.startsWith(`${base}/graph`) },
    { label: "🎯 Defect Risk", to: `${base}/defect-risk`, active: path.startsWith(`${base}/defect-risk`) },
  ];

  return (
    <>
      <div
        style={{
          backgroundColor: "var(--surface)",
          borderBottom: "1px solid var(--border)",
          padding: "0.55rem 2rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
          {repoName && (
            <span
              style={{
                fontSize: "0.82rem",
                fontWeight: 700,
                color: "var(--text-secondary)",
                marginRight: "0.5rem",
                paddingRight: "0.75rem",
                borderRight: "1px solid var(--border)",
              }}
            >
              {repoName}
            </span>
          )}
          {tabs.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              style={{
                textDecoration: "none",
                fontSize: "0.84rem",
                fontWeight: tab.active ? 700 : 500,
                color: tab.active ? "var(--accent)" : "var(--text-secondary)",
                backgroundColor: tab.active ? "var(--accent-soft)" : "transparent",
                padding: "0.38rem 0.8rem",
                borderRadius: "8px",
                border: tab.active ? "1px solid rgba(37,99,235,0.22)" : "1px solid transparent",
              }}
            >
              {tab.label}
            </Link>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setJumpOpen(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            backgroundColor: "var(--surface-muted)",
            color: "var(--text-secondary)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            padding: "0.35rem 0.75rem",
            fontSize: "0.8rem",
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          <span>🔍 Jump to file...</span>
          <kbd
            style={{
              fontSize: "0.7rem",
              padding: "0.1rem 0.35rem",
              borderRadius: "4px",
              border: "1px solid var(--border-strong)",
              backgroundColor: "var(--surface)",
            }}
          >
            ⌘K
          </kbd>
        </button>
      </div>

      <QuickFileJumpModal repoId={repoId} isOpen={jumpOpen} onClose={() => setJumpOpen(false)} />
    </>
  );
};
