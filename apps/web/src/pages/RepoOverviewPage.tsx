import React, { useState, useEffect } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RepoSubNav } from "../components/RepoSubNav";
import { CodeBlock } from "../components/CodeBlock";
import { useToast } from "../components/ToastProvider";
import {
  fetchRepository,
  fetchLatestScan,
  triggerScan,
  fetchFileDetail,
  generateTestsForFile,
  runGeneratedTest,
  Repository,
  Scan,
  FileDetailResponse,
  GeneratedTestItem,
} from "../api/client";

const STAGES = [
  { id: "queued", label: "Queued", desc: "Waiting for worker" },
  { id: "fetching", label: "Safe Fetch", desc: "Shallow clone / unpack" },
  { id: "filtering", label: "File Filter", desc: "Prune binaries & secrets" },
  { id: "parsing", label: "Tree-sitter", desc: "Extract symbols & imports" },
  { id: "metrics", label: "Code Metrics", desc: "Radon CC & Halstead" },
  { id: "completed", label: "Ready", desc: "Indexed & analyzed" },
];

// ---------------------------------------------------------------------------
// Zero-dependency Lightweight Markdown Renderer
// ---------------------------------------------------------------------------

function renderInlineStyles(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[a-zA-Z0-9_\-\./]+:\d+(?:-\d+)?\])/g);

  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} style={{ color: "#0f172a" }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          style={{
            backgroundColor: "#f1f5f9",
            color: "#0f172a",
            padding: "0.15rem 0.35rem",
            borderRadius: "4px",
            fontSize: "0.85em",
            fontFamily: "ui-monospace, monospace",
            border: "1px solid #e2e8f0",
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

const MarkdownContent: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split("\n");
  const renderedElements: React.ReactNode[] = [];

  let inCodeBlock = false;
  let codeBlockLines: string[] = [];

  lines.forEach((line, index) => {
    if (line.trim().startsWith("```")) {
      if (inCodeBlock) {
        renderedElements.push(
          <div
            key={`code-${index}`}
            style={{
              backgroundColor: "#0f172a",
              color: "#e2e8f0",
              borderRadius: "6px",
              padding: "0.75rem 1rem",
              margin: "0.5rem 0",
              fontFamily: "ui-monospace, monospace",
              fontSize: "0.85rem",
              overflowX: "auto",
            }}
          >
            <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
              {codeBlockLines.join("\n")}
            </pre>
          </div>
        );
        codeBlockLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
        codeBlockLines = [];
      }
      return;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      return;
    }

    if (line.startsWith("### ")) {
      renderedElements.push(
        <h4
          key={index}
          style={{
            fontSize: "1rem",
            fontWeight: 700,
            margin: "0.75rem 0 0.35rem",
            color: "#0f172a",
          }}
        >
          {renderInlineStyles(line.slice(4))}
        </h4>
      );
      return;
    }

    if (line.startsWith("## ")) {
      renderedElements.push(
        <h3
          key={index}
          style={{
            fontSize: "1.1rem",
            fontWeight: 700,
            margin: "0.9rem 0 0.4rem",
            color: "#0f172a",
          }}
        >
          {renderInlineStyles(line.slice(3))}
        </h3>
      );
      return;
    }

    if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
      renderedElements.push(
        <div
          key={index}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "0.5rem",
            margin: "0.25rem 0",
            fontSize: "0.92rem",
            lineHeight: 1.55,
            color: "#334155",
          }}
        >
          <span style={{ color: "#2563eb", fontWeight: "bold" }}>•</span>
          <div>{renderInlineStyles(line.trim().slice(2))}</div>
        </div>
      );
      return;
    }

    const numMatch = line.trim().match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      renderedElements.push(
        <div
          key={index}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "0.5rem",
            margin: "0.25rem 0",
            fontSize: "0.92rem",
            lineHeight: 1.55,
            color: "#334155",
          }}
        >
          <span style={{ color: "#2563eb", fontWeight: 700, minWidth: "1.2rem" }}>
            {numMatch[1]}.
          </span>
          <div>{renderInlineStyles(numMatch[2])}</div>
        </div>
      );
      return;
    }

    if (!line.trim()) {
      renderedElements.push(<div key={index} style={{ height: "0.35rem" }} />);
      return;
    }

    renderedElements.push(
      <p
        key={index}
        style={{
          margin: "0.35rem 0",
          fontSize: "0.93rem",
          lineHeight: 1.6,
          color: "#334155",
        }}
      >
        {renderInlineStyles(line)}
      </p>
    );
  });

  return <div>{renderedElements}</div>;
};

export const RepoOverviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const repoId = id || "";
  const queryClient = useQueryClient();

  const [searchParams] = useSearchParams();
  const [selectedFile, setSelectedFile] = useState<string | null>(() => searchParams.get("file"));
  const [activeModalTab, setActiveModalTab] = useState<
    "purpose" | "data" | "bugs" | "fixes" | "code"
  >("purpose");

  useEffect(() => {
    const fileParam = searchParams.get("file");
    if (fileParam) {
      setSelectedFile(fileParam);
    }
  }, [searchParams]);

  useEffect(() => {
    setGeneratedTestResult(null);
  }, [selectedFile]);
  const [fileFilterQuery, setFileFilterQuery] = useState("");
  const [copiedFixIndex, setCopiedFixIndex] = useState<number | null>(null);
  const [generatedTestResult, setGeneratedTestResult] = useState<GeneratedTestItem | null>(null);
  const [isRunningTest, setIsRunningTest] = useState(false);
  const { showToast } = useToast();

  // 1. Fetch Repository details
  const {
    data: repository,
    isLoading: isRepoLoading,
    error: repoError,
  } = useQuery<Repository>({
    queryKey: ["repository", repoId],
    queryFn: () => fetchRepository(repoId),
    enabled: Boolean(repoId),
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === "scanning" ? 1000 : 5000;
    },
  });

  // 2. Fetch Latest Scan (live poll when scanning/in_progress)
  const { data: latestScan } = useQuery<Scan | null>({
    queryKey: ["latest_scan", repoId],
    queryFn: () => fetchLatestScan(repoId),
    enabled: Boolean(repoId),
    refetchInterval: (query) => {
      const scan = query.state.data;
      const isScanning =
        repository?.status === "scanning" ||
        scan?.status === "in_progress" ||
        scan?.status === "pending";
      return isScanning ? 1000 : false;
    },
  });

  // 3. Fetch File Detail (when a file is clicked)
  const {
    data: fileDetail,
    isLoading: isFileDetailLoading,
    error: fileDetailError,
  } = useQuery<FileDetailResponse>({
    queryKey: ["file_detail", repoId, selectedFile],
    queryFn: () => fetchFileDetail(repoId, selectedFile!),
    enabled: Boolean(repoId && selectedFile),
  });

  // 4. Trigger / Re-run scan mutation
  const scanMutation = useMutation({
    mutationFn: () => triggerScan(repoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repository", repoId] });
      queryClient.invalidateQueries({ queryKey: ["latest_scan", repoId] });
    },
  });

  // Auto-trigger scan on arrival if repository was just registered
  useEffect(() => {
    if (
      repository &&
      repository.status === "registered" &&
      latestScan === null &&
      !scanMutation.isPending &&
      !scanMutation.isSuccess
    ) {
      scanMutation.mutate();
    }
  }, [repository?.status, latestScan, scanMutation.isPending, scanMutation.isSuccess]);

  // Keyboard shortcut: Close modal on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selectedFile) {
        setSelectedFile(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedFile]);

  if (isRepoLoading) {
    return (
      <div style={{ maxWidth: "1150px", margin: "3rem auto", textAlign: "center", color: "#64748b" }}>
        Loading repository overview...
      </div>
    );
  }

  if (repoError || !repository) {
    return (
      <div style={{ maxWidth: "1150px", margin: "3rem auto", padding: "0 1.5rem" }}>
        <div style={{ padding: "1.5rem", backgroundColor: "#fef2f2", color: "#991b1b", borderRadius: "8px" }}>
          Repository not found or error loading repository.
        </div>
        <div style={{ marginTop: "1rem" }}>
          <Link to="/" style={{ color: "#2563eb", textDecoration: "none" }}>
            ← Back to Repositories
          </Link>
        </div>
      </div>
    );
  }

  const isScanning =
    repository.status === "scanning" ||
    latestScan?.status === "in_progress" ||
    latestScan?.status === "pending";

  const getStageIndex = (stageId: string) => {
    return STAGES.findIndex((s) => s.id === stageId);
  };

  const currentStageIdx = latestScan ? getStageIndex(latestScan.current_stage) : -1;

  const getRankColor = (cc: number) => {
    if (cc <= 5) return { label: "Rank A (Simple)", color: "#059669", bg: "#ecfdf5" };
    if (cc <= 10) return { label: "Rank B (Moderate)", color: "#2563eb", bg: "#eff6ff" };
    if (cc <= 20) return { label: "Rank C (Complex)", color: "#d97706", bg: "#fffbeb" };
    return { label: "Rank D+ (High Risk)", color: "#dc2626", bg: "#fef2f2" };
  };

  const metrics = latestScan?.metrics_summary;

  const filteredModules = metrics?.modules?.filter((m) =>
    m.path.toLowerCase().includes(fileFilterQuery.toLowerCase().trim())
  );

  const handleCopyFix = (code: string, index: number) => {
    navigator.clipboard.writeText(code);
    setCopiedFixIndex(index);
    setTimeout(() => setCopiedFixIndex(null), 2000);
  };

  const handleExportReport = () => {
    if (!repository) return;
    const modRows = (metrics?.modules || [])
      .map(
        (m) =>
          `| \`${m.path}\` | ${m.loc} | ${m.sloc} | ${m.complexity} | ${m.maintainability_index} | ${m.functions_count} |`
      )
      .join("\n");

    const md = [
      `# RepoPilot AI — Codebase Audit Report`,
      ``,
      `- **Repository:** ${repository.full_name}`,
      `- **Branch:** ${repository.default_branch}`,
      `- **Status:** ${repository.status}`,
      `- **Generated:** ${new Date().toISOString()}`,
      ``,
      `## Summary Metrics`,
      `- **Total Files:** ${metrics?.modules_count ?? 0}`,
      `- **Total LOC:** ${metrics?.total_loc ?? 0}`,
      `- **Total SLOC:** ${metrics?.total_sloc ?? 0}`,
      `- **Avg Cyclomatic Complexity:** ${metrics?.avg_complexity ?? 0}`,
      `- **Avg Maintainability Index:** ${metrics?.avg_maintainability_index ?? 0}`,
      ``,
      `## Analyzed Files`,
      `| File | LOC | SLOC | Complexity | MI Score | Functions |`,
      `| :--- | ---: | ---: | ---: | ---: | ---: |`,
      modRows || "| (No files indexed) | 0 | 0 | 0 | 0 | 0 |",
      ``,
    ].join("\n");

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${repository.full_name.replace("/", "-")}-audit-report.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Audit report downloaded (.md)", "success");
  };

  const handleGenerateAndRunTest = async () => {
    if (!selectedFile) return;
    setIsRunningTest(true);
    try {
      const gen = await generateTestsForFile(repoId, selectedFile);
      setGeneratedTestResult(gen);
      try {
        const ran = await runGeneratedTest(repoId, gen.id);
        setGeneratedTestResult(ran);
        showToast(`Sandbox test finished: ${ran.status.toUpperCase()}`, ran.status === "passed" ? "success" : "info");
      } catch {
        showToast("Test generated (Docker sandbox unavailable locally)", "info");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Test generation failed", "error");
    } finally {
      setIsRunningTest(false);
    }
  };

  return (
    <>
      <RepoSubNav repoId={repository.id} repoName={repository.full_name} />
      <div style={{ maxWidth: "1150px", margin: "1.5rem auto 2.5rem", padding: "0 1.5rem" }}>
      {/* Breadcrumb & Navigation */}
      <div style={{ marginBottom: "1rem" }}>
        <Link to="/" style={{ color: "#2563eb", textDecoration: "none", fontSize: "0.9rem", fontWeight: 500 }}>
          ← Back to Repositories
        </Link>
      </div>

      {/* 1. Header Card (Prominent Project Name, Status & Actions) */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "10px",
          padding: "1.75rem",
          boxShadow: "0 2px 4px 0 rgba(0, 0, 0, 0.05)",
          border: "1px solid #e2e8f0",
          marginBottom: "1.5rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.35rem" }}>
            <h1 style={{ fontSize: "1.85rem", fontWeight: 800, margin: 0, color: "#0f172a" }}>
              {repository.full_name}
            </h1>
            <span
              style={{
                display: "inline-block",
                padding: "0.25rem 0.65rem",
                borderRadius: "9999px",
                fontSize: "0.75rem",
                fontWeight: 600,
                textTransform: "uppercase",
                backgroundColor:
                  repository.status === "ready"
                    ? "#ecfdf5"
                    : repository.status === "scanning"
                    ? "#eff6ff"
                    : repository.status === "failed"
                    ? "#fef2f2"
                    : "#f8fafc",
                color:
                  repository.status === "ready"
                    ? "#047857"
                    : repository.status === "scanning"
                    ? "#1d4ed8"
                    : repository.status === "failed"
                    ? "#b91c1c"
                    : "#475569",
                border: `1px solid ${
                  repository.status === "ready"
                    ? "#a7f3d0"
                    : repository.status === "scanning"
                    ? "#bfdbfe"
                    : repository.status === "failed"
                    ? "#fecaca"
                    : "#cbd5e1"
                }`,
              }}
            >
              {repository.status}
            </span>
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: 600,
                color: "#64748b",
                backgroundColor: "#f1f5f9",
                padding: "0.2rem 0.5rem",
                borderRadius: "4px",
              }}
            >
              source: static
            </span>
          </div>

          <p style={{ margin: 0, color: "#64748b", fontSize: "0.92rem" }}>
            Branch:{" "}
            <code style={{ backgroundColor: "#f1f5f9", padding: "0.15rem 0.4rem", borderRadius: "3px" }}>
              {repository.default_branch}
            </code>
            {repository.url && (
              <>
                {" • "}
                <a
                  href={repository.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "#2563eb", textDecoration: "none", fontWeight: 500 }}
                >
                  View on GitHub ↗
                </a>
              </>
            )}
            {" • "}
            Last indexed: {repository.indexed_at ? new Date(repository.indexed_at).toLocaleString() : "Never"}
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
          <Link
            to={`/repositories/${repository.id}/chat`}
            style={{
              backgroundColor: "#2563eb",
              color: "#ffffff",
              padding: "0.65rem 1.25rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.9rem",
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              boxShadow: "0 1px 2px rgba(37, 99, 235, 0.2)",
            }}
          >
            <span>💬 Ask AI Assistant</span>
          </Link>
          <Link
            to={`/repositories/${repository.id}/graph`}
            style={{
              backgroundColor: "#f0fdf4",
              color: "#166534",
              border: "1px solid #22c55e",
              padding: "0.65rem 1.15rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.9rem",
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <span>🕸️ Graph & Findings</span>
          </Link>
          <Link
            to={`/repositories/${repository.id}/defect-risk`}
            style={{
              backgroundColor: "#fef3c7",
              color: "#92400e",
              border: "1px solid #f59e0b",
              padding: "0.65rem 1.15rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.9rem",
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <span>🎯 Defect Risk</span>
          </Link>
          <button
            onClick={handleExportReport}
            style={{
              backgroundColor: "#f8fafc",
              color: "#334155",
              border: "1px solid #cbd5e1",
              padding: "0.65rem 1.1rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.9rem",
              cursor: "pointer",
            }}
          >
            📥 Export Report
          </button>
          <button
            onClick={() => scanMutation.mutate()}
            disabled={isScanning || scanMutation.isPending}
            style={{
              backgroundColor: isScanning ? "#94a3b8" : "#f1f5f9",
              color: isScanning ? "#ffffff" : "#334155",
              border: "1px solid #cbd5e1",
              padding: "0.65rem 1.15rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.9rem",
              cursor: isScanning ? "not-allowed" : "pointer",
            }}
          >
            {isScanning
              ? "Scanning..."
              : repository.status === "ready"
              ? "Re-run Scan"
              : "Trigger Scan"}
          </button>
        </div>
      </div>

      {/* 2. Analyzed Python Files (Prominently Placed Right Below Project Name Header) */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "10px",
          boxShadow: "0 2px 4px 0 rgba(0, 0, 0, 0.05)",
          border: "1px solid #e2e8f0",
          overflow: "hidden",
          marginBottom: "1.75rem",
        }}
      >
        <div
          style={{
            padding: "1.25rem 1.5rem",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "1rem",
            backgroundColor: "#fafafa",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, margin: 0, color: "#0f172a" }}>
                Analyzed Repository Files
              </h2>
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: "#64748b",
                  backgroundColor: "#f1f5f9",
                  padding: "0.15rem 0.45rem",
                  borderRadius: "4px",
                }}
              >
                source: static
              </span>
              <span
                style={{
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: "#2563eb",
                  backgroundColor: "#eff6ff",
                  padding: "0.15rem 0.5rem",
                  borderRadius: "9999px",
                  border: "1px solid #bfdbfe",
                }}
              >
                {metrics?.modules ? `${metrics.modules.length} files` : "0 files"}
              </span>
            </div>
            <p style={{ margin: "0.3rem 0 0", color: "#64748b", fontSize: "0.88rem" }}>
              Click any file to inspect code content, understand purpose and architecture, see bugs, and review actionable fix suggestions.
            </p>
          </div>

          {/* Quick Filter */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <input
              type="text"
              placeholder="Filter files by path..."
              value={fileFilterQuery}
              onChange={(e) => setFileFilterQuery(e.target.value)}
              style={{
                padding: "0.45rem 0.85rem",
                fontSize: "0.88rem",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                outline: "none",
                minWidth: "220px",
              }}
            />
          </div>
        </div>

        {!metrics?.modules || metrics.modules.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "#64748b" }}>
            <p style={{ margin: "0 0 0.5rem", fontWeight: 600 }}>No module analysis data available.</p>
            <p style={{ margin: 0, fontSize: "0.85rem" }}>
              Click "Trigger Scan" above to run the ingestion and analysis pipeline.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr
                  style={{
                    backgroundColor: "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                    fontSize: "0.75rem",
                    textTransform: "uppercase",
                    color: "#64748b",
                    letterSpacing: "0.03em",
                  }}
                >
                  <th style={{ padding: "0.85rem 1.5rem" }}>File Path</th>
                  <th style={{ padding: "0.85rem 1rem" }}>LOC</th>
                  <th style={{ padding: "0.85rem 1rem" }}>SLOC</th>
                  <th style={{ padding: "0.85rem 1rem" }}>Complexity</th>
                  <th style={{ padding: "0.85rem 1rem" }}>MI Score</th>
                  <th style={{ padding: "0.85rem 1rem" }}>Functions</th>
                  <th style={{ padding: "0.85rem 1rem" }}>Coupling</th>
                  <th style={{ padding: "0.85rem 1.5rem", textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredModules && filteredModules.length > 0 ? (
                  filteredModules.map((m) => {
                    const rank = getRankColor(m.complexity);
                    return (
                      <tr
                        key={m.path}
                        onClick={() => {
                          setSelectedFile(m.path);
                          setActiveModalTab("purpose");
                        }}
                        style={{
                          borderBottom: "1px solid #f1f5f9",
                          fontSize: "0.9rem",
                          cursor: "pointer",
                          transition: "background-color 0.15s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = "#f8fafc";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "#ffffff";
                        }}
                      >
                        <td
                          style={{
                            padding: "0.9rem 1.5rem",
                            fontFamily: "ui-monospace, SFMono-Regular, monospace",
                            color: "#1d4ed8",
                            fontWeight: 600,
                            display: "flex",
                            alignItems: "center",
                            gap: "0.5rem",
                          }}
                        >
                          <span style={{ fontSize: "1.1rem" }}>📄</span>
                          <span>{m.path}</span>
                        </td>
                        <td style={{ padding: "0.9rem 1rem", color: "#475569", fontWeight: 500 }}>
                          {m.loc}
                        </td>
                        <td style={{ padding: "0.9rem 1rem", color: "#64748b" }}>{m.sloc}</td>
                        <td style={{ padding: "0.9rem 1rem" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "0.15rem 0.5rem",
                              borderRadius: "4px",
                              fontSize: "0.8rem",
                              fontWeight: 600,
                              backgroundColor: rank.bg,
                              color: rank.color,
                            }}
                          >
                            {m.complexity} ({rank.label.split(" ")[1]})
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "0.9rem 1rem",
                            fontWeight: 600,
                            color: m.maintainability_index > 50 ? "#059669" : "#d97706",
                          }}
                        >
                          {m.maintainability_index}
                        </td>
                        <td style={{ padding: "0.9rem 1rem", color: "#64748b" }}>
                          {m.functions_count}
                        </td>
                        <td style={{ padding: "0.9rem 1rem", color: "#64748b", fontSize: "0.82rem" }}>
                          in: {m.fan_in} • out: {m.fan_out}
                        </td>
                        <td style={{ padding: "0.9rem 1.5rem", textAlign: "right" }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedFile(m.path);
                              setActiveModalTab("purpose");
                            }}
                            style={{
                              backgroundColor: "#eff6ff",
                              color: "#2563eb",
                              border: "1px solid #bfdbfe",
                              padding: "0.35rem 0.75rem",
                              borderRadius: "6px",
                              fontSize: "0.82rem",
                              fontWeight: 600,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.3rem",
                            }}
                          >
                            Inspect & Explain ➔
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} style={{ padding: "2rem", textAlign: "center", color: "#94a3b8" }}>
                      No files matching "{fileFilterQuery}"
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Language & Code Metrics Overview */}
      {metrics && (
        <div style={{ marginBottom: "1.75rem" }}>
          <h2 style={{ fontSize: "1.15rem", fontWeight: 700, margin: "0 0 1rem", color: "#0f172a" }}>
            Codebase Health & Language Metrics
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem" }}>
            {/* Primary Language */}
            <div
              style={{
                backgroundColor: "#ffffff",
                padding: "1.25rem",
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
              }}
            >
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>
                Primary Language
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a", marginTop: "0.25rem" }}>
                Python
              </div>
              <div style={{ fontSize: "0.8rem", color: "#059669", marginTop: "0.25rem", fontWeight: 500 }}>
                100% Python codebase
              </div>
            </div>

            {/* Total Lines of Code */}
            <div
              style={{
                backgroundColor: "#ffffff",
                padding: "1.25rem",
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
              }}
            >
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>
                Lines of Code (LOC)
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a", marginTop: "0.25rem" }}>
                {metrics.total_loc.toLocaleString()}
              </div>
              <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "0.25rem" }}>
                {metrics.total_sloc.toLocaleString()} SLOC • {metrics.total_comments} Comments
              </div>
            </div>

            {/* Extracted Symbols */}
            <div
              style={{
                backgroundColor: "#ffffff",
                padding: "1.25rem",
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
              }}
            >
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>
                Tree-sitter Symbols
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a", marginTop: "0.25rem" }}>
                {(latestScan.total_symbols || 0).toLocaleString()}
              </div>
              <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: "0.25rem" }}>
                Classes, functions, and methods
              </div>
            </div>

            {/* Cyclomatic Complexity */}
            <div
              style={{
                backgroundColor: "#ffffff",
                padding: "1.25rem",
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
              }}
            >
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>
                Avg Cyclomatic Complexity
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a", marginTop: "0.25rem" }}>
                {metrics.avg_complexity}
              </div>
              <div style={{ marginTop: "0.25rem" }}>
                {(() => {
                  const r = getRankColor(metrics.avg_complexity);
                  return (
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        padding: "0.1rem 0.4rem",
                        borderRadius: "4px",
                        backgroundColor: r.bg,
                        color: r.color,
                      }}
                    >
                      {r.label}
                    </span>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Live Scan Progress Stepper */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "8px",
          padding: "1.5rem",
          boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
          border: "1px solid #e2e8f0",
          marginBottom: "1.5rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, margin: 0, color: "#0f172a" }}>
              Scan Pipeline & Indexing Status
            </h2>
            <p style={{ margin: "0.25rem 0 0", color: "#64748b", fontSize: "0.85rem" }}>
              Multi-stage pipeline: Git fetch, secret filtering, AST symbol parsing, static analysis, and vector embeddings.
            </p>
          </div>
          {isScanning && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#2563eb", fontSize: "0.85rem", fontWeight: 600 }}>
              <span style={{ display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#2563eb" }} />
              Live Polling Active (1s)
            </div>
          )}
        </div>

        {/* Stepper items */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "0.5rem" }}>
          {STAGES.map((stg, idx) => {
            const isCompleted =
              latestScan?.status === "completed" ||
              (currentStageIdx > idx && latestScan?.status !== "failed");
            const isCurrent = latestScan?.current_stage === stg.id && isScanning;
            const isFailed =
              latestScan?.status === "failed" &&
              latestScan?.current_stage === "failed" &&
              idx === Math.max(0, currentStageIdx);

            let borderColor = "#e2e8f0";
            let bgColor = "#f8fafc";
            let textColor = "#64748b";

            if (isCompleted) {
              borderColor = "#a7f3d0";
              bgColor = "#ecfdf5";
              textColor = "#047857";
            } else if (isCurrent) {
              borderColor = "#bfdbfe";
              bgColor = "#eff6ff";
              textColor = "#1d4ed8";
            } else if (isFailed) {
              borderColor = "#fecaca";
              bgColor = "#fef2f2";
              textColor = "#b91c1c";
            }

            return (
              <div
                key={stg.id}
                style={{
                  border: `1px solid ${borderColor}`,
                  backgroundColor: bgColor,
                  borderRadius: "6px",
                  padding: "0.75rem",
                  transition: "all 0.2s ease",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: textColor, marginBottom: "0.25rem" }}>
                  {isCompleted ? "✓ " : isCurrent ? "⏳ " : isFailed ? "✕ " : `${idx + 1}. `}
                  {stg.label}
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{stg.desc}</div>
              </div>
            );
          })}
        </div>

        {/* Failure message display if failed */}
        {latestScan?.status === "failed" && (
          <div
            style={{
              marginTop: "1rem",
              padding: "1rem",
              backgroundColor: "#fef2f2",
              color: "#991b1b",
              borderRadius: "6px",
              fontSize: "0.875rem",
              border: "1px solid #fecaca",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "1rem",
            }}
          >
            <div>
              <div style={{ fontWeight: 700, marginBottom: "0.25rem" }}>Scan Failed</div>
              <div>{latestScan.error_message || "Unknown error during execution."}</div>
            </div>
            <button
              onClick={() => scanMutation.mutate()}
              disabled={scanMutation.isPending}
              style={{
                backgroundColor: "#dc2626",
                color: "#ffffff",
                padding: "0.5rem 1rem",
                borderRadius: "6px",
                border: "none",
                fontWeight: 600,
                fontSize: "0.85rem",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Retry Scan
            </button>
          </div>
        )}
      </div>

      {/* 5. Interactive File Inspection & Explanation Modal */}
      {selectedFile && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1.5rem",
            backdropFilter: "blur(2px)",
          }}
          onClick={() => setSelectedFile(null)}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "12px",
              width: "100%",
              maxWidth: "1000px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
              border: "1px solid #cbd5e1",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "1.25rem 1.75rem",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                backgroundColor: "#f8fafc",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                  <span style={{ fontSize: "1.4rem" }}>📄</span>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "1.25rem",
                      fontWeight: 700,
                      color: "#0f172a",
                      fontFamily: "ui-monospace, SFMono-Regular, monospace",
                    }}
                  >
                    {selectedFile}
                  </h3>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "#64748b",
                      backgroundColor: "#f1f5f9",
                      padding: "0.15rem 0.45rem",
                      borderRadius: "4px",
                    }}
                  >
                    source: static
                  </span>
                </div>
                {fileDetail && (
                  <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        padding: "0.15rem 0.5rem",
                        borderRadius: "4px",
                        backgroundColor: "#f1f5f9",
                        color: "#475569",
                        fontWeight: 600,
                      }}
                    >
                      LOC: {fileDetail.loc} ({fileDetail.sloc} SLOC)
                    </span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        padding: "0.15rem 0.5rem",
                        borderRadius: "4px",
                        backgroundColor: "#eff6ff",
                        color: "#2563eb",
                        fontWeight: 600,
                      }}
                    >
                      Complexity: {fileDetail.complexity}
                    </span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        padding: "0.15rem 0.5rem",
                        borderRadius: "4px",
                        backgroundColor:
                          fileDetail.maintainability_index > 50 ? "#ecfdf5" : "#fffbeb",
                        color:
                          fileDetail.maintainability_index > 50 ? "#059669" : "#d97706",
                        fontWeight: 600,
                      }}
                    >
                      MI: {fileDetail.maintainability_index}/100
                    </span>
                    {fileDetail.risk_prediction && (
                      <span
                        style={{
                          fontSize: "0.75rem",
                          padding: "0.15rem 0.5rem",
                          borderRadius: "4px",
                          backgroundColor:
                            fileDetail.risk_prediction.risk_band === "HIGH"
                              ? "#fef2f2"
                              : fileDetail.risk_prediction.risk_band === "MEDIUM"
                              ? "#fffbeb"
                              : "#ecfdf5",
                          color:
                            fileDetail.risk_prediction.risk_band === "HIGH"
                              ? "#dc2626"
                              : fileDetail.risk_prediction.risk_band === "MEDIUM"
                              ? "#d97706"
                              : "#059669",
                          fontWeight: 600,
                        }}
                      >
                        Risk: {fileDetail.risk_prediction.risk_band} ({fileDetail.risk_prediction.risk_probability})
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Close and Action Buttons */}
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <Link
                  to={`/repositories/${repoId}/chat?q=${encodeURIComponent(
                    `Explain the file ${selectedFile} in detail, including its purpose, data logic, and how to fix its issues.`
                  )}`}
                  style={{
                    backgroundColor: "#2563eb",
                    color: "#ffffff",
                    padding: "0.45rem 0.9rem",
                    borderRadius: "6px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                  }}
                >
                  <span>💬 Ask AI about this file</span>
                </Link>
                <button
                  onClick={() => setSelectedFile(null)}
                  style={{
                    background: "none",
                    border: "none",
                    fontSize: "1.5rem",
                    lineHeight: 1,
                    cursor: "pointer",
                    color: "#64748b",
                    padding: "0.25rem 0.5rem",
                    borderRadius: "4px",
                  }}
                  title="Close modal (Esc)"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Tabs Bar */}
            <div
              style={{
                display: "flex",
                borderBottom: "1px solid #e2e8f0",
                backgroundColor: "#ffffff",
                padding: "0 1.5rem",
                overflowX: "auto",
              }}
            >
              {[
                { id: "purpose", label: "🎯 File Purpose & Role" },
                { id: "data", label: "📊 Data & Logic Explanation" },
                {
                  id: "bugs",
                  label: `🐛 Bugs & Issues (${fileDetail?.findings?.length || 0})`,
                },
                {
                  id: "fixes",
                  label: `💡 Fix Suggestions (${fileDetail?.fix_suggestions?.length || 0})`,
                },
                { id: "code", label: "📜 Code Viewer" },
              ].map((tab) => {
                const isActive = activeModalTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveModalTab(tab.id as any)}
                    style={{
                      padding: "0.85rem 1.25rem",
                      fontSize: "0.88rem",
                      fontWeight: isActive ? 700 : 500,
                      color: isActive ? "#2563eb" : "#64748b",
                      border: "none",
                      borderBottom: isActive ? "2px solid #2563eb" : "2px solid transparent",
                      backgroundColor: "transparent",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Modal Body */}
            <div style={{ padding: "1.75rem", overflowY: "auto", flex: 1, backgroundColor: "#fafafa" }}>
              {isFileDetailLoading ? (
                <div style={{ textAlign: "center", padding: "3rem", color: "#64748b" }}>
                  <div style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>⏳</div>
                  <div>Inspecting file code, calculating defect risks, and generating explanations...</div>
                </div>
              ) : fileDetailError || !fileDetail ? (
                <div style={{ padding: "1.5rem", backgroundColor: "#fef2f2", color: "#991b1b", borderRadius: "8px" }}>
                  {fileDetailError instanceof Error
                    ? fileDetailError.message
                    : "Failed to inspect file detail."}
                </div>
              ) : (
                <>
                  {/* TAB 1: File Purpose */}
                  {activeModalTab === "purpose" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                      <div
                        style={{
                          backgroundColor: "#ffffff",
                          padding: "1.5rem",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "1rem",
                          }}
                        >
                          <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
                            What This File Is Made For
                          </h4>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              color: "#2563eb",
                              backgroundColor: "#eff6ff",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "4px",
                            }}
                          >
                            source: llm_generated
                          </span>
                        </div>
                        <MarkdownContent content={fileDetail.purpose_explanation} />
                      </div>

                      {/* Architectural Role Info Card */}
                      <div
                        style={{
                          backgroundColor: "#f0fdf4",
                          padding: "1.25rem",
                          borderRadius: "8px",
                          border: "1px solid #bbf7d0",
                        }}
                      >
                        <div style={{ fontWeight: 600, color: "#166534", marginBottom: "0.35rem" }}>
                          Architecture & Integration
                        </div>
                        <div style={{ fontSize: "0.88rem", color: "#15803d", lineHeight: 1.5 }}>
                          This module defines core components with {fileDetail.functions_count} callable
                          function/method declarations. It integrates with {metrics?.modules?.find(m => m.path === selectedFile)?.fan_in || 0} incoming
                          dependencies and references {metrics?.modules?.find(m => m.path === selectedFile)?.fan_out || 0} outbound modules.
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: Data & Logic Explanation */}
                  {activeModalTab === "data" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                      <div
                        style={{
                          backgroundColor: "#ffffff",
                          padding: "1.5rem",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "1rem",
                          }}
                        >
                          <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
                            Data Structures, Models & Functions
                          </h4>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              color: "#2563eb",
                              backgroundColor: "#eff6ff",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "4px",
                            }}
                          >
                            source: llm_generated
                          </span>
                        </div>
                        <MarkdownContent content={fileDetail.data_explanation} />
                      </div>

                      {/* File Metrics Card */}
                      <div
                        style={{
                          backgroundColor: "#ffffff",
                          padding: "1.25rem",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <div style={{ fontWeight: 600, color: "#0f172a", marginBottom: "0.75rem" }}>
                          Code Metrics Breakdown
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1rem" }}>
                          <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px" }}>
                            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>Lines of Code</div>
                            <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
                              {fileDetail.loc} LOC ({fileDetail.sloc} SLOC)
                            </div>
                          </div>
                          <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px" }}>
                            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>Cyclomatic Complexity</div>
                            <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
                              {fileDetail.complexity}
                            </div>
                          </div>
                          <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px" }}>
                            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>Maintainability Score</div>
                            <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#059669" }}>
                              {fileDetail.maintainability_index} / 100
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: Bugs & Static Findings */}
                  {activeModalTab === "bugs" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                      {/* Defect Risk Card */}
                      {fileDetail.risk_prediction && (
                        <div
                          style={{
                            backgroundColor:
                              fileDetail.risk_prediction.risk_band === "HIGH"
                                ? "#fef2f2"
                                : fileDetail.risk_prediction.risk_band === "MEDIUM"
                                ? "#fffbeb"
                                : "#ecfdf5",
                            padding: "1.25rem",
                            borderRadius: "8px",
                            border: `1px solid ${
                              fileDetail.risk_prediction.risk_band === "HIGH"
                                ? "#fecaca"
                                : fileDetail.risk_prediction.risk_band === "MEDIUM"
                                ? "#fde68a"
                                : "#a7f3d0"
                            }`,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                              <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                                ML Defect Risk Prediction:
                              </span>
                              <span
                                style={{
                                  fontWeight: 700,
                                  fontSize: "0.85rem",
                                  padding: "0.15rem 0.5rem",
                                  borderRadius: "4px",
                                  backgroundColor: "#ffffff",
                                }}
                              >
                                {fileDetail.risk_prediction.risk_band} ({fileDetail.risk_prediction.risk_probability})
                              </span>
                            </div>
                            <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "0.25rem" }}>
                              Model: {fileDetail.risk_prediction.model_version} • ML Risk Estimate
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              color: "#d97706",
                              backgroundColor: "#ffffff",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "4px",
                            }}
                          >
                            source: ml_predicted
                          </span>
                        </div>
                      )}

                      {/* Static Findings List */}
                      <div
                        style={{
                          backgroundColor: "#ffffff",
                          padding: "1.5rem",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "1rem",
                          }}
                        >
                          <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
                            Static Analysis Findings (Ruff)
                          </h4>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              color: "#64748b",
                              backgroundColor: "#f1f5f9",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "4px",
                            }}
                          >
                            source: static
                          </span>
                        </div>

                        {fileDetail.findings.length === 0 ? (
                          <div
                            style={{
                              padding: "2rem",
                              textAlign: "center",
                              backgroundColor: "#f0fdf4",
                              borderRadius: "6px",
                              color: "#166534",
                            }}
                          >
                            <div style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>✓</div>
                            <div style={{ fontWeight: 600 }}>No static issues or lint defects detected!</div>
                            <div style={{ fontSize: "0.85rem", marginTop: "0.25rem" }}>
                              This file follows standard Python styling and passes static security rules.
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                            {fileDetail.findings.map((f, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: "1rem",
                                  borderRadius: "6px",
                                  border: "1px solid #e2e8f0",
                                  backgroundColor: "#f8fafc",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginBottom: "0.35rem",
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                    <span
                                      style={{
                                        fontSize: "0.75rem",
                                        fontWeight: 700,
                                        padding: "0.15rem 0.45rem",
                                        borderRadius: "4px",
                                        backgroundColor:
                                          f.severity === "HIGH"
                                            ? "#fee2e2"
                                            : f.severity === "MEDIUM"
                                            ? "#fef3c7"
                                            : "#eff6ff",
                                        color:
                                          f.severity === "HIGH"
                                            ? "#dc2626"
                                            : f.severity === "MEDIUM"
                                            ? "#d97706"
                                            : "#2563eb",
                                      }}
                                    >
                                      {f.severity}
                                    </span>
                                    <code
                                      style={{
                                        fontSize: "0.85rem",
                                        fontWeight: 700,
                                        backgroundColor: "#f1f5f9",
                                        padding: "0.1rem 0.35rem",
                                        borderRadius: "3px",
                                      }}
                                    >
                                      {f.rule}
                                    </code>
                                    <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                                      Lines {f.line_start}–{f.line_end}
                                    </span>
                                  </div>
                                  <span style={{ fontSize: "0.78rem", color: "#64748b" }}>
                                    Category: {f.category}
                                  </span>
                                </div>
                                <div style={{ fontSize: "0.9rem", color: "#334155", marginTop: "0.25rem" }}>
                                  {f.message}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: Fix Suggestions */}
                  {activeModalTab === "fixes" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                      <div
                        style={{
                          backgroundColor: "#ffffff",
                          padding: "1.5rem",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "1rem",
                          }}
                        >
                          <div>
                            <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#0f172a" }}>
                              Actionable Fix Suggestions
                            </h4>
                            <p style={{ margin: "0.25rem 0 0", color: "#64748b", fontSize: "0.85rem" }}>
                              Step-by-step remediation suggestions and recommended code diffs.
                            </p>
                          </div>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              color: "#2563eb",
                              backgroundColor: "#eff6ff",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "4px",
                            }}
                          >
                            source: llm_generated
                          </span>
                        </div>

                        {fileDetail.fix_suggestions.length === 0 ? (
                          <div
                            style={{
                              padding: "2rem",
                              textAlign: "center",
                              backgroundColor: "#f0fdf4",
                              borderRadius: "6px",
                              color: "#166534",
                            }}
                          >
                            <div style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>✓</div>
                            <div style={{ fontWeight: 600 }}>No fixes required for this file!</div>
                            <div style={{ fontSize: "0.85rem", marginTop: "0.25rem" }}>
                              Everything in this file is well-formed.
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                            {fileDetail.fix_suggestions.map((sug, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: "1.25rem",
                                  borderRadius: "8px",
                                  border: "1px solid #e2e8f0",
                                  backgroundColor: "#f8fafc",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginBottom: "0.5rem",
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                    <span style={{ fontSize: "1.1rem" }}>💡</span>
                                    <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "#0f172a" }}>
                                      {sug.title}
                                    </span>
                                  </div>
                                  <span
                                    style={{
                                      fontSize: "0.75rem",
                                      fontWeight: 600,
                                      padding: "0.15rem 0.45rem",
                                      borderRadius: "4px",
                                      backgroundColor: "#f1f5f9",
                                      color: "#475569",
                                    }}
                                  >
                                    Rule: {sug.rule}
                                  </span>
                                </div>

                                <p style={{ margin: "0.25rem 0 0.75rem", fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                                  {sug.description}
                                </p>

                                {sug.recommended_code && (
                                  <div style={{ marginTop: "0.75rem" }}>
                                    <div
                                      style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                        backgroundColor: "#1e293b",
                                        color: "#cbd5e1",
                                        padding: "0.4rem 0.75rem",
                                        borderTopLeftRadius: "6px",
                                        borderTopRightRadius: "6px",
                                        fontSize: "0.75rem",
                                        fontWeight: 600,
                                      }}
                                    >
                                      <span>Recommended Code Fix</span>
                                      <button
                                        onClick={() => handleCopyFix(sug.recommended_code!, idx)}
                                        style={{
                                          background: "none",
                                          border: "1px solid #475569",
                                          color: "#f8fafc",
                                          padding: "0.2rem 0.5rem",
                                          borderRadius: "4px",
                                          fontSize: "0.72rem",
                                          cursor: "pointer",
                                        }}
                                      >
                                        {copiedFixIndex === idx ? "✓ Copied!" : "Copy Fix"}
                                      </button>
                                    </div>
                                    <pre
                                      style={{
                                        margin: 0,
                                        padding: "0.85rem 1rem",
                                        backgroundColor: "#0f172a",
                                        color: "#38bdf8",
                                        borderBottomLeftRadius: "6px",
                                        borderBottomRightRadius: "6px",
                                        fontFamily: "ui-monospace, monospace",
                                        fontSize: "0.85rem",
                                        overflowX: "auto",
                                        lineHeight: 1.5,
                                      }}
                                    >
                                      {sug.recommended_code}
                                    </pre>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: Syntax-Highlighted Code Viewer with Line Numbers & Copy */}
                  {activeModalTab === "code" && (
                    <CodeBlock
                      code={fileDetail.content}
                      language={selectedFile?.split(".").pop() || "code"}
                      showLineNumbers
                      maxHeight="500px"
                    />
                  )}

                  {generatedTestResult && (
                    <div
                      style={{
                        marginTop: "1rem",
                        padding: "1rem",
                        borderRadius: "8px",
                        border: "1px solid var(--border-strong)",
                        backgroundColor: "var(--surface-muted)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                        <strong style={{ fontSize: "0.9rem", color: "var(--text-primary)" }}>
                          🧪 Generated Pytest: {generatedTestResult.test_name}
                        </strong>
                        <span
                          style={{
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            textTransform: "uppercase",
                            padding: "0.2rem 0.55rem",
                            borderRadius: "9999px",
                            backgroundColor:
                              generatedTestResult.status === "passed"
                                ? "#dcfce7"
                                : generatedTestResult.status === "failed"
                                ? "#fee2e2"
                                : "#fef3c7",
                            color:
                              generatedTestResult.status === "passed"
                                ? "#166534"
                                : generatedTestResult.status === "failed"
                                ? "#991b1b"
                                : "#92400e",
                          }}
                        >
                          {generatedTestResult.status}
                        </span>
                      </div>
                      <CodeBlock code={generatedTestResult.test_code} language="python" maxHeight="240px" />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: "0.9rem 1.75rem",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                backgroundColor: "#ffffff",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                  Press <code style={{ backgroundColor: "#f1f5f9", padding: "0.1rem 0.3rem", borderRadius: "3px" }}>Esc</code> to close
                </span>
                {selectedFile?.toLowerCase().endsWith(".py") && (
                  <button
                    type="button"
                    onClick={handleGenerateAndRunTest}
                    disabled={isRunningTest}
                    style={{
                      backgroundColor: "#eff6ff",
                      color: "#1d4ed8",
                      border: "1px solid #bfdbfe",
                      padding: "0.4rem 0.85rem",
                      borderRadius: "6px",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      cursor: isRunningTest ? "not-allowed" : "pointer",
                    }}
                  >
                    {isRunningTest ? "Generating & Running..." : "🧪 Generate & Run Pytest"}
                  </button>
                )}
              </div>
              <button
                onClick={() => setSelectedFile(null)}
                style={{
                  backgroundColor: "#f1f5f9",
                  color: "#334155",
                  border: "1px solid #cbd5e1",
                  padding: "0.45rem 1rem",
                  borderRadius: "6px",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </>
  );
};
