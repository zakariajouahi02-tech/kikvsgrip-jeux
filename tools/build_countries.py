#!/usr/bin/env python3
"""Builds data/countries.json and copies the flags it needs.

Every figure is compared between two sources before it is marked as usable:
  1. CIA World Factbook, JSON mirror (public domain): github.com/factbook/factbook.json
  2. Wikipedia: "List of countries and dependencies by area" / "... by population"
     (page saved as markdown), and for neighbours the world-countries npm package.
Flag colours are counted in the SVG file, then compared with the CIA flag description.

  python3 tools/build_countries.py --factbook DIR --flagicons DIR --wiki-area F.md \
      --wiki-pop F.md --borders countries.json --colors colors.json
colors.json comes from tools/measure_flag_colors.cjs.
"""
import argparse, glob, html, json, os, re, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
for a in ("factbook", "flagicons", "wiki-area", "wiki-pop", "borders", "colors"):
    ap.add_argument("--" + a, required=True)
ap.add_argument("--date", default="2026-12-23", help="day the sources were read")
A = ap.parse_args()

EXCLUDED = set(json.load(open(ROOT + "/data/excluded.json"))["codes"])
AREA_TOL, POP_TOL = 0.05, 0.10

# Names used in the game when the official flag-icons name is long or unusual.
NAMES = {"us": "United States", "cd": "DR Congo", "cg": "Congo", "ci": "Ivory Coast", "va": "Vatican City",
         "bn": "Brunei", "cv": "Cape Verde", "fm": "Micronesia", "st": "Sao Tome and Principe"}
ALIASES = {"us": ["USA", "America", "US"], "gb": ["UK", "Great Britain", "Britain"], "nl": ["Holland"],
           "cz": ["Czech Republic"], "ci": ["Cote d'Ivoire"], "cd": ["Democratic Republic of the Congo", "DRC"],
           "cg": ["Republic of the Congo", "Congo Brazzaville"], "ae": ["UAE", "Emirates"], "kr": ["Korea"],
           "mm": ["Burma"], "sz": ["Swaziland"], "cv": ["Cabo Verde"], "va": ["Holy See"], "tl": ["East Timor"],
           "mk": ["Macedonia"], "za": ["RSA"], "nz": ["NZ"], "sa": ["KSA"], "cf": ["CAR"], "ba": ["Bosnia"],
           "pg": ["PNG"], "fm": ["Federated States of Micronesia"], "st": ["São Tomé and Príncipe"]}
FACTBOOK = {"bs": "The Bahamas", "bn": "Brunei", "cd": "DRC", "do": "The Dominican", "gm": "The Gambia",
            "va": "Holy See (Vatican City)", "mm": "Burma", "cg": "Congo (Brazzaville)", "us": "United States"}
WIKI = {"cd": "Democratic Republic of the Congo", "cg": "Republic of the Congo", "cz": "Czech Republic",
        "fm": "Federated States of Micronesia", "st": "São Tomé and Príncipe", "bs": "The Bahamas", "gm": "The Gambia"}

# How well known the flag is: 1 = most players know it, 2 = trickier. Everything else is 3.
LEVEL1 = set("ar au at be br cm ca cl co hr dk eg fi fr de gh gr is in id ie it ci jm jp mx ma nl nz ng no pe pl "
             "pt qa sa sn za kr es se ch th tn gb us uy vn dz sg".split())
LEVEL2 = set("al ae am ao bs bd bb bo ba bw bg kh cr cy cz do ec sv ee et fj ge gt ht hn hu jo kz ke kw lv lb ly lt lu "
             "mg my ml mt mu mc mn me np ni mk om pa pg py ph ro rw sk si so lk sd tz tg tt ug uz ye zm zw md az bh".split())
# Flags that are the same or nearly the same once drawn at 4x3.
LOOKALIKES = [("td", "ro"), ("id", "mc"), ("nl", "lu"), ("ie", "ci"), ("ro", "md"), ("au", "nz"), ("sn", "ml"),
              ("ml", "gn"), ("no", "is"), ("sk", "si"), ("ni", "sv"), ("sv", "hn"), ("qa", "bh"), ("ec", "co")]

# Impossible to tell apart on screen: never used in the hidden flag round.
TWINS = [("td", "ro"), ("id", "mc"), ("nl", "lu")]

# Coat of arms or emblem too detailed for a fair colour count, even when both sources agree on a number.
NO_COLOR_COUNT = set("ad ar bi bn bo bt bz cy dm do ec es fj gd gq gt hr ht kh ki li lk md me mt mx mz np nr ni pt py "
                     "si sm sv sz tm ug uy va vu zw lc".split())
# The CIA text skips a colour (UK flag in the corner) or names one that is only in the coat of arms.
COLOR_CHECKED_BY_EYE = {"au": 3, "pe": 2, "fr": 3, "bs": 3}
# Stars, read in the CIA description and checked by eye on the SVG. Only flags with an exact, visible count.
STARS = {"us": 50, "au": 6, "nz": 4, "br": 27, "cl": 1, "pa": 2, "gh": 1, "sn": 1, "cm": 1, "so": 1, "vn": 1, "ma": 1,
         "tn": 1, "dz": 1, "ly": 1, "mr": 1, "sg": 5, "my": 1, "ph": 3, "mm": 1, "jo": 1, "az": 1, "bf": 1, "cd": 1,
         "cf": 1, "dj": 1, "et": 1, "gw": 1, "hn": 5, "lr": 1, "sr": 1, "ss": 1, "st": 2, "tg": 1, "tl": 1, "ws": 5,
         "fm": 4, "kn": 2, "km": 4, "sb": 5, "cv": 10, "gd": 7, "tv": 9, "pg": 5, "uz": 12, "tj": 7, "si": 3, "tm": 5,
         "bi": 3, "nr": 1, "mh": 1, "ao": 1, "mz": 1, "zw": 1}


def text(x):
    return html.unescape(re.sub("<[^>]+>", "", (x or {}).get("text", "") if isinstance(x, dict) else x or ""))


def number(s):
    m = re.search(r"([\d][\d,]*\.?\d*)\s*(million|billion)?", s)
    if not m:
        return None
    v = float(m.group(1).replace(",", "")) * {"million": 1e6, "billion": 1e9}.get(m.group(2), 1)
    return int(round(v)) if v >= 10 else v


def wiki_table(path, col):
    """First plain row of each country (sub-rows are in italics or start with a dash)."""
    out = {}
    for line in open(path, encoding="utf8"):
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in re.sub(r"!\[[^\]]*\]\([^)]*\)", "", line).strip().strip("|").split(" | ")]
        if len(cells) <= col:
            continue
        m = re.match(r"^\[([^\]]+)\]\(", cells[col - 1].lstrip("| "))
        if m and m.group(1) not in out:
            v = number(cells[col])
            if v:
                out[m.group(1)] = v
    return out


def close(a, b, tol):
    return bool(a and b and abs(a - b) <= tol * max(a, b))


def lab(h):
    r, g, b = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    r, g, b = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in (r, g, b)]
    f = lambda v: v ** (1 / 3) if v > .008856 else 7.787 * v + 16 / 116
    x, y, z = (.4124 * r + .3576 * g + .1805 * b) / .95047, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.08883
    return 116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))


def svg_colors(pixels):
    groups = []
    for h, share in pixels:
        for g in groups:
            if sum((a - b) ** 2 for a, b in zip(lab(h), lab(g[0]))) ** .5 < 18:
                g[1] += share
                break
        else:
            groups.append([h, share])
    return [g for g in groups if g[1] >= 0.6]          # below this, only anti-aliasing is left


SYN = {"golden": "yellow", "gold": "yellow", "crimson": "red", "maroon": "red", "saffron": "orange", "grey": "gray", "silver": "white"}


def cia_colors(desc):
    words = re.findall(r"\b(red|crimson|maroon|green|blue|yellow|gold|golden|white|black|orange|purple|brown|saffron|silver|gray|grey)\b", desc.lower())
    return {SYN.get(w, w) for w in words}


flags = {c["code"]: c["name"] for c in json.load(open(A.flagicons + "/country.json")) if c.get("iso")}
measured = json.load(open(A.colors))
codes = sorted(c for c in measured if c not in EXCLUDED)
fb = {}
for p in glob.glob(A.factbook + "/*/*.json"):
    d = json.load(open(p))
    n = d.get("Government", {}).get("Country name", {})
    s = text(n.get("conventional short form"))
    fb[text(n.get("conventional long form")) if s in ("", "none") else s] = d
warea, wpop = wiki_table(A.wiki_area, 2), wiki_table(A.wiki_pop, 1)
borders = {c["cca2"].lower(): c for c in json.load(open(A.borders))}
cca3 = {c["cca3"]: k for k, c in borders.items()}

out, report = [], {"area": [], "pop": [], "neighbours": [], "colors": []}
for code in codes:
    official = flags[code]
    name = NAMES.get(code, official)
    d = fb[FACTBOOK.get(code, official)]
    wname = WIKI.get(code, name)
    area_cia = number(next((text(v) for k, v in d["Geography"]["Area"].items() if k.strip() == "total"), ""))
    pop_cia = number(text(d["People and Society"]["Population"].get("total") or d["People and Society"]["Population"]))
    area_w = next((warea[n] for n in (wname, name, official) if n in warea), None)
    pop_w = next((wpop[n] for n in (wname, name, official) if n in wpop), None)
    c = {"code": code, "name": name}
    if code in ALIASES:
        c["aliases"] = ALIASES[code]
    c["level"] = 1 if code in LEVEL1 else 2 if code in LEVEL2 else 3
    c["area"] = {"cia": area_cia, "wikipedia": area_w, "ok": close(area_cia, area_w, AREA_TOL)}
    c["population"] = {"cia": pop_cia, "wikipedia": pop_w, "ok": close(pop_cia, pop_w, POP_TOL)}

    # Neighbours: CIA list by name, compared with a second list. Excluded countries are dropped from both.
    raw = text(d["Geography"].get("Land boundaries", {}).get("border countries"))
    second = {cca3[b] for b in borders[code]["borders"]}
    first = set()
    for k in set(borders):
        names = {borders[k]["name"]["common"], flags.get(k, "-"), NAMES.get(k, "-"), FACTBOOK.get(k, "-"), *ALIASES.get(k, [])}
        for n in names:
            if n and len(n) > 1 and re.search(r"(^|[;,]\s*|\)\s*)(the )?" + re.escape(n) + r"(\s*\([^)]*\))?\s+[\d.]", raw, re.I):
                first.add(k)
    allowed = set(codes)
    c["neighbours"] = sorted(first & second & allowed)
    if (first ^ second) & allowed:
        report["neighbours"].append((code, sorted((first ^ second) & allowed)))
        c["neighboursToCheck"] = sorted((first ^ second) & allowed)

    g = d["Government"]
    desc = re.split("meaning:|history:", text(g.get("Flag") or g.get("Flag description")))[0]
    n_svg, n_cia = len(svg_colors(measured[code])), len(cia_colors(desc))
    colors = None
    if code not in NO_COLOR_COUNT:
        if n_svg == n_cia or COLOR_CHECKED_BY_EYE.get(code) == n_svg:
            colors = n_svg
        else:
            report["colors"].append((code, n_svg, sorted(cia_colors(desc))))
    c["colors"] = colors
    c["stars"] = STARS.get(code)
    same = sorted({b for p in LOOKALIKES if code in p for b in p if b != code and b in allowed})
    if same:
        c["lookalikes"] = same
    if any(code in p for p in TWINS):
        c["twin"] = True
    for k in ("area", "population"):
        if not c[k]["ok"]:
            report["area" if k == "area" else "pop"].append((code, c[k]["cia"], c[k]["wikipedia"]))
    out.append(c)

doc = {
    "_about": "Country data for the Kik vs Grip daily show. Built by tools/build_countries.py, do not edit by hand.",
    "_sources": {
        "read": A.date,
        "area": ["CIA World Factbook, total area, via github.com/factbook/factbook.json", "https://en.wikipedia.org/wiki/List_of_countries_and_dependencies_by_area"],
        "population": ["CIA World Factbook, total population, via github.com/factbook/factbook.json", "https://en.wikipedia.org/wiki/List_of_countries_and_dependencies_by_population"],
        "neighbours": ["CIA World Factbook, border countries", "npm package world-countries (used to check only)"],
        "colors": ["counted on the flag-icons 4x3 SVG", "CIA World Factbook, flag description"],
        "stars": ["CIA World Factbook, flag description", "compared by eye with the flag-icons 4x3 SVG"],
        "flags": "flag-icons, MIT licence, https://github.com/lipis/flag-icons",
    },
    "_rules": {
        "area.ok": f"both sources agree within {AREA_TOL:.0%}; the game never uses an area that is not ok",
        "population.ok": f"both sources agree within {POP_TOL:.0%} (they are not from the same year)",
        "colors": "null when the emblem is too detailed for a fair count or the sources disagree",
        "stars": "null when not counted yet, it does not mean zero",
        "neighbours": "only countries that can appear in the game; neighboursToCheck lists the ones the two sources disagree on",
        "twin": "same flag as another country once on screen, never used in the hidden flag round",
        "level": "1 = well-known flag, 2 = trickier, 3 = not used as an answer",
    },
    "countries": out,
}
rows = ",\n".join("    " + json.dumps(c, ensure_ascii=False) for c in out)
head = json.dumps({k: v for k, v in doc.items() if k != "countries"}, ensure_ascii=False, indent=2)
with open(ROOT + "/data/countries.json", "w", encoding="utf8") as f:
    f.write(head[:-2] + ',\n  "countries": [\n' + rows + "\n  ]\n}\n")
dst = ROOT + "/assets/flags"
os.makedirs(dst, exist_ok=True)
for code in codes:
    shutil.copyfile(f"{A.flagicons}/flags/4x3/{code}.svg", f"{dst}/{code}.svg")
shutil.copyfile(A.flagicons + "/LICENSE", dst + "/LICENSE-flag-icons.txt")
print(len(out), "countries;", sum(c["level"] < 3 for c in out), "used as answers;", sum(c["colors"] is not None for c in out), "with a colour count")
for k, v in report.items():
    print("\n" + k, len(v), *v, sep="\n  ")
