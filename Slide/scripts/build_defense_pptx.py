import os
import re
from pathlib import Path
from PIL import Image
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

REPO = Path(__file__).resolve().parents[2]
LOGO_DIR = Path(__file__).resolve().parent
ASSETS = REPO / "Fix Report & Diagram"
DRAWIO = ASSETS / "Drawio"
WEB = ASSETS / "web_screenshots"
MOB = ASSETS / "mobile_screenshots"
OUT_PPTX = REPO / "Slide" / "PhysLive_Capstone_Defense_FA26SE309.pptx"

FORBIDDEN = [
    "Large Language Model", "LLM-as-a-Judge", "LLM", "Natural Language Processing",
    "NLP", "Prompting", "Prompt", "Vector Search", "Embedding", "Model Weights",
    "Hallucination", "Vision-Language Model", "Language Model", "RAG", "Matter.js",
]

# Design Tokens
DEEP_NAVY = RGBColor(0x0F, 0x29, 0x4A)
NAVY = RGBColor(0x1F, 0x49, 0x7D)
TEAL = RGBColor(0x08, 0x91, 0xB2)
TEAL_LIGHT = RGBColor(0xEC, 0xFE, 0xFF)
CYAN_TEXT = RGBColor(0x67, 0xE8, 0xF9)
AMBER = RGBColor(0xD9, 0x77, 0x06)
AMBER_LIGHT = RGBColor(0xFF, 0xFB, 0xEB)
GREEN = RGBColor(0x05, 0x96, 0x69)
GREEN_LIGHT = RGBColor(0xEC, 0xFD, 0xF5)
BLUE_LIGHT = RGBColor(0xEF, 0xF6, 0xFF)
PURPLE = RGBColor(0x7C, 0x3A, 0xED)
PURPLE_LIGHT = RGBColor(0xF5, 0xF3, 0xFF)
SLATE_DARK = RGBColor(0x0F, 0x17, 0x2A)
BODY_TEXT = RGBColor(0x1E, 0x29, 0x3B)
MUTED = RGBColor(0x47, 0x55, 0x69)
CARD_BG = RGBColor(0xF8, 0xFA, 0xFC)
ALT_ROW = RGBColor(0xF1, 0xF5, 0xF9)
BORDER = RGBColor(0xCB, 0xD5, 0xE1)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def style_run(p, text, size=12, bold=False, italic=False, color=BODY_TEXT):
    run = p.add_run()
    run.text = text
    run.font.name = "Arial"
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color
    return run


def add_rect(slide, x, y, w, h, fill=None, border=None, border_pt=1.0, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded:
        try:
            shp.adjustments[0] = 0.06
        except Exception:
            pass
    if fill is not None:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    else:
        shp.fill.background()
    if border is not None:
        shp.line.color.rgb = border
        shp.line.width = Pt(border_pt)
    else:
        shp.line.fill.background()
    return shp


def add_textbox(
    slide,
    x,
    y,
    w,
    h,
    text="",
    size=12,
    bold=False,
    italic=False,
    color=BODY_TEXT,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing=1.20,
    margin_lr=0.05,
    margin_tb=0.03,
):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(margin_lr)
    tf.margin_right = Inches(margin_lr)
    tf.margin_top = Inches(margin_tb)
    tf.margin_bottom = Inches(margin_tb)
    if text:
        lines = text.split("\n")
        for i, ln in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.alignment = align
            p.line_spacing = line_spacing
            p.space_after = Pt(2) if i < len(lines) - 1 else Pt(0)
            style_run(p, ln, size=size, bold=bold, italic=italic, color=color)
    return tb


def add_bullets(
    slide,
    x,
    y,
    w,
    h,
    items,
    size=12.0,
    space_after=8,
    line_spacing=1.20,
    bullet_color=TEAL,
    text_color=BODY_TEXT,
    lead_color=SLATE_DARK,
):
    """items: list of (bold_prefix, rest_text) or str"""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = PP_ALIGN.LEFT
        p.line_spacing = line_spacing
        p.space_after = Pt(space_after) if i < len(items) - 1 else Pt(0)
        style_run(p, "▸ ", size=size, bold=True, color=bullet_color)
        if isinstance(item, tuple):
            bp, rest = item
            style_run(p, bp, size=size, bold=True, color=lead_color)
            style_run(p, rest, size=size, bold=False, color=text_color)
        else:
            style_run(p, item, size=size, bold=False, color=text_color)
    return tb


def add_header_footer(slide, slide_num, total_slides, pill_text, title, subtitle):
    add_rect(slide, 0, 0, 13.333, 7.5, fill=WHITE, border=None)
    add_rect(slide, 0, 0, 13.333, 0.08, fill=NAVY, border=None)
    pw = max(2.2, min(4.0, 0.12 * len(pill_text) + 0.35))
    add_rect(slide, 0.55, 0.24, pw, 0.28, fill=TEAL, border=None, rounded=True)
    add_textbox(
        slide, 0.55, 0.24, pw, 0.28,
        text=pill_text, size=9.5, bold=True, color=WHITE,
        align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.04, margin_tb=0.0,
    )
    add_textbox(
        slide, 0.55, 0.56, 12.23, 0.44,
        text=title, size=24, bold=True, color=DEEP_NAVY,
        valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0,
    )
    add_textbox(
        slide, 0.55, 1.02, 12.23, 0.28,
        text=subtitle, size=12, color=MUTED,
        valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0,
    )
    add_rect(slide, 0.55, 1.36, 12.23, 0.02, fill=BORDER, border=None)
    add_rect(slide, 0.55, 1.36, 2.20, 0.025, fill=TEAL, border=None)

    add_rect(slide, 0.55, 7.06, 12.23, 0.015, fill=BORDER, border=None)
    add_textbox(
        slide, 0.55, 7.10, 9.5, 0.30,
        text="PhysLive FA26SE309",
        size=9.5, color=MUTED, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0,
    )
    add_textbox(
        slide, 11.40, 7.10, 1.38, 0.30,
        text=f"{slide_num}/{total_slides}",
        size=10.0, bold=True, color=NAVY, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0,
    )


def add_framed_image(slide, img_path: Path, x, y, w, h, caption=None, cap_h=0.28, bg=WHITE, border=BORDER):
    assert img_path.exists(), f"Missing image: {img_path}"
    add_rect(slide, x, y, w, h, fill=bg, border=border, border_pt=1.0, rounded=True)
    pad = 0.08
    box_w = w - 2 * pad
    box_h = h - 2 * pad - (cap_h if caption else 0.0)
    with Image.open(img_path) as im:
        pw, ph = im.size
    aspect = ph / max(1, pw)
    draw_w = box_w
    draw_h = draw_w * aspect
    if draw_h > box_h:
        draw_h = box_h
        draw_w = draw_h / aspect
    ix = x + (w - draw_w) / 2.0
    iy = y + pad + (box_h - draw_h) / 2.0
    slide.shapes.add_picture(str(img_path), Inches(ix), Inches(iy), Inches(draw_w), Inches(draw_h))
    if caption:
        add_textbox(
            slide, x + 0.08, y + h - cap_h - 0.03, w - 0.16, cap_h,
            text=caption, size=9.5, italic=True, color=MUTED,
            align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.02, margin_tb=0.0,
        )


def style_table(tbl, headers, rows, col_widths, font_size=10.5, hdr_fill=NAVY):
    for ci, cw in enumerate(col_widths):
        tbl.columns[ci].width = Inches(cw)
    for ci, htxt in enumerate(headers):
        cell = tbl.cell(0, ci)
        cell.fill.solid()
        cell.fill.fore_color.rgb = hdr_fill
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = Inches(0.09)
        cell.margin_right = Inches(0.09)
        cell.margin_top = Inches(0.05)
        cell.margin_bottom = Inches(0.05)
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT
        style_run(p, htxt, size=font_size, bold=True, color=WHITE)
    for ri, rdata in enumerate(rows, 1):
        bg = ALT_ROW if ri % 2 == 0 else WHITE
        for ci, val in enumerate(rdata):
            cell = tbl.cell(ri, ci)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.09)
            cell.margin_right = Inches(0.09)
            cell.margin_top = Inches(0.04)
            cell.margin_bottom = Inches(0.04)
            tf = cell.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT
            p.line_spacing = 1.12
            if isinstance(val, tuple):
                style_run(p, val[0], size=font_size, bold=True, color=DEEP_NAVY)
                style_run(p, val[1], size=font_size, bold=False, color=BODY_TEXT)
            else:
                style_run(p, str(val), size=font_size, bold=(ci == 0), color=(DEEP_NAVY if ci == 0 else BODY_TEXT))


def build():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    TOTAL = 13

    # =========================================================================
    # SLIDE 1: COVER PAGE
    # =========================================================================
    s1 = prs.slides.add_slide(blank)
    add_rect(s1, 0, 0, 13.333, 7.5, fill=DEEP_NAVY)
    add_rect(s1, 8.75, 0, 4.583, 7.5, fill=NAVY)
    add_rect(s1, 8.65, 0, 0.10, 7.5, fill=TEAL)

    add_rect(s1, 0.70, 0.55, 2.55, 0.90, fill=WHITE, rounded=True)
    fpt_logo = LOGO_DIR / "fpt_logo.png"
    assert fpt_logo.exists()
    s1.shapes.add_picture(str(fpt_logo), Inches(0.84), Inches(0.63), width=Inches(2.26))

    add_textbox(
        s1, 3.45, 0.68, 5.0, 0.64,
        text="FPT UNIVERSITY HCMC\nCAPSTONE DEFENSE  •  DECEMBER 2026",
        size=12.5, bold=True, color=CYAN_TEXT, line_spacing=1.28,
    )
    add_rect(s1, 0.70, 2.05, 1.35, 0.08, fill=TEAL, rounded=True)
    add_textbox(
        s1, 0.70, 2.30, 7.60, 1.15,
        text="PhysLive", size=60, bold=True, color=WHITE, margin_lr=0.0,
    )
    add_textbox(
        s1, 0.70, 3.42, 7.60, 1.10,
        text="Interactive Physics Simulation Platform\nfor High School Teachers",
        size=25, bold=True, color=CYAN_TEXT, line_spacing=1.24, margin_lr=0.0,
    )
    add_textbox(
        s1, 0.70, 4.75, 7.50, 0.45,
        text="GDPT 2018  •  Web & Android  •  Non-LMS Teaching Support",
        size=14.5, color=RGBColor(0xE2, 0xE8, 0xF0), margin_lr=0.0,
    )

    for tag_t, tx, tw in [("FA26SE309", 0.70, 1.75), ("Group GFA26SE173", 2.65, 2.35)]:
        add_rect(s1, tx, 5.85, tw, 0.46, fill=RGBColor(0x16, 0x3A, 0x63), border=TEAL, border_pt=1.0, rounded=True)
        add_textbox(s1, tx, 5.85, tw, 0.46, text=tag_t, size=11.5, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_rect(s1, 9.15, 0.95, 3.75, 1.45, fill=DEEP_NAVY, border=TEAL, border_pt=1.2, rounded=True)
    add_textbox(s1, 9.35, 1.12, 3.35, 0.30, text="SUPERVISOR", size=10.5, bold=True, color=CYAN_TEXT)
    add_textbox(s1, 9.35, 1.48, 3.35, 0.72, text="ThS. Nguyễn Tấn Phúc\nPhucNT@fe.edu.vn", size=15.0, bold=True, color=WHITE, line_spacing=1.28)

    add_rect(s1, 9.15, 2.70, 3.75, 3.70, fill=DEEP_NAVY, border=BORDER, border_pt=1.0, rounded=True)
    add_textbox(s1, 9.35, 2.86, 3.35, 0.32, text="TEAM MEMBERS", size=10.5, bold=True, color=CYAN_TEXT)
    members = [
        ("Nguyễn Hoàng Bảo Việt", "SE183457  •  Leader"),
        ("Trần Bảo Minh", "SE184103  •  Member"),
        ("Nguyễn Thế Hùng", "SE183807  •  Member"),
        ("Võ Trần Tuấn Kiệt", "SE182808  •  Member"),
    ]
    for idx, (mname, mrole) in enumerate(members):
        my = 3.28 + idx * 0.74
        add_rect(s1, 9.35, my, 3.35, 0.62, fill=RGBColor(0x16, 0x3A, 0x63), rounded=True)
        add_textbox(s1, 9.48, my + 0.05, 3.10, 0.28, text=mname, size=12.5, bold=True, color=WHITE, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s1, 9.48, my + 0.33, 3.10, 0.24, text=mrole.replace("  •  ", " - "), size=10.5, color=CYAN_TEXT, margin_lr=0.0, margin_tb=0.0)

    # =========================================================================
    # SLIDE 2: CONTEXT & PROBLEM
    # =========================================================================
    s2 = prs.slides.add_slide(blank)
    add_header_footer(
        s2, 2, TOTAL,
        "02  CONTEXT",
        "Context & Problem",
        "High School Physics Teaching Gaps (GDPT 2018)",
    )
    problems = [
        ("01", "Static Tools", "Fixed presets miss custom textbook problems.", TEAL),
        ("02", "Slow Prep", "2D labs take hours to build.", NAVY),
        ("03", "No Law Check", "Generic tools miss SI units.", AMBER),
        ("04", "Heavy LMS", "Quick labs without LMS bloat.", PURPLE),
    ]
    for i, (num, ptitle, pdesc, acc) in enumerate(problems):
        py = 1.66 + i * 1.28
        add_rect(s2, 0.55, py, 6.00, 1.12, fill=CARD_BG, border=BORDER, border_pt=1.0, rounded=True)
        add_rect(s2, 0.55, py, 0.12, 1.12, fill=acc)
        add_rect(s2, 0.82, py + 0.32, 0.46, 0.46, fill=acc, rounded=True)
        add_textbox(s2, 0.82, py + 0.32, 0.46, 0.46, text=num, size=13, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s2, 1.44, py + 0.16, 4.95, 0.32, text=ptitle, size=13.5, bold=True, color=DEEP_NAVY, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s2, 1.44, py + 0.52, 4.95, 0.48, text=pdesc, size=12.0, color=BODY_TEXT, line_spacing=1.18, margin_lr=0.0, margin_tb=0.0)

    add_textbox(s2, 6.85, 1.62, 5.93, 0.34, text="Comparison With Existing Tools", size=14, bold=True, color=DEEP_NAVY, margin_lr=0.0)
    t_s2 = s2.shapes.add_table(7, 4, Inches(6.85), Inches(2.04), Inches(5.93), Inches(4.56)).table
    style_table(
        t_s2,
        ["Feature", "PhET", "Algodoo", "PhysLive"],
        [
            ("Text / Photo OCR", "No", "No", "Yes"),
            ("Physics Law Check", "Fixed", "Visual", "RK4 + Laws"),
            ("Clarification Chips", "No", "No", "Yes"),
            ("POE & Anti-Cheat", "No", "No", "Built-in"),
            ("School / Public Review", "Fixed", "Open", "HOD + Reviewer"),
            ("Web & Offline App", "Web", "PC", "Web + Android"),
        ],
        [2.20, 0.90, 1.00, 1.83],
        font_size=11.0,
    )

    # =========================================================================
    # SLIDE 3: PROPOSED SOLUTION
    # =========================================================================
    s3 = prs.slides.add_slide(blank)
    add_header_footer(
        s3, 3, TOTAL,
        "03  SOLUTION",
        "Proposed Solution",
        "Physics Teaching Support Platform (Non-LMS)",
    )

    stages = [
        ("STEP 1", "Input", "Text or textbook\nphoto (OCR)", BLUE_LIGHT, NAVY),
        ("STEP 2", "Clarify", "Chips fix missing\nassumptions", TEAL_LIGHT, TEAL),
        ("STEP 3", "Verify", "RK4 solver +\nlaw check gate", AMBER_LIGHT, AMBER),
        ("STEP 4", "Teach", "60 FPS lab, POE\n& 5 exports", GREEN_LIGHT, GREEN),
    ]
    cw, ch, gap = 2.74, 2.20, 0.42
    x0, y0 = 0.55, 1.68
    for idx, (stag, stitle, sdesc, sbg, sacc) in enumerate(stages):
        cx = x0 + idx * (cw + gap)
        add_rect(s3, cx, y0, cw, ch, fill=sbg, border=sacc, border_pt=1.5, rounded=True)
        add_rect(s3, cx + 0.20, y0 + 0.18, 0.90, 0.28, fill=sacc, rounded=True)
        add_textbox(s3, cx + 0.20, y0 + 0.18, 0.90, 0.28, text=stag, size=9.0, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s3, cx + 0.20, y0 + 0.56, cw - 0.40, 0.38, text=stitle, size=15.0, bold=True, color=DEEP_NAVY, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s3, cx + 0.20, y0 + 1.02, cw - 0.40, 0.95, text=sdesc, size=12.5, color=BODY_TEXT, line_spacing=1.28, margin_lr=0.0, margin_tb=0.0)
        if idx < 3:
            ax = cx + cw + 0.07
            ay = y0 + ch / 2.0 - 0.16
            arr = s3.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(ax), Inches(ay), Inches(0.28), Inches(0.32))
            arr.fill.solid()
            arr.fill.fore_color.rgb = TEAL
            arr.line.fill.background()

    add_rect(s3, 0.55, 4.24, 5.95, 2.45, fill=CARD_BG, border=TEAL, border_pt=1.3, rounded=True)
    add_rect(s3, 0.55, 4.24, 5.95, 0.10, fill=TEAL)
    add_textbox(s3, 0.80, 4.46, 5.45, 0.36, text="Model–View Separation", size=14.5, bold=True, color=DEEP_NAVY)
    add_bullets(
        s3, 0.80, 4.92, 5.45, 1.60,
        [
            "Server computes physics & laws",
            "Client renders smoothly at 60 FPS",
            "4-level physics trust badges",
        ],
        size=13.0, space_after=11,
    )

    add_rect(s3, 6.83, 4.24, 5.95, 2.45, fill=AMBER_LIGHT, border=AMBER, border_pt=1.3, rounded=True)
    add_rect(s3, 6.83, 4.24, 5.95, 0.10, fill=AMBER)
    add_textbox(s3, 7.08, 4.46, 5.45, 0.36, text="Teaching Support (Non-LMS)", size=14.5, bold=True, color=RGBColor(0x92, 0x40, 0x0E))
    add_bullets(
        s3, 7.08, 4.92, 5.45, 1.60,
        [
            "Fast classroom inquiry labs",
            "No gradebook or campus LMS",
            "Export PDF, HTML, CSV, JSON",
        ],
        size=13.0, space_after=11, bullet_color=AMBER,
    )

    # =========================================================================
    # SLIDE 4: SYSTEM ARCHITECTURE
    # =========================================================================
    s4 = prs.slides.add_slide(blank)
    add_header_footer(
        s4, 4, TOTAL,
        "04  ARCHITECTURE",
        "System Architecture",
        "4-Tier Modular Monolith + Cloud Services",
    )
    tiers = [
        ("1. Clients", "React Web (42 pages) & Android (23 screens)", TEAL_LIGHT, TEAL),
        ("2. Security", "JWT auth, 6 roles & school isolation", BLUE_LIGHT, NAVY),
        ("3. Backend", "Spring Boot API (37 controllers) & SSE", GREEN_LIGHT, GREEN),
        ("4. Data & Physics", "Supabase (47 tables) & RK4 Core", AMBER_LIGHT, AMBER),
        ("5. Cloud Services", "OCR, VNPAY, Brevo & Resend", PURPLE_LIGHT, PURPLE),
    ]
    for i, (tname, tdesc, tbg, tacc) in enumerate(tiers):
        ty = 1.58 + i * 1.04
        add_rect(s4, 0.55, ty, 4.75, 0.90, fill=tbg, border=tacc, border_pt=1.1, rounded=True)
        add_rect(s4, 0.55, ty, 0.10, 0.90, fill=tacc)
        add_textbox(s4, 0.78, ty + 0.10, 4.38, 0.28, text=tname, size=12.5, bold=True, color=DEEP_NAVY, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s4, 0.78, ty + 0.42, 4.38, 0.38, text=tdesc, size=11.0, color=BODY_TEXT, line_spacing=1.15, margin_lr=0.0, margin_tb=0.0)

    add_framed_image(
        s4, DRAWIO / "Diagram-System Architecture.drawio.png",
        5.50, 1.54, 7.28, 5.32,
        caption="PhysLive 4-Tier Architecture Diagram",
    )

    # =========================================================================
    # SLIDE 5: PLATFORMS & TECH STACK
    # =========================================================================
    s5 = prs.slides.add_slide(blank)
    add_header_footer(
        s5, 5, TOTAL,
        "05  PLATFORMS & STACK",
        "Platforms & Tech Stack",
        "Cross-Platform Stack & Verified Quality",
    )
    stacks = [
        ("Web Portal", NAVY, [
            "React 19 & TypeScript",
            "Tailwind & KaTeX",
            "PixiJS v8 (60 FPS)",
            "42 Live Pages",
        ]),
        ("Android App", TEAL, [
            "Flutter (Android 16)",
            "All 6 Roles",
            "Offline WebView",
            "23 Screens",
        ]),
        ("Backend", GREEN, [
            "Java 21 & Spring Boot",
            "Adaptive RK4 Solver",
            "PDFBox Worksheets",
            "37 REST APIs",
        ]),
        ("Cloud & DB", PURPLE, [
            "Supabase PostgreSQL",
            "47 Tables (Flyway)",
            "VNPAY IPN",
            "Brevo & Resend",
        ]),
    ]
    sw, sg = 2.92, 0.18
    for idx, (stitle, sacc, sbullets) in enumerate(stacks):
        sx = 0.55 + idx * (sw + sg)
        add_rect(s5, sx, 1.60, sw, 3.45, fill=CARD_BG, border=BORDER, border_pt=1.0, rounded=True)
        add_rect(s5, sx, 1.60, sw, 0.50, fill=sacc)
        add_textbox(s5, sx + 0.10, 1.64, sw - 0.20, 0.42, text=stitle, size=13.5, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_bullets(s5, sx + 0.16, 2.28, sw - 0.32, 2.60, sbullets, size=12.5, space_after=13, bullet_color=sacc)

    add_rect(s5, 0.55, 5.32, 12.23, 1.50, fill=DEEP_NAVY, rounded=True)
    add_textbox(s5, 0.78, 5.42, 11.80, 0.28, text="VERIFIED BASELINE (1ad1c06)", size=10.5, bold=True, color=CYAN_TEXT)
    kpis = [
        ("255 / 255", "Backend Tests"),
        ("0 Errors", "Web CI"),
        ("0 Issues", "Flutter"),
        ("59.4 FPS", "2D Canvas"),
        ("< 0.1%", "RK4 Drift"),
    ]
    kw = 2.24
    for i, (kbig, ksub) in enumerate(kpis):
        kx = 0.78 + i * (kw + 0.16)
        add_rect(s5, kx, 5.80, kw, 0.86, fill=RGBColor(0x16, 0x3A, 0x63), border=TEAL, border_pt=0.8, rounded=True)
        add_textbox(s5, kx + 0.08, 5.86, kw - 0.16, 0.36, text=kbig, size=17.5, bold=True, color=CYAN_TEXT, align=PP_ALIGN.CENTER, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s5, kx + 0.08, 6.26, kw - 0.16, 0.32, text=ksub, size=10.5, color=WHITE, align=PP_ALIGN.CENTER, margin_lr=0.0, margin_tb=0.0)

    # =========================================================================
    # SLIDE 6: SYSTEM ACTORS & ROLES
    # =========================================================================
    s6 = prs.slides.add_slide(blank)
    add_header_footer(
        s6, 6, TOTAL,
        "06  ACTORS",
        "System Actors & Roles",
        "6 Core Roles + Guest",
    )
    t_s6 = s6.shapes.add_table(9, 3, Inches(0.55), Inches(1.56), Inches(5.85), Inches(4.56)).table
    style_table(
        t_s6,
        ["Actor", "Scope", "Main Role"],
        [
            ("Guest", "Public", "Browse & school signup"),
            ("Student", "School", "POE labs & tasks"),
            ("Teacher", "School", "Author, assign & grade"),
            ("Dept. Head (HOD)", "School", "Physics accuracy review"),
            ("School Admin", "School", "Billing, quota & CSV"),
            ("Reviewer", "Platform", "Public moderation"),
            ("Manager", "Platform", "Schools & billing"),
            ("Admin", "Platform", "Analytics & accounts"),
        ],
        [1.70, 1.05, 3.10],
        font_size=10.5,
    )

    add_rect(s6, 0.55, 6.26, 5.85, 0.58, fill=AMBER_LIGHT, border=AMBER, border_pt=1.0, rounded=True)
    add_textbox(
        s6, 0.70, 6.28, 5.55, 0.54,
        text="Scope Isolation: School and platform locks stay strictly separated.",
        size=10.5, bold=True, color=SLATE_DARK, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0,
    )

    add_framed_image(
        s6, DRAWIO / "Use case.drawio.png",
        6.60, 1.54, 6.18, 5.34,
        caption="PhysLive Use Case Diagram",
    )

    # =========================================================================
    # SLIDE 7: CORE FUNCTIONAL MODULES
    # =========================================================================
    s7 = prs.slides.add_slide(blank)
    add_header_footer(
        s7, 7, TOTAL,
        "07  MODULES",
        "Core Functional Modules",
        "10 Feature Groups Across 4 Flows",
    )
    cards7 = [
        ("F1 • Billing & Access", "FE-10", NAVY, [
            "Annual VNPAY school plans",
            "Monthly AI quota & alerts",
            "CSV import & appeals",
        ]),
        ("F2 • Problem Studio", "FE-01..04", TEAL, [
            "Text & photo OCR",
            "Clarification chips",
            "RK4 check & trust badges",
        ]),
        ("F3 • Class & Exports", "FE-05..08", GREEN, [
            "Web & offline Android",
            "POE & unique values",
            "Grading & 5 export formats",
        ]),
        ("F4 • Review & Library", "FE-09", PURPLE, [
            "HOD physics review",
            "Reviewer moderation",
            "Complaints & law gaps",
        ]),
    ]
    pos7 = [(0.55, 1.58), (6.78, 1.58), (0.55, 4.02), (6.78, 4.02)]
    for (ctitle, ctag, cacc, citems), (cx, cy) in zip(cards7, pos7):
        add_rect(s7, cx, cy, 6.00, 2.26, fill=CARD_BG, border=BORDER, border_pt=1.0, rounded=True)
        add_rect(s7, cx, cy, 6.00, 0.46, fill=cacc)
        add_textbox(s7, cx + 0.18, cy + 0.05, 4.55, 0.36, text=ctitle, size=13.5, bold=True, color=WHITE, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0)
        add_rect(s7, cx + 4.86, cy + 0.09, 0.98, 0.28, fill=WHITE, rounded=True)
        add_textbox(s7, cx + 4.86, cy + 0.09, 0.98, 0.28, text=ctag, size=9.5, bold=True, color=cacc, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0)
        add_bullets(s7, cx + 0.20, cy + 0.62, 5.60, 1.50, citems, size=13.0, space_after=11, bullet_color=cacc)

    add_rect(s7, 0.55, 6.46, 12.23, 0.46, fill=DEEP_NAVY, rounded=True)
    add_textbox(
        s7, 0.70, 6.46, 11.93, 0.46,
        text="42 Web Pages  |  23 Android Screens  |  37 APIs  |  47 DB Tables",
        size=12.0, bold=True, color=CYAN_TEXT, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE,
    )

    # =========================================================================
    # SLIDE 8: MAIN DEMO FLOW (F1 -> F4)
    # =========================================================================
    s8 = prs.slides.add_slide(blank)
    add_header_footer(
        s8, 8, TOTAL,
        "08  DEMO FLOW",
        "Main Demo Flow (F1 → F4)",
        "End-to-End Defense Walkthrough",
    )
    flow_steps = [
        ("1", "F1 • Setup", "Guest / School", NAVY, [
            "VNPAY checkout",
            "Monthly AI quota",
            "Import school roster",
        ]),
        ("2", "F2 • Author", "Teacher", TEAL, [
            "Text or photo OCR",
            "Clarification chips",
            "RK4 & trust badge",
        ]),
        ("3", "F3 • Teach", "Teacher + Student", GREEN, [
            "Assign POE task",
            "Predict & simulate",
            "Android & grading",
        ]),
        ("4", "F4 • Publish", "HOD + Reviewer", PURPLE, [
            "HOD physics check",
            "Public moderation",
            "5 export formats",
        ]),
    ]
    fw, fg = 2.82, 0.31
    fx0, fy0 = 0.55, 1.66
    for idx, (fnum, ftitle, factor, facc, fpts) in enumerate(flow_steps):
        fx = fx0 + idx * (fw + fg)
        add_rect(s8, fx, fy0, fw, 4.45, fill=CARD_BG, border=facc, border_pt=1.4, rounded=True)
        add_rect(s8, fx, fy0, fw, 0.96, fill=facc)
        c_shp = s8.shapes.add_shape(MSO_SHAPE.OVAL, Inches(fx + 0.14), Inches(fy0 + 0.24), Inches(0.44), Inches(0.44))
        c_shp.fill.solid()
        c_shp.fill.fore_color.rgb = WHITE
        c_shp.line.fill.background()
        tfc = c_shp.text_frame
        tfc.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_c = tfc.paragraphs[0]
        p_c.alignment = PP_ALIGN.CENTER
        style_run(p_c, fnum, size=14, bold=True, color=facc)

        add_textbox(s8, fx + 0.66, fy0 + 0.16, fw - 0.76, 0.36, text=ftitle, size=12.5, bold=True, color=WHITE, margin_lr=0.0, margin_tb=0.0)
        add_textbox(s8, fx + 0.66, fy0 + 0.54, fw - 0.76, 0.30, text=factor, size=10.5, italic=True, color=CYAN_TEXT if facc == NAVY else WHITE, margin_lr=0.0, margin_tb=0.0)
        add_bullets(s8, fx + 0.18, fy0 + 1.24, fw - 0.36, 2.95, fpts, size=12.0, space_after=16, line_spacing=1.22, bullet_color=facc)

        if idx < 3:
            arr = s8.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(fx + fw + 0.04), Inches(fy0 + 2.10), Inches(0.23), Inches(0.32))
            arr.fill.solid()
            arr.fill.fore_color.rgb = TEAL
            arr.line.fill.background()

    add_rect(s8, 0.55, 6.32, 12.23, 0.52, fill=AMBER_LIGHT, border=AMBER, border_pt=1.0, rounded=True)
    add_textbox(
        s8, 0.70, 6.32, 11.93, 0.52,
        text="Mapped to UML Class (CD-01..04), Sequence (SD-01..08) & State (SMD-01..04).",
        size=11.0, bold=True, color=RGBColor(0x92, 0x40, 0x0E), align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE,
    )

    # =========================================================================
    # SLIDE 9: DEMO F1 & F2
    # =========================================================================
    s9 = prs.slides.add_slide(blank)
    add_header_footer(
        s9, 9, TOTAL,
        "09  •  DEMO (F1 & F2)",
        "Demo: Billing (F1) & Studio (F2)",
        "Live Web Screens",
    )
    add_rect(s9, 0.55, 1.56, 5.95, 5.34, fill=CARD_BG, border=NAVY, border_pt=1.2, rounded=True)
    add_rect(s9, 0.55, 1.56, 5.95, 0.44, fill=NAVY)
    add_textbox(s9, 0.72, 1.60, 5.60, 0.36, text="Stage 1 (F1): School Billing & Quota", size=13.0, bold=True, color=WHITE, valign=MSO_ANCHOR.MIDDLE)
    add_framed_image(s9, WEB / "24_school_billing.png", 0.72, 2.10, 5.61, 3.85, caption="Web: /school/billing")
    add_bullets(
        s9, 0.78, 6.06, 5.50, 0.75,
        [
            "VNPAY checkout & history",
            "Monthly AI quota & alerts",
        ],
        size=12.0, space_after=6, bullet_color=NAVY,
    )

    add_rect(s9, 6.83, 1.56, 5.95, 5.34, fill=CARD_BG, border=TEAL, border_pt=1.2, rounded=True)
    add_rect(s9, 6.83, 1.56, 5.95, 0.44, fill=TEAL)
    add_textbox(s9, 7.00, 1.60, 5.60, 0.36, text="Stage 2 (F2): Problem Studio", size=13.0, bold=True, color=WHITE, valign=MSO_ANCHOR.MIDDLE)
    add_framed_image(s9, WEB / "07_problem_studio.png", 7.00, 2.10, 5.61, 3.85, caption="Web: /workspace")
    add_bullets(
        s9, 7.06, 6.06, 5.50, 0.75,
        [
            "Text / photo OCR + chips",
            "Live RK4 & trust badge",
        ],
        size=12.0, space_after=6, bullet_color=TEAL,
    )

    # =========================================================================
    # SLIDE 10: DEMO F3 (CLASSROOM POE & ANDROID)
    # =========================================================================
    s10 = prs.slides.add_slide(blank)
    add_header_footer(
        s10, 10, TOTAL,
        "10  •  DEMO (F3)",
        "Demo: Classroom & Android (F3)",
        "Web Practice & Offline Mobile App",
    )
    add_rect(s10, 0.55, 1.56, 6.20, 5.34, fill=CARD_BG, border=GREEN, border_pt=1.2, rounded=True)
    add_rect(s10, 0.55, 1.56, 6.20, 0.44, fill=GREEN)
    add_textbox(s10, 0.72, 1.60, 5.85, 0.36, text="Web Classroom", size=13.0, bold=True, color=WHITE, valign=MSO_ANCHOR.MIDDLE)
    add_framed_image(s10, WEB / "17_student_assignments.png", 0.72, 2.10, 5.86, 3.85, caption="Web: /student/assignments")
    add_bullets(
        s10, 0.78, 6.06, 5.75, 0.75,
        [
            "Unique values per student",
            "POE lock, deadlines & grading",
        ],
        size=12.0, space_after=6, bullet_color=GREEN,
    )

    add_rect(s10, 6.98, 1.56, 5.80, 5.34, fill=CARD_BG, border=NAVY, border_pt=1.2, rounded=True)
    add_rect(s10, 6.98, 1.56, 5.80, 0.44, fill=NAVY)
    add_textbox(s10, 7.15, 1.60, 5.45, 0.36, text="Android App (All 6 Roles)", size=13.0, bold=True, color=WHITE, valign=MSO_ANCHOR.MIDDLE)
    add_framed_image(s10, MOB / "M04_student_simulation_player.png", 7.15, 2.08, 2.65, 3.90, caption="M04: Offline Player")
    add_framed_image(s10, MOB / "M08_teacher_assignments.png", 9.96, 2.08, 2.65, 3.90, caption="M08: Teacher Console")
    add_bullets(
        s10, 7.20, 6.06, 5.40, 0.75,
        [
            "Offline 60 FPS WebView player",
            "Full support for all 6 roles",
        ],
        size=12.0, space_after=6, bullet_color=NAVY,
    )

    # =========================================================================
    # SLIDE 11: DEMO F4 (REVIEW & EXPORTS)
    # =========================================================================
    s11 = prs.slides.add_slide(blank)
    add_header_footer(
        s11, 11, TOTAL,
        "11  •  DEMO (F4)",
        "Demo: Review & Exports (F4)",
        "HOD Physics Check vs. Public Moderation",
    )
    add_framed_image(
        s11, WEB / "15_department_hod.png",
        0.55, 1.56, 6.00, 3.88,
        caption="Tier 1 • HOD Physics Review (/department)",
        border=TEAL,
    )
    add_framed_image(
        s11, WEB / "27_reviewer_moderation.png",
        6.78, 1.56, 6.00, 3.88,
        caption="Tier 2 • Public Moderation (/reviewer/moderation)",
        border=PURPLE,
    )

    bot_cards = [
        ("Two-Tier Review", TEAL, ["HOD checks physics; Reviewer checks rules."]),
        ("Complaints", AMBER, ["Snapshot reports log Law Gaps."]),
        ("5 Export Formats", GREEN, ["JSON, CSV, PDF, Offline HTML & Slides."]),
    ]
    bw, bg = 3.92, 0.235
    for idx, (btitle, bacc, bpts) in enumerate(bot_cards):
        bx = 0.55 + idx * (bw + bg)
        add_rect(s11, bx, 5.60, bw, 1.28, fill=CARD_BG, border=bacc, border_pt=1.1, rounded=True)
        add_rect(s11, bx, 5.60, bw, 0.36, fill=bacc)
        add_textbox(s11, bx + 0.14, 5.63, bw - 0.28, 0.30, text=btitle, size=11.5, bold=True, color=WHITE, valign=MSO_ANCHOR.MIDDLE, margin_lr=0.0, margin_tb=0.0)
        add_bullets(s11, bx + 0.14, 6.06, bw - 0.28, 0.72, bpts, size=11.0, space_after=4, bullet_color=bacc)

    # =========================================================================
    # SLIDE 12: LIVE PRODUCT DEMO
    # =========================================================================
    s12 = prs.slides.add_slide(blank)
    add_rect(s12, 0, 0, 13.333, 7.5, fill=DEEP_NAVY)
    add_rect(s12, 0, 0, 13.333, 0.10, fill=TEAL)
    add_rect(s12, 5.55, 0.85, 2.23, 0.36, fill=TEAL, rounded=True)
    add_textbox(s12, 5.55, 0.85, 2.23, 0.36, text="LIVE DEMO", size=11.0, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
    add_textbox(s12, 0.80, 1.38, 11.73, 0.72, text="Live Product Demo", size=42, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    add_textbox(s12, 1.20, 2.15, 10.93, 0.45, text="Web Portal  •  Android App  •  Database", size=16.0, color=CYAN_TEXT, align=PP_ALIGN.CENTER)

    demo_cols = [
        ("1. Web Portal", TEAL, [
            "Billing & AI quota",
            "Studio & RK4 check",
            "POE, HOD & Reviewer",
        ]),
        ("2. Android App", GREEN, [
            "Student offline lab",
            "Teacher class & CSV",
            "All 6 user roles",
        ]),
        ("3. System Check", AMBER, [
            "47 DB tables & RLS",
            "255/255 tests pass",
            "PDF & HTML export",
        ]),
    ]
    dw, dg = 3.76, 0.35
    for idx, (dtitle, dacc, dpts) in enumerate(demo_cols):
        dx = 0.67 + idx * (dw + dg)
        add_rect(s12, dx, 3.00, dw, 3.30, fill=NAVY, border=dacc, border_pt=1.5, rounded=True)
        add_rect(s12, dx, 3.00, dw, 0.56, fill=dacc)
        add_textbox(s12, dx + 0.16, 3.05, dw - 0.32, 0.46, text=dtitle, size=14.0, bold=True, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_bullets(s12, dx + 0.24, 3.84, dw - 0.48, 2.20, dpts, size=13.0, space_after=16, line_spacing=1.25, bullet_color=CYAN_TEXT, text_color=WHITE, lead_color=CYAN_TEXT)

    add_textbox(s12, 0.55, 7.05, 12.23, 0.30, text="PhysLive FA26SE309  |  12/13", size=9.5, color=CYAN_TEXT, align=PP_ALIGN.CENTER)

    # =========================================================================
    # SLIDE 13: THANK YOU & Q&A
    # =========================================================================
    s13 = prs.slides.add_slide(blank)
    add_rect(s13, 0, 0, 13.333, 7.5, fill=DEEP_NAVY)
    add_rect(s13, 0, 6.85, 13.333, 0.65, fill=NAVY)
    add_rect(s13, 0, 6.80, 13.333, 0.05, fill=TEAL)

    add_rect(s13, 5.42, 0.90, 2.50, 0.88, fill=WHITE, rounded=True)
    s13.shapes.add_picture(str(fpt_logo), Inches(5.55), Inches(0.98), width=Inches(2.24))

    add_textbox(s13, 1.00, 2.20, 11.33, 0.95, text="Thank You for Listening", size=46, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    add_textbox(s13, 1.00, 3.22, 11.33, 0.60, text="Questions & Discussion", size=24, bold=True, color=CYAN_TEXT, align=PP_ALIGN.CENTER)

    add_rect(s13, 2.55, 4.18, 8.23, 1.88, fill=NAVY, border=TEAL, border_pt=1.2, rounded=True)
    add_textbox(
        s13, 2.80, 4.30, 7.73, 1.64,
        text=(
            "PhysLive (FA26SE309)  |  Group GFA26SE173\n"
            "Supervisor: ThS. Nguyễn Tấn Phúc\n"
            "Nguyễn Hoàng Bảo Việt • Trần Bảo Minh • Nguyễn Thế Hùng • Võ Trần Tuấn Kiệt\n"
            "FPT University HCMC  •  December 2026"
        ),
        size=12.5, color=WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE, line_spacing=1.36,
    )
    add_textbox(s13, 0.55, 6.96, 12.23, 0.40, text="PhysLive FA26SE309  |  13/13", size=9.5, color=CYAN_TEXT, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    # Save & Audit
    OUT_PPTX.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(OUT_PPTX))

    all_texts = []
    non_arial = 0
    total_pics = 0
    for slide in prs.slides:
        for shp in slide.shapes:
            if shp.shape_type == 13:
                total_pics += 1
            if shp.has_text_frame:
                for p in shp.text_frame.paragraphs:
                    all_texts.append(p.text)
                    for r in p.runs:
                        if r.font.name and r.font.name != "Arial":
                            non_arial += 1
            if shp.has_table:
                for row in shp.table.rows:
                    for cell in row.cells:
                        all_texts.append(cell.text)
                        for p in cell.text_frame.paragraphs:
                            for r in p.runs:
                                if r.font.name and r.font.name != "Arial":
                                    non_arial += 1

    full_txt = "\n".join(all_texts)
    forb = [t for t in FORBIDDEN if re.search(r"\b" + re.escape(t) + r"\b", full_txt, flags=re.IGNORECASE)]
    ph = re.findall(r"\[(?:TBD|TODO|Names|Academic Supervisor|INSERT)[^\]]*\]", full_txt, flags=re.IGNORECASE)
    print(f"BUILT_PPTX_OK -> {OUT_PPTX} ({OUT_PPTX.stat().st_size:,} B)")
    print(f"AUDIT: slides={len(prs.slides)}, pictures={total_pics}, words={len(full_txt.split())}, non_arial={non_arial}, forbidden={forb}, placeholders={ph}")
    assert len(prs.slides) == 13 and non_arial == 0 and not forb and not ph


if __name__ == "__main__":
    build()
