"""Generates fictional sample 'legacy design software' PDFs for the Design & Costing demo.

The layout imitates the EJMA analysis report produced by Shivam Cast's existing design software
(header block, BELLOWS / COLLAR PROPERTIES, ANALYSIS CONDITION, STRESS LEVELS, BELLOWS CONSTANTS).
All values are FICTIONAL demo data.

  sample-legacy-design-text.pdf    – PDF with a real text layer (native extraction path)
  sample-legacy-design-scanned.pdf – image-only PDF (forces the OCR path)
Run:  python3 samples/make_samples.py
"""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))


def report(v):
    L = []
    L.append(('h', 'EJ ANALYSIS REPORT  -  EJAnalysis v8.0 EJMA'))
    L.append(('2', f"Customer   {v['customer']}", f"Date   {v['date']}"))
    L.append(('2', 'Refer   -', f"Job/Quote   {v['job']}"))
    L.append(('2', 'Tag   -', 'Item No   0'))
    L.append(('2', 'Version   EJAnalysis v8.0 EJMA', f"Designed by   {v['by']}"))
    L.append(('2', 'Rev   0', f"Design No   {v['design_no']}"))
    L.append(('c', f"Expansion Joint Type   {v['type']}"))
    L.append(('c', f"Analysis Condition   {v['code']}"))
    L.append(('h', 'BELLOWS PROPERTIES'))
    L.append(('2', f"Bellows Material   {v['bmat']}", f"Height of convolution   {v['depth']:.2f} mm"))
    L.append(('2', f"Inside Diameter   {v['id']:.3f} mm", f"Pitch of convolution   {v['pitch']:.2f} mm"))
    L.append(('2', f"Outside Diameter   {v['od']:.3f} mm", f"Bellows Convoluted Length   {v['conv_len']:.3f} mm"))
    L.append(('2', f"Nominal Thickness   {v['thk']:.3f} mm", 'Design Stress   1,407.19 kg/sq.cm'))
    L.append(('2', f"Number of Convolutions   {v['conv']}", 'Mod. of Elasticity   19,76,762 kg/sq.cm'))
    L.append(('2', f"Number of Plies   {v['ply']}", 'Weld Joint Efficiency   100%'))
    L.append(('h', 'COLLAR PROPERTIES'))
    L.append(('2', f"Collar Material   {v['cmat']}", 'ROOT RING PROPERTIES  Material  N/A'))
    L.append(('2', f"Thickness   {v['cthk']:.3f} mm", 'Cross-Sectional Area   0.00 sq.mm'))
    L.append(('2', f"Width   {v['cwid']:.3f} mm", 'Weld Joint Efficiency   100%'))
    L.append(('h', 'ANALYSIS CONDITION'))
    L.append(('2', f"Design Pressure   {v['press']:.3f} kg/sq.cm", f"Design Temperature   {v['temp']} degree C"))
    L.append(('2', f"Compression Design   {v['comp']:.2f} mm", 'Pre-Extension   0.00 mm'))
    L.append(('2', f"Extension Design   {v['ext']:.2f} mm", 'Pre-Compression   0.00 mm'))
    L.append(('2', f"Lateral Resultant   {v['lat']:.2f} mm", 'Lateral Preset   0.00 mm'))
    L.append(('2', f"Angular Design   {v['ang']:.2f} degree", 'Angular Preset   0.000'))
    L.append(('h', 'STRESS LEVELS                                           STRESSES      ALLOWABLE'))
    for name, code, s1, a in v['stresses']:
        L.append(('l', f"{name} ({code})   {s1}   {a}"))
    L.append(('l', f"EJMA Cycle Life   {v['cycles']} cycles   7,000 cycles"))
    L.append(('h', 'BELLOWS CONSTANTS'))
    L.append(('l', f"Axial Spring Rate   {v['k']} kg/mm"))
    L.append(('l', f"Bellows Effective Area   {v['area']} sq.mm"))
    L.append(('l', 'Limiting Design Pressure based on column instability (Psc)   10.86 kg/sq.cm'))
    return L


def text_pdf(path, lines):
    def esc(s):
        return s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
    ops = ['BT', '/F1 9 Tf']
    y = 800
    for row in lines:
        kind = row[0]
        if kind == 'h':
            y -= 8
            ops += ['/F2 10 Tf', f'1 0 0 1 40 {y} Tm', f'({esc(row[1])}) Tj', '/F1 9 Tf']
        elif kind == '2':
            ops += [f'1 0 0 1 40 {y} Tm', f'({esc(row[1])}) Tj', 'T*', f'1 0 0 1 320 {y} Tm', f'({esc(row[2])}) Tj']
        elif kind == 'c':
            ops += [f'1 0 0 1 180 {y} Tm', f'({esc(row[1])}) Tj']
        else:
            ops += [f'1 0 0 1 40 {y} Tm', f'({esc(row[1])}) Tj']
        ops.append('T*')
        y -= 15
    ops.append('ET')
    content = '\n'.join(ops)
    objs = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
        f'<< /Length {len(content)} >>\nstream\n{content}\nendstream',
    ]
    out = '%PDF-1.4\n'
    offs = []
    for i, o in enumerate(objs):
        offs.append(len(out))
        out += f'{i + 1} 0 obj\n{o}\nendobj\n'
    x = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n' + '\n'.join(f'{o:010d} 00000 n ' for o in offs)
    out += f'\ntrailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF'
    open(path, 'wb').write(out.encode('latin-1'))


def scanned_pdf(path, lines):
    W, H = 1654, 2339  # A4 @ 200 dpi
    img = Image.new('L', (W, H), 255)
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 26)
    fb = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 28)
    y = 140
    for row in lines:
        kind = row[0]
        if kind == 'h':
            y += 18
            d.text((110, y), row[1], font=fb, fill=0)
        elif kind == '2':
            d.text((110, y), row[1], font=f, fill=0)
            d.text((880, y), row[2], font=f, fill=0)
        elif kind == 'c':
            d.text((500, y), row[1], font=f, fill=0)
        else:
            d.text((110, y), row[1], font=f, fill=0)
        y += 44
    img = img.rotate(0.4, fillcolor=255).filter(ImageFilter.GaussianBlur(0.6))  # look like a scan
    img.convert('RGB').save(path, 'PDF', resolution=200)


STRESS = [
    ('Tangent Circumferential Membrane Stress due to Pressure', 'S1', '157 kg/sq.cm', '1,407 kg/sq.cm'),
    ('Bellows Circumferential Membrane Stress due to Pressure', 'S2', '158 kg/sq.cm', '1,407 kg/sq.cm'),
    ('Bellows Meridional Bending Stress due to Pressure', 'S4', '1,679 kg/sq.cm', 'N/A'),
    ('Total Stress Range', 'St', '6,246 kg/sq.cm', 'N/A'),
]

sample_text = dict(customer='Vindhya Thermal Power Ltd', date='26-11-2026', job='Q-26-1187', by='Design Engineer (demo)', design_no='A1204',
                   type='(s) Single', code='EJMA 10th EDITION', bmat='SA240 TP316', depth=18, pitch=18, id=279, od=315, conv_len=54, thk=0.8, conv=3, ply=2,
                   cmat='SA240 TP304/316', cthk=3, cwid=15, press=3.5, temp=400, comp=6, ext=0, lat=0, ang=0, stresses=STRESS, cycles='7,420', k='41.20', area='69,120')
sample_scan = dict(customer='Kutch Refinery Projects Pvt Ltd', date='27-11-2026', job='Q-26-1191', by='Design Engineer (demo)', design_no='A1209',
                   type='(u) Universal', code='EJMA 10th EDITION', bmat='SA240 TP321', depth=35, pitch=28, id=457, od=527, conv_len=224, thk=1.0, conv=8, ply=2,
                   cmat='SA240 TP321', cthk=3, cwid=25, press=21.0, temp=350, comp=28, ext=0, lat=12, ang=0, stresses=STRESS, cycles='9,840', k='96.40', area='1,89,450')

text_pdf(os.path.join(HERE, 'sample-legacy-design-text.pdf'), report(sample_text))
scanned_pdf(os.path.join(HERE, 'sample-legacy-design-scanned.pdf'), report(sample_scan))
print('ok')


# ---------------------------------------------------------------------------
# Faithful replica of the REAL legacy report layout (EJAnalysis v8.0 EJMA, job 14093) as shared by Shivam Cast.
# Labels are right-aligned against a value column, stress lines use dotted leaders and (S1)…(S6) codes, and
# cells the software cannot compute print as #VALUE! / #DIV/0! – exactly like the original.
# ---------------------------------------------------------------------------
REAL = {
    'head_l': [('Customer:', 'Shivam Cast Products'), ('Refer:', '-'), ('Tag:', '-'), ('Version:', 'EJAnalysis v8.0 EJMA'), ('Rev:', '0')],
    'head_r': [('Date:', '03.02.2025'), ('Job/Quote:', '14093'), ('Item No:', '0'), ('Designed by:', 'Ashit Shah'), ('Page:', '1 of 1'), ('Design No:', 'A0071'), ('Analysis:', '')],
    'center': ['Expansion Joint Type:   (s)  Single', 'Analysis Condition:   EJMA 10th EDITION'],
    'sections': [
        ('BELLOWS PROPERTIES', [('Bellows Material', 'A240 tp 321'), ('Inside Diameter', '610.000 mm'), ('Outside Diameter', '673.000 mm'), ('Nominal Thickness', '0.500 mm'), ('Number of Convolutions', '6'), ('Number of Plies', '1')],
         [('Height of convolution', '31.50 mm'), ('Pitch of convolution', '16.67 mm'), ('Bellows Convoluted Length', '100.020 mm'), ('Design Stress', '1,407.19 kg/sq.cm'), ('Mod. of Elasticity', '19,76,762 kg/sq.cm'), ('Weld Joint Efficiency', '100%'), ('Universal Live Length', '0.000 mm')]),
        ('COLLAR PROPERTIES', [('Collar Material', 'A240 tp 321'), ('Thickness', '1.500 mm'), ('Width', '25.000 mm'), ('Weld Joint Efficiency', '100%'), ('Design Stress', '1,407 kg/sq.cm'), ('Modulus of Elasticity', '19,76,702 kg/sq.cm')],
         [('ROOT RING PROPERTIES', None), ('Material', 'N/A'), ('Cross-Sectional Area', '0.00 sq.mm'), ('Weld Joint Efficiency', '100%'), ('Design Stress', '#VALUE!'), ('Modulus of Elasticity', '#VALUE!')]),
        ('ANALYSIS CONDITION', [('Design Pressure', '1.033 kg/sq.cm'), ('MOVEMENTS', '(Combined)'), ('Compression Design', '35.00 mm'), ('Extension Design', '0.00 mm'), ('Lateral Resultant', '0.00 mm'), ('Angular Design', '0.00 degree'), ('Torsion', '0.000')],
         [('Design Temperature', '50 degree C'), ('', ''), ('Pre-Extension', '0.00 mm'), ('Pre-Compression', '0.00 mm'), ('Lateral Preset', '0.00 mm'), ('Angular Preset', '0.000')]),
    ],
    'stresses': [
        ('Tangent Circumferential Membrane Stress due to Pressure', '(S1)', '157 kg/sq.cm', '1,407 kg/sq.cm'),
        ('Collar Circumferential Membrane Stress due to Pressure', "(S1')", '158 kg/sq.cm', '1,407 kg/sq.cm'),
        ('', "(S1'')", '0 kg/sq.cm', 'N/A'),
        ('Bellows Circumferential Membrane Stress due to Pressure', '(S2)', '158 kg/sq.cm', '1,407 kg/sq.cm'),
        ('', "(S2')", '0 kg/sq.cm', '#VALUE!'),
        ('Bellows Meridional Membrane Stress due to Pressure', '(S3)', '33 kg/sq.cm', 'N/A'),
        ('Bellows Meridional Bending Stress due to Pressure', '(S4)', '1,679 kg/sq.cm', 'N/A'),
        ('Combined Meridional Membrane and Bending Stress due to Pressure', '(S3+S4)', '1,711 kg/sq.cm', '4,222 kg/sq.cm'),
        ('Combined Meridional Membrane and Bending Stress due to Pressure (Creep Range)', '(S3+S4)/1.25', '1,376 kg/sq.cm', 'N/A'),
        ('Bellows Meridional Membrane Stress due to Deflection', '(S5)', '33 kg/sq.cm', 'N/A'),
        ('Bellows Meridional Bending Stress due to Deflection', '(S6)', '1,015 kg/sq.cm', 'N/A'),
        ('Total Stress Range', '(St)', '6,246 kg/sq.cm', 'N/A'),
        ('EJMA Cycle Life', '(Nc)', '98,182 cycles', '7,000 cycles'),
        ('Equivalent axial movement per convolution', '(e)', '5.8336 mm', '7.84 mm'),
        ('Thinning thickness due to forming', '(tp)', '0.4879 mm', ''),
    ],
    'constants': [('Axial Spring Rate, Kg/mm', '6.70'), ('Lateral Spring Rate, Kg/mm', '#DIV/0!'), ('Angular Spring Rate, Kg-m/deg', '#DIV/0!'), ('Torsional Spring Rate, Kg-m/deg', '27,583'),
                  ('Bellows Effective Area, sq.mm', '3,23,209'), ('Bellows maximum design pressure based upon squirm, kg/sq.cm', '2.53'),
                  ('Limiting Design Pressure based on column instability (Psc), kg/sq.cm', '10.86'), ('Limiting Design Pressure based on inplane instability (Psi), kg/sq.cm', '2.53')],
}


def real_runs():
    """Yields (x, y, text, bold, size) runs in PDF points (A4 595x842), top-down."""
    R = []
    cw = lambda t, sz: len(t) * sz * 0.48  # approx Helvetica width
    y = 780
    for (l, v), (rl, rv) in zip(REAL['head_l'] + [('', '')] * 2, REAL['head_r']):
        if l: R += [(40, y, l, True, 8), (110, y, v, False, 8)]
        R += [(360, y, rl, True, 8), (430, y, rv, False, 8)]
        y -= 11
    for c in REAL['center']:
        R.append((180, y, c, True, 8.5)); y -= 12
    y -= 14
    for title, left, right in REAL['sections']:
        R.append((40, y, title, True, 8.5)); y -= 11
        for i in range(max(len(left), len(right))):
            if i < len(left) and left[i][0]:
                l, v = left[i]
                R.append((190 - cw(l, 7.5), y, l, l.isupper(), 7.5))
                if v: R.append((205, y, v, False, 7.5))
            if i < len(right):
                l, v = right[i]
                if v is None: R.append((360, y + 11, l, True, 8))
                elif l:
                    R.append((470 - cw(l, 7.5), y, l, False, 7.5)); R.append((485, y, v, False, 7.5))
            y -= 10
    y -= 6
    R += [(40, y, 'STRESS LEVELS', True, 8.5), (440, y, 'STRESSES', True, 8), (510, y, 'ALLOWABLE', True, 8)]; y -= 11
    for name, code, st, al in REAL['stresses']:
        if name: R.append((46, y, name + ' ' + '.' * max(4, 70 - len(name)), False, 7))
        R.append((330, y, code + ' ' + '.' * 10, False, 7)); R.append((440, y, st, False, 7))
        if al: R.append((510, y, al, False, 7))
        y -= 10
    R.append((40, y, 'BELLOWS CONSTANTS', True, 8.5)); y -= 11
    for name, v in REAL['constants']:
        R.append((46, y, name + ' ' + '.' * max(4, 95 - len(name)), False, 7)); R.append((470, y, v, False, 7)); y -= 10
    return R


def real_text_pdf(path):
    def esc(s):
        return s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
    ops = ['BT']
    for x, y, t, b, sz in real_runs():
        ops += [f"/{'F2' if b else 'F1'} {sz} Tf", f'1 0 0 1 {x:.1f} {y:.1f} Tm', f'({esc(t)}) Tj']
    ops.append('ET')
    content = '\n'.join(ops)
    objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
            f'<< /Length {len(content)} >>\nstream\n{content}\nendstream']
    out = '%PDF-1.4\n'; offs = []
    for i, o in enumerate(objs):
        offs.append(len(out)); out += f'{i + 1} 0 obj\n{o}\nendobj\n'
    x = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n' + '\n'.join(f'{o:010d} 00000 n ' for o in offs)
    out += f'\ntrailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF'
    open(path, 'wb').write(out.encode('latin-1'))


def real_scan_pdf(path, dpi=200):
    k = dpi / 72
    W, H = int(595 * k), int(842 * k)
    img = Image.new('L', (W, H), 255)
    d = ImageDraw.Draw(img)
    fonts = {}
    for x, y, t, b, sz in real_runs():
        key = (b, sz)
        if key not in fonts:
            fonts[key] = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf' if b else '/System/Library/Fonts/Supplemental/Arial.ttf', int(sz * k))
        d.text((x * k, (842 - y) * k - sz * k), t, font=fonts[key], fill=0)
    img = img.rotate(0.3, fillcolor=255).filter(ImageFilter.GaussianBlur(0.5))
    img.convert('RGB').save(path, 'PDF', resolution=dpi)


real_text_pdf(os.path.join(HERE, 'legacy-EJA-14093.pdf'))
real_scan_pdf(os.path.join(HERE, 'legacy-EJA-14093-scan.pdf'))
print('real-layout samples ok')
