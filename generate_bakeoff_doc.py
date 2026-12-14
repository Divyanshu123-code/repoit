import zipfile
import shutil
import os
import xml.sax.saxutils as saxutils
import xml.etree.ElementTree as ET

src_docx = '/Users/divanshu/Library/Containers/net.whatsapp.WhatsApp/Data/tmp/documents/4F4CAD55-1532-43D7-B7FC-40D02E15C504/Problem Description .docx'
out_docx_1 = '/Users/divanshu/Downloads/repoit/Problem_Description_BakeOff.docx'
out_docx_2 = '/Users/divanshu/Downloads/Problem_Description_BakeOff.docx'

extract_dir = '/tmp/docx_bakeoff'
if os.path.exists(extract_dir):
    shutil.rmtree(extract_dir)

with zipfile.ZipFile(src_docx, 'r') as z:
    z.extractall(extract_dir)

doc_xml_path = os.path.join(extract_dir, 'word', 'document.xml')

def esc(text):
    return saxutils.escape(text)

def make_p(text, bold=False, italic=False, align='left', space_after=120, space_before=60, font_size=22, bullet=False):
    jc_val = {'left': 'left', 'center': 'center', 'right': 'right', 'both': 'both'}.get(align, 'left')
    b_tag = '<w:b/><w:bCs/>' if bold else ''
    i_tag = '<w:i/><w:iCs/>' if italic else ''
    bullet_pr = '<w:ind w:left="360" w:hanging="240"/>' if bullet else ''
    
    return f"""<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:pPr>
            <w:jc w:val="{jc_val}"/>
            <w:spacing w:before="{space_before}" w:after="{space_after}" w:line="240" w:lineRule="auto"/>
            {bullet_pr}
            <w:rPr>
                {b_tag}
                {i_tag}
                <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
                <w:sz w:val="{font_size}"/>
                <w:szCs w:val="{font_size}"/>
            </w:rPr>
        </w:pPr>
        <w:r>
            <w:rPr>
                {b_tag}
                {i_tag}
                <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
                <w:sz w:val="{font_size}"/>
                <w:szCs w:val="{font_size}"/>
            </w:rPr>
            <w:t xml:space="preserve">{esc(text)}</w:t>
        </w:r>
    </w:p>"""

def make_styled_p(runs, align='left', space_after=120, space_before=60, bullet=False):
    jc_val = {'left': 'left', 'center': 'center', 'right': 'right', 'both': 'both'}.get(align, 'left')
    bullet_pr = '<w:ind w:left="360" w:hanging="240"/>' if bullet else ''
    runs_xml = ""
    for text, bold, italic, font_size in runs:
        b_tag = '<w:b/><w:bCs/>' if bold else ''
        i_tag = '<w:i/><w:iCs/>' if italic else ''
        runs_xml += f"""<w:r>
            <w:rPr>
                {b_tag}
                {i_tag}
                <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
                <w:sz w:val="{font_size}"/>
                <w:szCs w:val="{font_size}"/>
            </w:rPr>
            <w:t xml:space="preserve">{esc(text)}</w:t>
        </w:r>"""
    return f"""<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:pPr>
            <w:jc w:val="{jc_val}"/>
            <w:spacing w:before="{space_before}" w:after="{space_after}" w:line="240" w:lineRule="auto"/>
            {bullet_pr}
        </w:pPr>
        {runs_xml}
    </w:p>"""

def make_table(rows_data, col_widths):
    table_xml = """<w:tbl xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:tblPr>
            <w:tblW w:w="9360" w:type="dxa"/>
            <w:jc w:val="center"/>
            <w:tblBorders>
                <w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/>
                <w:left w:val="single" w:sz="6" w:space="0" w:color="000000"/>
                <w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>
                <w:right w:val="single" w:sz="6" w:space="0" w:color="000000"/>
                <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
                <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
            </w:tblBorders>
        </w:tblPr>
        <w:tblGrid>"""
    for w in col_widths:
        table_xml += f'<w:gridCol w:w="{w}"/>'
    table_xml += "</w:tblGrid>"
    
    for r_idx, row in enumerate(rows_data):
        table_xml += "<w:tr><w:trPr><w:cantSplit/></w:trPr>"
        for c_idx, cell_runs in enumerate(row):
            w = col_widths[c_idx]
            shd = '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' if r_idx == 0 else ''
            table_xml += f"""<w:tc>
                <w:tcPr>
                    <w:tcW w:w="{w}" w:type="dxa"/>
                    {shd}
                    <w:tcMar>
                        <w:top w:w="120" w:type="dxa"/>
                        <w:left w:w="140" w:type="dxa"/>
                        <w:bottom w:w="120" w:type="dxa"/>
                        <w:right w:w="140" w:type="dxa"/>
                    </w:tcMar>
                </w:tcPr>"""
            runs_xml = ""
            for text, bold, italic, size in cell_runs:
                b_tag = '<w:b/><w:bCs/>' if bold else ''
                i_tag = '<w:i/><w:iCs/>' if italic else ''
                # Handle internal newlines in cells
                parts = text.split('\n')
                for p_idx, part in enumerate(parts):
                    if p_idx > 0:
                        runs_xml += '<w:br/>'
                    runs_xml += f"""<w:r>
                        <w:rPr>
                            {b_tag}
                            {i_tag}
                            <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
                            <w:sz w:val="{size}"/>
                            <w:szCs w:val="{size}"/>
                        </w:rPr>
                        <w:t xml:space="preserve">{esc(part)}</w:t>
                    </w:r>"""
            table_xml += f"""<w:p>
                <w:pPr>
                    <w:spacing w:before="40" w:after="40" w:line="220" w:lineRule="auto"/>
                </w:pPr>
                {runs_xml}
            </w:p></w:tc>"""
        table_xml += "</w:tr>"
    table_xml += "</w:tbl>"
    return table_xml

# Read existing document.xml to preserve drawing/image
with open(doc_xml_path, 'r', encoding='utf-8') as f:
    orig_xml = f.read()

# Extract the header image paragraph from orig_xml
img_p_start = orig_xml.find('<w:drawing>')
if img_p_start != -1:
    p_start = orig_xml.rfind('<w:p ', 0, img_p_start)
    if p_start == -1:
        p_start = orig_xml.rfind('<w:p>', 0, img_p_start)
    p_end = orig_xml.find('</w:p>', img_p_start) + 6
    header_img_xml = orig_xml[p_start:p_end]
else:
    header_img_xml = ""

# Table: Student wise allocation
alloc_rows = [
    [
        [("Role & Student Name", True, False, 20)],
        [("Roll Number", True, False, 20)],
        [("Allocated ML Algorithm", True, False, 20)],
        [("Algorithmic Role & Methodology", True, False, 20)]
    ],
    [
        [("Team Leader:\nDivyanshu Sharma", True, False, 20)],
        [("2K25CSUNO1269", False, False, 20)],
        [("Random Forest Classifier\n(Bagging Ensemble)", True, False, 20)],
        [("Ensemble of 100 de-correlated bootstrap-aggregated decision trees with balanced subsampling. Mitigates high metric variance and non-linear interactions across cyclomatic complexity and Halstead metrics.", False, False, 20)]
    ],
    [
        [("Member 1:\nHarsh Kumar", True, False, 20)],
        [("2K25CSUN01517", False, False, 20)],
        [("XGBoost / Gradient Boosting\n(Boosting Ensemble)", True, False, 20)],
        [("Sequentially trains gradient-boosted trees minimizing binary cross-entropy with shrinkage (learning_rate=0.05), depth restriction (max_depth=4), and scale_pos_weight for defect class imbalance.", False, False, 20)]
    ],
    [
        [("Member 2:\nAkshat Singh", True, False, 20)],
        [("2K25CSUNO1534", False, False, 20)],
        [("Logistic Regression with RobustScaler\n(Linear Probabilistic)", True, False, 20)],
        [("L2-regularized logistic regression with median-IQR RobustScaler outlier normalization and balanced class weighting. Computes odds ratios to establish an interpretable linear baseline.", False, False, 20)]
    ]
]
alloc_table_xml = make_table(alloc_rows, [2200, 1800, 2400, 2960])

# Assemble full body
body_parts = []
if header_img_xml:
    body_parts.append(header_img_xml)

# Document Titles
body_parts.append(make_p("Problem Description Document", bold=True, align="center", space_before=120, space_after=60, font_size=28))
body_parts.append(make_p("Bake-Off Competition", bold=True, align="center", space_before=0, space_after=120, font_size=24))

# Course & Code
body_parts.append(make_styled_p([
    ("Course: ", True, False, 22),
    ("Machine Learning                                                       ", False, False, 22),
    ("Course Code: ", True, False, 22),
    ("CSH217C", False, False, 22)
], space_before=100, space_after=100))

# Problem Title
body_parts.append(make_styled_p([
    ("Problem Title: ", True, False, 22),
    ("RepoPilot AI: Automated Codebase Intelligence and Machine Learning Defect Risk Prediction", True, False, 22)
], space_before=100, space_after=120))

# Team Members
body_parts.append(make_p("Team Members:", bold=True, space_before=120, space_after=60, font_size=22))
body_parts.append(make_styled_p([
    ("Team Leader: ", True, False, 22),
    ("Divyanshu Sharma                                      ", False, False, 22),
    ("Roll No: ", True, False, 22),
    ("2K25CSUNO1269", False, False, 22)
], space_before=40, space_after=40))

body_parts.append(make_styled_p([
    ("Member 1: Name: ", True, False, 22),
    ("Harsh Kumar                                            ", False, False, 22),
    ("Roll No: ", True, False, 22),
    ("2K25CSUN01517", False, False, 22)
], space_before=40, space_after=40))

body_parts.append(make_styled_p([
    ("Member 2: Name: ", True, False, 22),
    ("Akshat Singh                                             ", False, False, 22),
    ("Roll No: ", True, False, 22),
    ("2K25CSUNO1534", False, False, 22)
], space_before=40, space_after=120))

# 1. Problem Description
body_parts.append(make_styled_p([
    ("1. Problem Description : ", True, False, 22),
    ("(Within 100 words)", False, True, 20)
], space_before=140, space_after=60))

problem_desc = (
    "Modern software repositories suffer from latent defect propagation and opaque codebase architecture, "
    "resulting in delayed reviews and regression-prone deployments. Traditional static analysis tools lack predictive "
    "probability estimates for defect propensity across evolving source files. RepoPilot AI addresses this challenge "
    "by engineering an end-to-end machine learning defect risk classification pipeline. By extracting abstract syntax "
    "tree (AST) structural features, McCabe cyclomatic complexity, Halstead volume, and code churn metrics, our system "
    "predicts defect-prone modules prior to production. This enables engineering teams to prioritize automated testing, "
    "reduce regressions, and streamline reviews with quantitative risk transparency."
)
body_parts.append(make_p(problem_desc, align="both", space_before=40, space_after=120, font_size=22))

# 2. SDGs
body_parts.append(make_p("2. SDGs (Sustainable Development Goals):", bold=True, space_before=140, space_after=60, font_size=22))
body_parts.append(make_styled_p([
    ("• SDG 9: Industry, Innovation, and Infrastructure (Target 9.5): ", True, False, 22),
    ("Upgrades technological capabilities and reliability of software engineering infrastructure through automated AI/ML quality inspection and predictive defect modeling.", False, False, 22)
], space_before=40, space_after=40, bullet=True))
body_parts.append(make_styled_p([
    ("• SDG 8: Decent Work and Economic Growth (Target 8.2): ", True, False, 22),
    ("Increases economic software productivity and eliminates developer alert fatigue by automating time-consuming manual code audits and preempting regressions.", False, False, 22)
], space_before=40, space_after=40, bullet=True))
body_parts.append(make_styled_p([
    ("• SDG 4: Quality Education (Target 4.4): ", True, False, 22),
    ("Facilitates technical skill acquisition by providing junior developers and students with explainable, automated codebase architectural insights and risk metrics.", False, False, 22)
], space_before=40, space_after=120, bullet=True))

# 3. Dataset
body_parts.append(make_p("3. Dataset :", bold=True, space_before=140, space_after=60, font_size=22))
body_parts.append(make_styled_p([
    ("• Primary Dataset (Mined Python Defect Dataset v1): ", True, False, 22),
    ("Consists of 978 Python source code modules mined across 5 real-world open-source repositories (flask, requests, urllib3, fastapi, and repoit). Ground-truth defect labels are derived using the SZZ algorithm (git commit back-tracing connecting bug-fixing commits to defect-inducing changes). Features encompass 17 static AST metrics: McCabe cyclomatic complexity, Halstead volume/difficulty/effort, lines of code (LOC/SLOC), maintainability index, and module coupling.", False, False, 22)
], space_before=40, space_after=40, bullet=True))
body_parts.append(make_styled_p([
    ("• Benchmark Validation Dataset (NASA PROMISE Repository - KC1 & CM1): ", True, False, 22),
    ("Standardized aerospace and ground receiving system defect benchmarks: KC1 (2,109 modules, 21 software metrics) and CM1 (498 modules, 21 software metrics) utilized for cross-project baseline verification.", False, False, 22)
], space_before=40, space_after=120, bullet=True))

# 4. Algorithms
body_parts.append(make_p("4. Algorithms to be used: Student wise allocation", bold=True, space_before=140, space_after=40, font_size=22))
body_parts.append(make_p("*Each team member has to choose an algorithm to work upon for individual contribution.", italic=True, space_before=0, space_after=80, font_size=20))
body_parts.append(alloc_table_xml)

# 5. Performance Metrics
body_parts.append(make_p("5. Performance Metrics :", bold=True, space_before=140, space_after=60, font_size=22))
body_parts.append(make_styled_p([
    ("Due to severe class imbalance in software defects (~15-20% defect-prone modules), traditional accuracy is fundamentally misleading. The system is evaluated across the following rigorous metric suite:", False, False, 22)
], space_before=40, space_after=40))

metrics_list = [
    ("• PR-AUC (Precision-Recall Area Under Curve / Average Precision): ", "Primary performance metric under class imbalance. Evaluates true defect capture against false alarms without inflation by true negatives (Achieved: 0.833 - 0.835)."),
    ("• ROC-AUC (Receiver Operating Characteristic - AUC): ", "Measures discriminative capability across all discrimination thresholds (Achieved: 0.907 - 0.908)."),
    ("• F1-Score (Defect Class): ", "Harmonic mean of precision and recall on the minority defect class (Achieved: 0.809)."),
    ("• Recall (Sensitivity): ", "Proportion of actual defect-prone modules successfully flagged before production (Achieved: 82.6%)."),
    ("• Precision: ", "Proportion of predicted high-risk modules that are genuinely defective, mitigating developer alert fatigue."),
    ("• Brier Score & Probability Calibration: ", "Assesses the accuracy and calibration of predicted probability estimates."),
    ("• Inference Latency (ms): ", "Operational speed per source file (< 5ms) ensuring seamless integration into real-time CI/CD and developer dashboards.")
]
for title, desc in metrics_list:
    body_parts.append(make_styled_p([
        (title, True, False, 22),
        (desc, False, False, 22)
    ], space_before=30, space_after=30, bullet=True))

# Section properties
sectPr_start = orig_xml.find('<w:sectPr')
if sectPr_start != -1:
    sectPr_end = orig_xml.find('</w:sectPr>', sectPr_start) + len('</w:sectPr>')
    sectPr_xml = orig_xml[sectPr_start:sectPr_end]
else:
    sectPr_xml = """<w:sectPr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:pgSz w:w="12240" w:h="15840"/>
        <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>"""

full_xml = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:sl="http://schemas.openxmlformats.org/schemaLibrary/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:lc="http://schemas.openxmlformats.org/drawingml/2006/lockedCanvas" xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:w16="http://schemas.microsoft.com/office/word/2018/wordml">
<w:body>
{"".join(body_parts)}
{sectPr_xml}
</w:body>
</w:document>"""

with open(doc_xml_path, 'w', encoding='utf-8') as f:
    f.write(full_xml)

for out_path in [out_docx_1, out_docx_2]:
    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z_out:
        for root, dirs, files in os.walk(extract_dir):
            for file in files:
                abs_file = os.path.join(root, file)
                rel_file = os.path.relpath(abs_file, extract_dir)
                z_out.write(abs_file, rel_file)
    print(f"Generated: {out_path} ({os.path.getsize(out_path)} bytes)")
