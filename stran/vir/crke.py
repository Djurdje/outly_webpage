# Velike besede v pisavi Quickie -> poti SVG v crke.json (enake v vseh brskalnikih, vidne takoj, raztegljive).
# Rabi se samo ob NOVI veliki besedi na domaci strani; zgradi.mjs pove, katera manjka.
#   pip install fonttools brotli uharfbuzz
#   python3 stran/vir/crke.py "NOVA BESEDA" ["DRUGA" ...]
import io, json, pathlib, sys
import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

tu = pathlib.Path(__file__).resolve().parent
pisava = TTFont(tu.parent / "pisave" / "quickie.woff2")
pisava.flavor = None
surova = io.BytesIO(); pisava.save(surova)
znaki, hbf = pisava.getGlyphSet(), hb.Font(hb.Face(surova.getvalue()))
datoteka = tu / "crke.json"
vse = json.loads(datoteka.read_text("utf8")) if datoteka.exists() else {}

for beseda in (b.upper() for b in sys.argv[1:]):
    buf = hb.Buffer(); buf.add_str(beseda); buf.guess_segment_properties()
    hb.shape(hbf, buf, {"kern": True, "liga": False})
    x, pero, meje = 0, SVGPathPen(znaki, ntos=lambda v: str(round(v))), BoundsPen(znaki)
    for i, q in zip(buf.glyph_infos, buf.glyph_positions):
        ime = pisava.getGlyphName(i.codepoint)
        if ime == ".notdef": sys.exit("Pisava Quickie nima znaka v: " + beseda)
        lega = (1, 0, 0, -1, x + q.x_offset, 700 - q.y_offset)
        znaki[ime].draw(TransformPen(pero, lega)); znaki[ime].draw(TransformPen(meje, lega)); x += q.x_advance
    vse[beseda] = {"d": pero.getCommands(), "b": [round(v) for v in meje.bounds]}
    print(beseda, vse[beseda]["b"])

datoteka.write_text("{\n" + ",\n".join(json.dumps(k, ensure_ascii=False) + ": " + json.dumps(vse[k], separators=(",", ":")) for k in sorted(vse)) + "\n}\n", "utf8")
