import React, { useMemo } from "react";

interface GraphNodeItem {
  id: string;
  file_path: string;
  in_degree: number;
  out_degree: number;
}

interface GraphEdgeItem {
  source_file: string;
  target_file: string | null;
}

export const DependencyGraphSvg: React.FC<{
  nodes: GraphNodeItem[];
  edges: GraphEdgeItem[];
  selectedNode: string | null;
  directImpacted: Set<string>;
  transitiveImpacted: Set<string>;
  onSelectNode: (filePath: string) => void;
}> = ({ nodes, edges, selectedNode, directImpacted, transitiveImpacted, onSelectNode }) => {
  const visibleNodes = useMemo(() => nodes.slice(0, 28), [nodes]);
  const visibleNodeSet = useMemo(() => new Set(visibleNodes.map((n) => n.file_path)), [visibleNodes]);

  const width = 760;
  const height = 420;
  const cx = width / 2;
  const cy = height / 2;
  const rx = 285;
  const ry = 155;

  const positions = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    const count = Math.max(1, visibleNodes.length);
    visibleNodes.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / count - Math.PI / 2;
      map[n.file_path] = {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      };
    });
    return map;
  }, [visibleNodes, cx, cy]);

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (e): e is { source_file: string; target_file: string } =>
          Boolean(e.target_file) &&
          visibleNodeSet.has(e.source_file) &&
          visibleNodeSet.has(e.target_file!)
      ),
    [edges, visibleNodeSet]
  );

  if (visibleNodes.length === 0) {
    return null;
  }

  return (
    <div
      className="rp-card"
      style={{
        padding: "1rem",
        marginBottom: "1.25rem",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--text-primary)" }}>
            Interactive Dependency Topology
          </h3>
          <p style={{ margin: "0.15rem 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
            Click any module node to simulate its reverse-reachability blast radius ({nodes.length > 28 ? `showing top 28 of ${nodes.length} nodes` : `${nodes.length} nodes`})
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem", fontSize: "0.75rem", fontWeight: 600 }}>
          <span style={{ color: "#2563eb" }}>● Selected</span>
          <span style={{ color: "#d97706" }}>● Direct Impact</span>
          <span style={{ color: "#dc2626" }}>● Transitive</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: "100%",
          height: "auto",
          maxHeight: "420px",
          backgroundColor: "var(--surface-muted)",
          borderRadius: "8px",
          border: "1px solid var(--border)",
        }}
      >
        <defs>
          <marker id="arrow-muted" markerWidth="8" markerHeight="8" refX="16" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="#94a3b8" />
          </marker>
          <marker id="arrow-active" markerWidth="8" markerHeight="8" refX="16" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="#2563eb" />
          </marker>
        </defs>

        {visibleEdges.map((edge, idx) => {
          const p1 = positions[edge.source_file];
          const p2 = positions[edge.target_file];
          if (!p1 || !p2) return null;
          const isHighlighted =
            selectedNode && (edge.source_file === selectedNode || edge.target_file === selectedNode);
          return (
            <line
              key={`${edge.source_file}-${edge.target_file}-${idx}`}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isHighlighted ? "#2563eb" : "#cbd5e1"}
              strokeWidth={isHighlighted ? 2 : 1.1}
              strokeOpacity={selectedNode ? (isHighlighted ? 0.95 : 0.3) : 0.65}
              markerEnd={isHighlighted ? "url(#arrow-active)" : "url(#arrow-muted)"}
            />
          );
        })}

        {visibleNodes.map((node) => {
          const pos = positions[node.file_path];
          if (!pos) return null;
          const isSelected = selectedNode === node.file_path;
          const isDirect = directImpacted.has(node.file_path);
          const isTransitive = transitiveImpacted.has(node.file_path);

          let fill = "#ffffff";
          let stroke = "#64748b";
          let textColor = "#0f172a";
          if (isSelected) {
            fill = "#2563eb";
            stroke = "#1d4ed8";
            textColor = "#1d4ed8";
          } else if (isDirect) {
            fill = "#f59e0b";
            stroke = "#b45309";
            textColor = "#b45309";
          } else if (isTransitive) {
            fill = "#ef4444";
            stroke = "#b91c1c";
            textColor = "#b91c1c";
          }

          const shortName = node.file_path.split("/").pop() || node.file_path;
          const radius = isSelected ? 12 : Math.min(11, 6 + Math.floor((node.in_degree + node.out_degree) / 2));

          return (
            <g
              key={node.file_path}
              onClick={() => onSelectNode(node.file_path)}
              style={{ cursor: "pointer" }}
            >
              <title>{`${node.file_path} (in: ${node.in_degree}, out: ${node.out_degree})`}</title>
              <circle cx={pos.x} cy={pos.y} r={radius} fill={fill} stroke={stroke} strokeWidth={2} />
              <text
                x={pos.x}
                y={pos.y + radius + 12}
                textAnchor="middle"
                fontSize="10"
                fontWeight={isSelected || isDirect ? "700" : "500"}
                fill={textColor}
                style={{ fontFamily: "JetBrains Mono, monospace", pointerEvents: "none" }}
              >
                {shortName.length > 18 ? `${shortName.slice(0, 16)}..` : shortName}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
