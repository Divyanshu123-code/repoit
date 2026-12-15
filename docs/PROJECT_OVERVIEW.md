# RepoPilot AI — Project Overview, Problem Statement & Technology Stack

> **Project Name:** RepoPilot AI (`repoit`)  
> **Domain:** Autonomous Codebase Intelligence, Predictive Software Defect Risk & Grounded AI Debugging  
> **Primary Language Target:** Python Repositories

---

## 1. What Is This Project?

**RepoPilot AI** is an end-to-end, full-stack developer intelligence platform that ingests Python repositories (via Git URL or ZIP upload) and transforms them into an interactive, searchable, and risk-aware engineering workspace.

Instead of treating a repository as plain text, RepoPilot AI combines **static AST parsing**, **machine learning defect prediction**, **dependency graph analysis**, **retrieval-augmented generation (RAG)**, and **sandboxed test execution** into a single cohesive system:

1. **Interactive Repository & File Inspector:** Displays connected projects (with Git URL/ZIP ingestion and repository deletion), summary metrics, quick file-jump modal (`QuickFileJumpModal`), and a complete table of analyzed Python files. Clicking any file opens a multi-tab inspector showing **what the file is made for**, **how its data and logic work**, **static bugs & issues**, **fix suggestions**, and **syntax-highlighted source code** (`CodeBlock`).
2. **Conversational AI Assistant:** A multi-turn chat interface backed by **Google Gemini** (`GeminiLLMProvider` & `GeminiEmbeddingProvider`) / **OpenAI** (`gpt-4o-mini` & `text-embedding-3-small`) and **ML-reranked RAG**. Every response cites exact file paths and line ranges (`[file_path:start-end]`) and automatically abstains when codebase evidence is insufficient.
3. **ML Defect Risk Prediction:** Estimates the probability of latent defects in every Python module using trained **scikit-learn / XGBoost** models (`champion_model.joblib` v2.0.0), complete with **SHAP** feature attributions explaining *why* a file is flagged as high risk.
4. **Dependency Graph & Change Impact Analysis:** Builds a directed import graph (`NetworkX`) rendered interactively via `DependencyGraphSvg` to calculate reverse-reachability "blast radius" (direct and transitive callers affected if a file changes).
5. **AI Debug Assistant & Sandboxed Test Runner:** Pairs static lint findings (`Ruff`) with graph callers to separate verified **Evidence** from AI **Hypotheses**, generates `pytest` regression tests, and runs them inside an isolated **Docker sandbox** (`--network none`, 512MB RAM, 1 CPU, 20s timeout).

---

## 2. What Problem Is It Solving?

Modern software teams—and students or engineers onboarding onto unfamiliar repositories—face four major bottlenecks:

| Problem | Why Traditional Tools Fall Short | How RepoPilot AI Solves It |
| :--- | :--- | :--- |
| **1. Opaque Codebases & Slow Onboarding** | Reading dozens of files manually is slow; generic LLMs often hallucinate or only summarize the `README.md` without understanding individual files. | Parses every file via **Tree-sitter AST**, builds symbol-aware vector chunks, and provides file-by-file explanations, architecture breakdowns, and line-level citations. |
| **2. Blind Code Reviews & Latent Defects** | Static linters (`Ruff`, `flake8`) catch syntax/style issues but cannot predict which complex modules are statistically likely to harbor bugs. | Extracts AST, McCabe complexity, Halstead & churn features and runs a trained **XGBoost / Random Forest** model (`0.908` LOPO ROC-AUC, `0.835` PR-AUC) to rank defect risk before deployment. |
| **3. Hidden Change Blast Radius** | Modifying a core utility file can silently break downstream routers or services that import it indirectly. | Constructs a **NetworkX** directed dependency graph and computes exact depth-1 (direct) and depth $\ge 2$ (transitive) impact paths in `< 20 ms`. |
| **4. Unsafe AI Code & Secret Leakage** | Sending raw repository code to external LLMs risks leaking API keys/tokens; running AI-generated tests directly on a host machine risks executing untrusted repo code. | Scrubs 12+ secret patterns (`redact_secrets`) before any LLM call, never executes ingested repo code on the host, and isolates test runs in a locked-down **Docker container**. |

### Provenance & Trust Design Principles
* **Source Labeling:** Every API and UI output is explicitly tagged by origin: `static`, `ml_predicted`, `graph_derived`, or `llm_generated`.
* **Risk vs. Fact Separation:** ML outputs are strictly presented as statistical **risk estimates** with model versions (never as "confirmed bugs").
* **Hallucination Guardrail:** RAG enforces a cosine similarity abstention threshold (`0.35`) so the AI refuses to guess when evidence is missing.

---

## 3. Everything Used in This Project (Complete Tech Stack)

### A. Backend & API (`apps/api`)
* **Language & Runtime:** Python 3.12 (`>=3.12,<3.14`)
* **Web Framework:** **FastAPI** (`0.162.0`) + **Starlette** + **Uvicorn** (`uvloop`, `httptools`, `websockets`)
* **Validation & Config:** **Pydantic v2** (`2.14.2`) & **pydantic-settings** (`2.16.2`), `python-dotenv`
* **Database & ORM:** **SQLAlchemy 2.x** (async via `asyncpg`), **Alembic** (`1.20.1`) for schema migrations
* **Vector & Relational Storage:** **PostgreSQL 16** with **pgvector** (`pgvector/pgvector:pg16`) for storing code embeddings and cosine similarity search
* **Async Queue / Cache:** **Redis 7** (`redis:7-alpine`) + background scan worker (`apps/worker`)
* **HTTP Client:** **httpx** (async REST calls to LLM APIs)
* **Strict Quality Tooling:** **mypy** (`--strict` type checking), **Ruff** (formatting & linting), **pytest** & **pytest-asyncio** (300+ automated tests across `apps/api/tests/` and `tests/`)

### B. Code Parsing, Static Analysis & Graph Engine
* **AST Parsing:** **Tree-sitter** (`0.26.1`) + **tree-sitter-python** (`0.25.0`) — extracts functions, classes, signatures, and imports safely without executing untrusted code
* **Complexity & Software Metrics:** **Radon** (`6.0.1`) — computes Lines of Code (LOC/SLOC), McCabe Cyclomatic Complexity, Maintainability Index (MI), and Halstead metrics (volume, difficulty, effort)
* **Static Linting:** **Ruff** (`0.17.3`) — runs isolated static diagnostics normalized into structured findings
* **Dependency & Impact Graph:** **NetworkX** (`>=3.2.1`) — directed graph (`DiGraph`) and BFS reverse-reachability traversal for blast-radius analysis

### C. Artificial Intelligence & RAG Layer (`apps/api/app/ai/`)
* **LLM & Embedding Providers (via `LLMProvider` & `EmbeddingProvider` abstractions in `apps/api/app/ai/providers/factory.py`):**
  * **Google Gemini API:** `GeminiLLMProvider` (`gemini-3.1-flash-lite`) & `GeminiEmbeddingProvider` (`generativelanguage.googleapis.com`)
  * **OpenAI API:** `OpenAILLMProvider` (`gpt-4o-mini`) & `OpenAIEmbeddingProvider` (`text-embedding-3-small`)
  * **Deterministic Fake Providers:** `FakeLLMProvider` & `FakeEmbeddingProvider` for offline/CI testing without external API calls
* **RAG & ML Reranking:**
  * Symbol-aware AST chunking (1,500-char chunks — `0.864` MRR, `97.1%` Recall@10)
  * `ml_intelligence.py` — reranks retrieved code chunks using ML defect risk probabilities, static rule violations, and dependency blast radius
* **Security / Secret Redaction:** Custom `redact_secrets()` engine scrubbing AWS keys, GitHub tokens, OpenAI/Gemini keys, JWTs, private keys, and `.env` secrets before any LLM request

### D. Machine Learning Pipeline (`packages/ml`)
* **ML Libraries:** **scikit-learn** (`>=1.4.0`), **XGBoost** (`>=2.0.0`), **pandas**, **numpy**, **joblib**
* **Explainability:** **SHAP** (`>=0.45.0`) — TreeExplainer/LinearExplainer feature attributions per module
* **Git Mining & Labeling:** **PyDriller** (`>=2.6.0`) + **SZZ Algorithm** (`szz.py`) — traces bug-fix commits back to defect-inducing changes
* **Datasets:**
  * **Track A (Academic Benchmark):** NASA PROMISE `CM1` (498 modules) & `KC1` (2,109 modules)
  * **Track B (Modern Python Dataset v1):** 978 Python modules mined from `flask`, `requests`, `urllib3`, `fastapi`, and `repoit`
* **Models Trained & Evaluated (Leave-One-Project-Out CV on Track B `python_defects_v1.csv`):**
  * `DummyClassifier` (Baseline — `0.473` ROC-AUC, `0.124` PR-AUC)
  * `LogisticRegression` with `RobustScaler` & balanced class weights (`0.886` ROC-AUC, `0.838` PR-AUC)
  * `DecisionTreeClassifier` (`0.889` ROC-AUC, `0.780` PR-AUC)
  * `RandomForestClassifier` (`0.907` LOPO ROC-AUC, `0.833` PR-AUC, `82.6%` Recall; `0.9860` ROC-AUC on 5-Fold Stratified CV)
  * `XGBoost / GradientBoosting` (`0.908` LOPO ROC-AUC, `0.835` PR-AUC; `0.915` ROC-AUC on held-out `fastapi` + `repoit` — exported as `champion_model.joblib` v2.0.0)

### E. Frontend Dashboard (`apps/web`)
* **Framework & Language:** **React 18** + **TypeScript** (`5.4.2`, strict mode)
* **Build Tool:** **Vite** (`5.1.6`)
* **Data Fetching & State:** **TanStack React Query** (`@tanstack/react-query` `^5.28.0`)
* **Routing:** **React Router DOM** (`^6.22.0`)
* **Key UI Pages & Components:** Repositories Ingestion & Deletion, Repository Overview & Interactive File Inspector Modal, Conversational AI Chat, Defect Risk & SHAP Dashboard, Interactive Dependency Graph (`DependencyGraphSvg`) & Impact Simulator, `QuickFileJumpModal`, `RepoSubNav`, and `ToastProvider`

### F. Infrastructure, Containers & Demo (`infra/`, `docker-compose.yml`, `demo/`)
* **Containerization:** **Docker** & **Docker Compose** orchestrating 5 services: `postgres` (`pgvector/pgvector:pg16`), `redis` (`redis:7-alpine`), `api`, `worker`, and `web`
* **Sandboxed Test Execution:** Isolated ephemeral Docker containers (`--network none`, `--memory 512m`, `--cpus 1.0`, `--security-opt no-new-privileges:true`, read-only mount `:ro`, 20s timeout)
* **Demo Tooling:** `demo/sample_repo/` & `demo/package_demo.py` for instant ZIP-based repository testing

---

## 4. High-Level Architecture Flow

```text
User (React + Vite :5173)
   │
   ▼
FastAPI Backend (:8000) ──► Redis Queue ──► Background Worker
   │                                              │
   ├─► Safe Clone / ZIP Unpack & File Filter      │
   ├─► Tree-sitter AST + Radon Complexity ────────┼──► PostgreSQL + pgvector
   ├─► Ruff Static Linter (source: static)        │
   ├─► XGBoost / RF Defect Model (ml_predicted)   │
   └─► NetworkX Import Graph (graph_derived) ─────┘
   │
   ▼
AI Layer (Secret Redaction ─► ML-Reranked pgvector RAG ─► Gemini / OpenAI ─► Cited Response)
   │
   ▼
Docker Sandbox Runner (Runs AI-generated pytest suites with --network none & RO mount)
```

---

## 5. ML Bake-Off Competition Deliverables (`deliverables/`)

Prepared for **Course CSH217C — Machine Learning Bake-Off Competition (16 December 2026)** by **Divyanshu Sharma** (`2K25CSUNO1269`), **Harsh Kumar** (`2K25CSUN01517`), and **Akshat Singh** (`2K25CSUNO1534`):

* `deliverables/RepoPilot_AI_ML_BakeOff.ipynb` — Executable end-to-end Jupyter Notebook (EDA, preprocessing, 9 grid-search trials, OOF confusion matrices, LOPO CV, feature importance & live risk demo)
* `deliverables/Model_Performance_Log_RepoPilot_AI.xlsx` — Hyperparameter tuning log & Track A/B benchmark leaderboard
* `deliverables/Project_Report_RepoPilot_AI.docx` — Complete formatted project report
* `deliverables/RepoPilot_AI_Presentation.pptx` — 10-slide 16:9 presentation deck
* `deliverables/RepoPilot_AI_Research_Poster.pptx` — Print-ready A1 landscape research poster
* `deliverables/E_Portfolio_RepoPilot_AI.md` — Structured E-Portfolio summary and reflection
