import React, { useState } from "react";
import { useToast } from "./ToastProvider";

const TOKEN_REGEX =
  /(#.*$|\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:def|class|async|await|return|import|from|as|if|elif|else|for|while|try|except|finally|with|raise|yield|pass|break|continue|lambda|const|let|var|function|export|interface|type|extends|implements|new|true|false|null|undefined|None|True|False)\b|\b\d+(?:\.\d+)?\b|@[A-Za-z_][A-Za-z0-9_]*)/gm;

const KEYWORDS = new Set([
  "def", "class", "async", "await", "return", "import", "from", "as", "if",
  "elif", "else", "for", "while", "try", "except", "finally", "with", "raise",
  "yield", "pass", "break", "continue", "lambda", "const", "let", "var",
  "function", "export", "interface", "type", "extends", "implements", "new",
]);

const LITERALS = new Set(["true", "false", "null", "undefined", "None", "True", "False"]);

export function highlightCodeLine(line: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  let keyIdx = 0;
  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let color = "#e2e8f0";
    if (token.startsWith("#") || token.startsWith("//")) {
      color = "#64748b";
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) {
      color = "#86efac";
    } else if (token.startsWith("@")) {
      color = "#f9a8d4";
    } else if (KEYWORDS.has(token)) {
      color = "#93c5fd";
    } else if (LITERALS.has(token)) {
      color = "#fca5a5";
    } else if (/^\d/.test(token)) {
      color = "#fcd34d";
    }
    nodes.push(
      <span key={`tok-${keyIdx++}`} style={{ color }}>
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }
  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes.length > 0 ? nodes : [line];
}

export const CodeBlock: React.FC<{
  code: string;
  language?: string;
  showLineNumbers?: boolean;
  maxHeight?: string;
}> = ({ code, language, showLineNumbers = false, maxHeight }) => {
  const [copied, setCopied] = useState(false);
  const { showToast } = useToast();

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    showToast("Code copied to clipboard", "success");
    window.setTimeout(() => setCopied(false), 1800);
  };

  const lines = code.split("\n");

  return (
    <div
      style={{
        backgroundColor: "#0f172a",
        borderRadius: "8px",
        overflow: "hidden",
        border: "1px solid #1e293b",
        margin: "0.5rem 0",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "0.45rem 0.85rem",
          backgroundColor: "#1e293b",
          borderBottom: "1px solid #334155",
        }}
      >
        <span
          className="font-mono"
          style={{ fontSize: "0.72rem", color: "#94a3b8", textTransform: "uppercase", fontWeight: 600 }}
        >
          {language || "code"} {showLineNumbers ? `• ${lines.length} lines` : ""}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          style={{
            backgroundColor: copied ? "#059669" : "#334155",
            color: "#ffffff",
            border: "none",
            padding: "0.22rem 0.6rem",
            borderRadius: "4px",
            fontSize: "0.72rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
      <div
        className="font-mono"
        style={{
          padding: "0.85rem 1rem",
          maxHeight: maxHeight || "none",
          overflowY: maxHeight ? "auto" : "visible",
          overflowX: "auto",
          fontSize: "0.83rem",
          lineHeight: 1.6,
          color: "#e2e8f0",
          display: "flex",
        }}
      >
        {showLineNumbers && (
          <div
            style={{
              paddingRight: "0.9rem",
              marginRight: "0.9rem",
              borderRight: "1px solid #334155",
              color: "#64748b",
              textAlign: "right",
              userSelect: "none",
              minWidth: "2.4rem",
            }}
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
        )}
        <pre style={{ margin: 0, flex: 1 }}>
          {lines.map((ln, idx) => (
            <div key={idx}>{highlightCodeLine(ln) || " "}</div>
          ))}
        </pre>
      </div>
    </div>
  );
};
