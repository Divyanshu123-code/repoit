import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchLatestScan } from "../api/client";

export const QuickFileJumpModal: React.FC<{
  repoId: string;
  isOpen: boolean;
  onClose: () => void;
}> = ({ repoId, isOpen, onClose }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  const { data: scan } = useQuery({
    queryKey: ["latest_scan", repoId],
    queryFn: () => fetchLatestScan(repoId),
    enabled: isOpen && Boolean(repoId),
  });

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
    }
  }, [isOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modules = scan?.metrics_summary?.modules || [];
  const filtered = modules.filter((m) =>
    m.path.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        backgroundColor: "rgba(15, 23, 42, 0.55)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        paddingTop: "10vh",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="rp-card-elevated"
        style={{
          width: "100%",
          maxWidth: "580px",
          margin: "0 1rem",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "0.9rem 1rem", borderBottom: "1px solid var(--border)", display: "flex", gap: "0.6rem", alignItems: "center" }}>
          <span style={{ color: "var(--text-muted)", fontSize: "1rem" }}>🔍</span>
          <input
            autoFocus
            type="text"
            placeholder="Jump to file path (e.g. scan_service.py, config)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              fontSize: "0.95rem",
              color: "var(--text-primary)",
              boxShadow: "none",
            }}
          />
          <kbd
            style={{
              fontSize: "0.7rem",
              padding: "0.15rem 0.4rem",
              borderRadius: "4px",
              border: "1px solid var(--border-strong)",
              color: "var(--text-muted)",
            }}
          >
            ESC
          </kbd>
        </div>

        <div style={{ maxHeight: "340px", overflowY: "auto" }}>
          {filtered.length === 0 ? (
            <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-muted)", fontSize: "0.88rem" }}>
              {modules.length === 0 ? "No indexed files found yet." : "No matching files found."}
            </div>
          ) : (
            filtered.slice(0, 30).map((mod) => (
              <div
                key={mod.path}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "0.65rem 1rem",
                  borderBottom: "1px solid var(--border)",
                  gap: "0.75rem",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/repositories/${repoId}?file=${encodeURIComponent(mod.path)}`);
                  }}
                  className="font-mono"
                  style={{
                    flex: 1,
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    color: "var(--text-primary)",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  📄 {mod.path}
                </button>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{mod.loc} LOC</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(`/repositories/${repoId}/chat?file=${encodeURIComponent(mod.path)}`);
                    }}
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      color: "var(--accent)",
                      border: "1px solid #bfdbfe",
                      borderRadius: "6px",
                      padding: "0.2rem 0.5rem",
                      fontSize: "0.72rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Ask AI
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
