"""Builds test/sample-set.pdf: a small drawing set with title blocks, detail
callout bubbles, a detail title, an equipment schedule and a spec section.
Run: python3 test/make-sample.py"""
import os
from reportlab.pdfgen import canvas
from reportlab.lib.colors import black, HexColor

W, H = 36 * 72, 24 * 72  # ARCH D landscape
OUT = os.path.join(os.path.dirname(__file__), 'sample-set.pdf')
c = canvas.Canvas(OUT, pagesize=(W, H))


def title_block(num, title):
    c.setLineWidth(2)
    c.rect(36, 36, W - 72, H - 72)
    c.rect(W - 360, 36, 324, H - 72)
    c.setFont('Helvetica-Bold', 14)
    c.drawString(W - 340, H - 80, 'ALLISTON APARTMENTS')
    c.setFont('Helvetica', 9)
    c.drawString(W - 340, 230, 'SHEET TITLE')
    c.setFont('Helvetica-Bold', 16)
    c.drawString(W - 340, 205, title)
    c.setFont('Helvetica', 9)
    c.drawString(W - 340, 150, 'SHEET NO.')
    c.setFont('Helvetica-Bold', 40)
    c.drawString(W - 340, 95, num)


def bubble(x, y, detail, sheet, r=22):
    """Split callout bubble: detail number on top, sheet number below."""
    c.setLineWidth(1.2)
    c.circle(x, y, r)
    c.line(x - r, y, x + r, y)
    c.setFont('Helvetica-Bold', 12)
    c.drawCentredString(x, y + 5, detail)
    c.setFont('Helvetica', 9)
    c.drawCentredString(x, y - 13, sheet)


def detail_title(x, y, detail, sheet, name, scale):
    bubble(x, y, detail, sheet, r=28)
    c.setFont('Helvetica-Bold', 16)
    c.drawString(x + 40, y + 2, name)
    c.setFont('Helvetica', 10)
    c.drawString(x + 40, y - 14, 'SCALE: ' + scale)


def tag(x, y, text):
    c.setLineWidth(1)
    c.roundRect(x - 26, y - 8, 52, 20, 4)
    c.setFont('Helvetica', 10)
    c.drawCentredString(x, y - 1, text)


# 1. G001 cover with a drawing list
title_block('G001', 'COVER SHEET')
c.setFont('Helvetica-Bold', 48)
c.drawString(200, H - 300, 'ALLISTON APARTMENTS')
c.setFont('Helvetica-Bold', 14)
c.drawString(200, H - 420, 'DRAWING LIST')
c.setFont('Helvetica', 12)
for i, (n, t) in enumerate([('A101', 'GROUND FLOOR PLAN'), ('A301', 'WALL SECTIONS'), ('A501', 'DETAILS'),
                            ('M601', 'MECHANICAL SCHEDULES')]):
    c.drawString(200, H - 450 - i * 20, n)
    c.drawString(280, H - 450 - i * 20, t)
c.showPage()

# 2. A101 plan with callouts, a tag and a spec note
title_block('A101', 'GROUND FLOOR PLAN')
c.setLineWidth(6)
c.rect(300, 400, 1500, 900)
bubble(700, 1000, '3', 'A301')
bubble(1200, 700, '5', 'A501')
bubble(1500, 1150, '2', 'A301')
tag(900, 600, 'AHU-1')
tag(1100, 500, 'EF-2')
c.setFont('Helvetica', 10)
c.drawString(320, 360, '1. INSULATE EXTERIOR WALLS PER SPEC 07 21 00. SEE A501 FOR TYPICAL DETAILS.')
c.setFont('Helvetica-Bold', 16)
c.drawString(300, 330, 'GROUND FLOOR PLAN')
c.showPage()

# 3. A301 sections with detail titles 2 and 3
title_block('A301', 'WALL SECTIONS')
c.setLineWidth(3)
c.rect(300, 900, 500, 600)
c.rect(1100, 900, 500, 600)
detail_title(330, 840, '3', 'A301', 'TYPICAL WALL SECTION', '1:20')
detail_title(1130, 840, '2', 'A301', 'PARAPET SECTION', '1:20')
bubble(700, 1200, '5', 'A501')  # a callout on the same sheet to another sheet
c.showPage()

# 4. A501 details with detail title 5
title_block('A501', 'DETAILS')
c.rect(300, 900, 500, 600)
detail_title(330, 840, '5', 'A501', 'FOUNDATION DETAIL', '1:10')
c.showPage()

# 5. M601 schedule
title_block('M601', 'MECHANICAL SCHEDULES')
c.setFont('Helvetica-Bold', 16)
c.drawString(200, H - 200, 'MECHANICAL EQUIPMENT SCHEDULE')
c.setFont('Helvetica-Bold', 11)
for j, h in enumerate(['TAG', 'DESCRIPTION', 'CFM', 'LOCATION']):
    c.drawString(200 + j * 180, H - 240, h)
c.setFont('Helvetica', 11)
for i, row in enumerate([('AHU-1', 'AIR HANDLING UNIT', '4500', 'ROOF'), ('EF-2', 'EXHAUST FAN', '600', 'ROOF')]):
    for j, v in enumerate(row):
        c.drawString(200 + j * 180, H - 265 - i * 20, v)
c.showPage()

# 6. Spec section (letter size, no title block)
c.setPageSize((612, 792))
c.setFont('Helvetica-Bold', 14)
c.drawString(72, 720, 'SECTION 07 21 00 - THERMAL INSULATION')
c.setFont('Helvetica', 10)
c.drawString(72, 690, 'PART 1 GENERAL')
c.drawString(72, 672, '1.1 SUMMARY: Board insulation at exterior walls.')
c.showPage()
c.save()
print(OUT)
