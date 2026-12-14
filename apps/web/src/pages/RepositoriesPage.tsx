import React, { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchRepositories,
  registerRepository,
  uploadRepositoryZip,
  deleteRepository,
  Repository,
} from "../api/client";
import { useToast } from "../components/ToastProvider";

const QUICK_EXAMPLES = [
  { label: "psf/requests", url: "https://github.com/psf/requests" },
  { label: "pallets/flask", url: "https://github.com/pallets/flask" },
  { label: "Divyanshu123-code/repoit", url: "https://github.com/Divyanshu123-code/repoit" },
];

export const RepositoriesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [githubUrl, setGithubUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const { data: repositories, isLoading, error } = useQuery<Repository[]>({
    queryKey: ["repositories"],
    queryFn: fetchRepositories,
    refetchInterval: 5000,
  });

  const registerMutation = useMutation({
    mutationFn: registerRepository,
    onSuccess: (newRepo) => {
      setGithubUrl("");
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      navigate(`/repositories/${newRepo.id}`);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const uploadMutation = useMutation({
    mutationFn: uploadRepositoryZip,
    onSuccess: (newRepo) => {
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      navigate(`/repositories/${newRepo.id}`);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteRepository,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      showToast("Repository deleted", "success");
    },
    onError: (err: Error) => {
      showToast(err.message, "error");
    },
  });

  const handleRegisterUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!githubUrl.trim()) {
      setFormError("Please enter a GitHub repository URL");
      return;
    }
    setFormError(null);
    registerMutation.mutate(githubUrl.trim());
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    uploadMutation.mutate(file);
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, { bg: string; text: string; border: string; dot: string }> = {
      ready: { bg: "#ecfdf5", text: "#047857", border: "#a7f3d0", dot: "#10b981" },
      scanning: { bg: "#eff6ff", text: "#1d4ed8", border: "#bfdbfe", dot: "#3b82f6" },
      registered: { bg: "#f8fafc", text: "#475569", border: "#cbd5e1", dot: "#94a3b8" },
      failed: { bg: "#fef2f2", text: "#b91c1c", border: "#fecaca", dot: "#ef4444" },
    };
    const c = colors[status] || { bg: "#f8fafc", text: "#475569", border: "#cbd5e1", dot: "#94a3b8" };
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.38rem",
          padding: "0.22rem 0.65rem",
          borderRadius: "9999px",
          fontSize: "0.72rem",
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.03em",
          backgroundColor: c.bg,
          color: c.text,
          border: `1px solid ${c.border}`,
        }}
      >
        <span
          className={status === "scanning" ? "rp-pulse-dot" : undefined}
          style={{
            width: "6px",
            height: "6px",
            borderRadius: "9999px",
            backgroundColor: c.dot,
            display: "inline-block",
          }}
        />
        {status}
      </span>
    );
  };

  return (
    <div style={{ maxWidth: "1140px", margin: "2rem auto 3rem", padding: "0 1.5rem" }}>
      {/* Hero Header */}
      <div
        style={{
          marginBottom: "1.75rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <span
            style={{
              display: "inline-block",
              fontSize: "0.75rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "#2563eb",
              marginBottom: "0.35rem",
            }}
          >
            Codebase Intelligence Workspace
          </span>
          <h1
            style={{
              fontSize: "2rem",
              fontWeight: 800,
              margin: 0,
              color: "#0f172a",
              letterSpacing: "-0.025em",
            }}
          >
            Repository Hub
          </h1>
          <p style={{ color: "#64748b", margin: "0.4rem 0 0", fontSize: "0.98rem" }}>
            Connect any public GitHub repository or ZIP archive for file-by-file AI explanations, defect risk prediction, and dependency impact mapping.
          </p>
        </div>

        {repositories && repositories.length > 0 && (
          <div
            style={{
              display: "flex",
              gap: "0.75rem",
              alignItems: "center",
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "10px",
              padding: "0.55rem 0.95rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <span style={{ fontSize: "0.8rem", color: "#64748b", fontWeight: 500 }}>Indexed Repos</span>
            <span style={{ fontSize: "1.1rem", fontWeight: 800, color: "#0f172a" }}>{repositories.length}</span>
          </div>
        )}
      </div>

      {/* Registration Card */}
      <div
        className="rp-card-elevated"
        style={{
          padding: "1.6rem",
          marginBottom: "2rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.1rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, margin: 0, color: "#0f172a" }}>
            Connect a Repository
          </h2>
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 500 }}>Quick fill:</span>
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                className="rp-chip"
                onClick={() => setGithubUrl(ex.url)}
                style={{
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "9999px",
                  padding: "0.2rem 0.65rem",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: "#475569",
                  cursor: "pointer",
                }}
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        {formError && (
          <div
            style={{
              padding: "0.75rem 1rem",
              backgroundColor: "#fef2f2",
              color: "#991b1b",
              borderRadius: "8px",
              marginBottom: "1rem",
              fontSize: "0.88rem",
              border: "1px solid #fecaca",
              fontWeight: 500,
            }}
          >
            {formError}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1.35fr 1fr", gap: "1.5rem", alignItems: "stretch" }}>
          {/* GitHub URL form */}
          <div
            style={{
              backgroundColor: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "10px",
              padding: "1.1rem",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
            }}
          >
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.5rem" }}>
              Public GitHub Repository URL
            </label>
            <form onSubmit={handleRegisterUrl} style={{ display: "flex", gap: "0.55rem" }}>
              <input
                type="text"
                placeholder="https://github.com/owner/repository"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                style={{
                  flex: 1,
                  padding: "0.65rem 0.85rem",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "0.9rem",
                  backgroundColor: "#ffffff",
                }}
              />
              <button
                type="submit"
                disabled={registerMutation.isPending}
                className="rp-btn-primary"
                style={{
                  padding: "0.65rem 1.25rem",
                  fontSize: "0.9rem",
                }}
              >
                {registerMutation.isPending ? "Connecting..." : "Connect →"}
              </button>
            </form>
          </div>

          {/* ZIP upload dropzone */}
          <div
            onClick={() => !uploadMutation.isPending && fileInputRef.current?.click()}
            style={{
              backgroundColor: "#f8fafc",
              border: "1.5px dashed #cbd5e1",
              borderRadius: "10px",
              padding: "1.1rem",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              cursor: uploadMutation.isPending ? "not-allowed" : "pointer",
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              onChange={handleFileUpload}
              disabled={uploadMutation.isPending}
              style={{ display: "none" }}
            />
            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>
              {uploadMutation.isPending ? "Uploading ZIP archive..." : "📦 Upload Project ZIP Archive"}
            </span>
            <span style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "0.2rem" }}>
              Click to select a local `.zip` codebase
            </span>
          </div>
        </div>
      </div>

      {/* Repositories List */}
      <div className="rp-card" style={{ overflow: "hidden" }}>
        <div
          style={{
            padding: "1.1rem 1.5rem",
            borderBottom: "1px solid #e2e8f0",
            backgroundColor: "#fafafa",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h2 style={{ fontSize: "1.08rem", fontWeight: 700, margin: 0, color: "#0f172a" }}>
            Connected Repositories
          </h2>
          <span style={{ fontSize: "0.78rem", color: "#64748b" }}>
            Click any repository to inspect files, AI explanations & defect risk
          </span>
        </div>

        {isLoading ? (
          <div style={{ padding: "2.5rem", textAlign: "center", color: "#64748b" }}>Loading repositories...</div>
        ) : error ? (
          <div style={{ padding: "2.5rem", textAlign: "center", color: "#ef4444" }}>
            Failed to load repositories: {(error as Error).message}
          </div>
        ) : !repositories || repositories.length === 0 ? (
          <div style={{ padding: "3.5rem 2rem", textAlign: "center", color: "#64748b" }}>
            <p style={{ margin: "0 0 0.4rem", fontSize: "1.05rem", fontWeight: 600, color: "#334155" }}>
              No repositories connected yet
            </p>
            <p style={{ margin: 0, fontSize: "0.88rem" }}>
              Paste a public GitHub URL above or pick one of the quick-fill examples to get started.
            </p>
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr
                style={{
                  backgroundColor: "#f8fafc",
                  borderBottom: "1px solid #e2e8f0",
                  fontSize: "0.72rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: "#64748b",
                }}
              >
                <th style={{ padding: "0.85rem 1.5rem" }}>Repository</th>
                <th style={{ padding: "0.85rem 1rem" }}>Source</th>
                <th style={{ padding: "0.85rem 1rem" }}>Branch</th>
                <th style={{ padding: "0.85rem 1rem" }}>Status</th>
                <th style={{ padding: "0.85rem 1rem" }}>Last Indexed</th>
                <th style={{ padding: "0.85rem 1.5rem", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {repositories.map((repo) => (
                <tr key={repo.id} style={{ borderBottom: "1px solid #f1f5f9", fontSize: "0.9rem" }}>
                  <td style={{ padding: "1rem 1.5rem", fontWeight: 700, color: "#0f172a" }}>
                    <Link
                      to={`/repositories/${repo.id}`}
                      style={{ color: "#1d4ed8", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
                    >
                      <span>📁</span>
                      <span>{repo.full_name}</span>
                    </Link>
                  </td>
                  <td style={{ padding: "1rem 1rem", color: "#64748b" }}>
                    <span
                      style={{
                        fontSize: "0.74rem",
                        fontWeight: 600,
                        textTransform: "uppercase",
                        backgroundColor: "#f1f5f9",
                        color: "#475569",
                        padding: "0.18rem 0.5rem",
                        borderRadius: "6px",
                      }}
                    >
                      {repo.source}
                    </span>
                  </td>
                  <td style={{ padding: "1rem 1rem", color: "#475569" }}>
                    <code style={{ fontSize: "0.82rem", backgroundColor: "#f1f5f9", padding: "0.15rem 0.45rem", borderRadius: "4px" }}>
                      {repo.default_branch}
                    </code>
                  </td>
                  <td style={{ padding: "1rem 1rem" }}>{getStatusBadge(repo.status)}</td>
                  <td style={{ padding: "1rem 1rem", color: "#64748b", fontSize: "0.84rem" }}>
                    {repo.indexed_at ? new Date(repo.indexed_at).toLocaleString() : "Never"}
                  </td>
                  <td style={{ padding: "1rem 1.5rem", textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: "0.45rem", alignItems: "center" }}>
                      <Link
                        to={`/repositories/${repo.id}/chat`}
                        style={{
                          backgroundColor: "#eff6ff",
                          color: "#1d4ed8",
                          border: "1px solid #bfdbfe",
                          padding: "0.35rem 0.65rem",
                          borderRadius: "6px",
                          textDecoration: "none",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                        }}
                      >
                        💬 AI Chat
                      </Link>
                      <Link
                        to={`/repositories/${repo.id}`}
                        style={{
                          backgroundColor: "#0f172a",
                          color: "#ffffff",
                          padding: "0.38rem 0.8rem",
                          borderRadius: "6px",
                          textDecoration: "none",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                        }}
                      >
                        Overview →
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete repository "${repo.full_name}" and all its indexed data?`)) {
                            deleteMutation.mutate(repo.id);
                          }
                        }}
                        disabled={deleteMutation.isPending}
                        title="Delete repository"
                        style={{
                          backgroundColor: "#fef2f2",
                          color: "#b91c1c",
                          border: "1px solid #fecaca",
                          padding: "0.35rem 0.55rem",
                          borderRadius: "6px",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
