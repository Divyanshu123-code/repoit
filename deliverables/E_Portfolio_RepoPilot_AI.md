# E-Portfolio: Machine Learning Bake-Off Competition

**Student:** Divyanshu Sharma (`2K25CSUNO1269`) — Team Leader  
**Team Members:** Harsh Kumar (`2K25CSUN01517`), Akshat Singh (`2K25CSUNO1534`)  
**Course:** Machine Learning (`CSH217C`) | **Semester:** B.Tech 3rd Semester  
**Competition Date:** 16 December 2026  
**Project Title:** RepoPilot AI — Automated Codebase Intelligence & ML Defect Risk Prediction

---

## 1. Project Overview & Problem Statement
Software repositories evolve rapidly, making manual code review and static lint checks insufficient for estimating which modules are most likely to fail in production. **RepoPilot AI** solves this by predicting calibrated **defect risk probabilities** for Python modules using static Abstract Syntax Tree (AST) metrics, McCabe cyclomatic complexity, Halstead software science metrics, and git code churn—without ever executing untrusted repository code.

---

## 2. My Role & Individual Contribution
As **Team Leader**, I was responsible for:
1. **Random Forest Classifier (Bagging Ensemble):** Designed, tuned, and benchmarked an ensemble of `100` de-correlated decision trees (`max_depth=8`, `min_samples_split=6`, `class_weight='balanced'`) to capture non-linear interactions between cyclomatic complexity and Halstead volume.
2. **Leakage-Free Pipeline & Evaluation:** Built the `sklearn.pipeline.Pipeline` workflow (`SimpleImputer(median)` + `StratifiedKFold(n_splits=5)` + Leave-One-Project-Out CV) and coordinated Track A (`CM1`, `KC1`) & Track B (`python_defects_v1.csv`) benchmarking.
3. **Explainability & Deliverables:** Synthesized SHAP feature attribution insights, error analysis cohorts, and final documentation.

*(Co-contributors: **Harsh Kumar** led XGBoost / Gradient Boosting; **Akshat Singh** led Logistic Regression with `RobustScaler`.)*

---

## 3. Methodology, Preprocessing & Algorithms
- **Datasets:**
  - **Track A (NASA MDP):** `CM1` (`498` samples, `9.16:1` imbalance) and `KC1` (`2,109` samples, `5.47:1` imbalance).
  - **Track B (`python_defects_v1.csv`):** `978` Python snapshots mined via PyDriller across `fastapi`, `flask`, `repoit`, `requests`, and `urllib3` (`7.58:1` imbalance), filtered with SZZ cosmetic-diff heuristics.
- **Preprocessing:** `SimpleImputer(strategy='median')` and `RobustScaler` encapsulated strictly inside `Pipeline` to prevent data leakage across CV folds.
- **Imbalance-Aware Metrics:** Evaluated primarily with **PR-AUC**, **ROC-AUC**, **F1-Score**, **Recall**, **Precision**, **Brier Score**, and **Inference Latency (ms)**.

---

## 4. Key Results & Champion Selection

| Benchmark | Champion Model | ROC-AUC | PR-AUC | Recall | Latency |
|---|---|---|---|---|---|
| **Python 5-Fold CV** (`python_defects_v1.csv`) | **Random Forest** (`n=100, d=8`) | **0.9860** | **0.9214** | 0.9035 (OOF) | 0.02 ms |
| **Track B LOPO CV** (Cross-Project) | **XGBoost** (`n=100, d=4, lr=0.05`) | **0.908** | **0.835** | 0.783 | 0.20 ms |
| **NASA KC1** (5-Fold CV / Held-Out) | **Random Forest** | **0.811 / 0.820** | **0.469 / 0.486** | 0.708 / 0.769 | 0.01 ms |
| **NASA CM1** (5-Fold CV) | **Logistic Regression** (`C=1.0`) | **0.802** | **0.359** | 0.687 | 0.00 ms |

- **Production Selection:** Track B `XGBoost` (`champion_model.joblib` v2.0.0) achieved `0.915` ROC-AUC on unseen held-out Python repositories (`fastapi` + `repoit`), while `Random Forest` achieved the highest 5-Fold Python CV (`0.9860` ROC-AUC) and `KC1` benchmark (`0.811` ROC-AUC).

---

## 5. Reflection & Key Learnings
1. **Accuracy is misleading under class imbalance:** On `CM1` (`9.84%` defects), a dummy classifier achieves ~90% accuracy. Switching to **PR-AUC** and **ROC-AUC** gave an honest measure of defect-ranking quality.
2. **Data leakage prevention matters:** Wrapping `RobustScaler` inside `Pipeline` and enforcing **Leave-One-Project-Out** splitting prevented inflated intra-repository scores.
3. **Model diversity pays off:** Linear models (`Logistic Regression`) excelled on small, high-imbalance `CM1`, whereas tree ensembles (`Random Forest`, `XGBoost`) dominated non-linear interactions on `KC1` and multi-repo Python code.
4. **Limits of static metrics:** Error analysis showed missed defects (False Negatives) had median `LOC = 8.0` and `CC = 1.0`, proving that subtle logic bugs require combining static complexity with semantic code features.

---

## 6. Attached Project Artifacts
- **Working Jupyter Notebook:** `deliverables/RepoPilot_AI_ML_BakeOff.ipynb`
- **Model Performance Excel Log:** `deliverables/Model_Performance_Log_RepoPilot_AI.xlsx`
- **Complete Project Report:** `deliverables/Project_Report_RepoPilot_AI.docx`
- **Presentation Slides:** `deliverables/RepoPilot_AI_Presentation.pptx`
- **Research Poster (A1):** `deliverables/RepoPilot_AI_Research_Poster.pptx`
- **Dataset:** `packages/ml/data/python_defects_v1.csv`, `cm1.csv`, `kc1.csv`
