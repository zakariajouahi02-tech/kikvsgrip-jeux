"""Builds data/players.json from tools/players.txt.

Every club and every national team must be found in two sources, the Wikipedia infobox and Wikidata.
Clubs of an excluded country are refused. Positions: Wikipedia; Wikidata's is only compared.
    python3 tools/build_players.py
"""
from concurrent.futures import ThreadPoolExecutor
import datetime, hashlib, json, pathlib, re, sys, tempfile, time, unicodedata, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXCLUDED = json.loads((ROOT / 'data/excluded.json').read_text())
COUNTRIES = {c['code']: c['name'] for c in json.loads((ROOT / 'data/countries.json').read_text())['countries']}
HOME_NATIONS = {'gb-eng': 'England', 'gb-wls': 'Wales', 'gb-sct': 'Scotland'}  # football nations that are not in countries.json
POSITIONS = {'G': 'Goalkeeper', 'D': 'Defender', 'M': 'Midfielder', 'F': 'Forward'}
WORDS = {'G': ['goalkeeper'], 'D': ['back', 'defender', 'sweeper'], 'M': ['midfield', 'playmaker', 'wing half', 'centerhalf'],
         'F': ['forward', 'striker', 'wing', 'attacker']}
# Same club, other name (a renamed club, or its name in the local language).
SAME = {'New York Red Bulls': ['Red Bull New York'], 'Delhi Dynamos': ['Odisha'], 'Lyon': ['Olympique Lyonnais', 'OL Lyonnes'],
        'Chicago Red Stars': ['Chicago Stars'], 'Sky Blue FC': ['Gotham'], 'Kyoto Purple Sanga': ['Kyoto Sanga'],
        'Deportivo La Coruña': ['Deportivo de A Coruña', 'Deportivo A Coruña', 'Deportivo de La Coruña'], 'Rennes': ['Stade Rennais']}
NATION_NAMES = {'us': ['United States'], 'cz': ['Czech'], 'de': ['Germany'], 'kr': ['South Korea', 'Korea Republic'], 'ca': ['Canad']}


YOUTH = re.compile(r'under-|youth|olympic|\bU-?\d\d|\bB team', re.I)
CACHE = pathlib.Path(tempfile.gettempdir()) / 'kikvsgrip-players'  # so that a corrected line does not ask everything again


def get(url, data=None):
    kept = CACHE / hashlib.sha256(url.encode() + (data or b'')).hexdigest()
    if kept.exists() and time.time() - kept.stat().st_mtime < 86400:
        return json.loads(kept.read_text())
    answer = ask(url, data)
    CACHE.mkdir(exist_ok=True)
    kept.write_text(json.dumps(answer))
    return answer


def ask(url, data):
    time.sleep(2)
    for i in range(5):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': 'flag-quiz-data-check/1.0', 'Accept': 'application/json'})
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:
            error = e
            # the sites say how long to wait when they are asked too often
            time.sleep(min(120, int(getattr(e, 'headers', None) and e.headers.get('Retry-After') or 0) or 15 * (i + 1)))
    raise error


def plain(s):
    s = unicodedata.normalize('NFD', s.replace('ø', 'o').replace('Ø', 'O').replace('ł', 'l'))
    return re.sub(r'[^a-z0-9 ]', ' ', s.encode('ascii', 'ignore').decode().lower()).strip()


def words(s):
    return [w for w in plain(s).split() if w not in ('fc', 'cf', 'sc', 'ac', 'afc')]


def same_club(club, name):
    there = words(name)
    return any(all(w in there for w in words(n)) for n in [club, *SAME.get(club, [])])


def infobox(text):
    i = text.lower().find('{{infobox football')
    depth, j = 0, max(i, 0)
    while i >= 0 and j < len(text):
        two = text[j:j + 2]
        if two in ('{{', '}}'):
            depth += 1 if two == '{{' else -1
            j += 2
            if not depth:
                break
        else:
            j += 1
    box = re.sub(r'<ref[^>]*/>|<ref.*?</ref>|<!--.*?-->', '', text[max(i, 0):j], flags=re.S)
    box = re.sub(r' \| *(?=(?:club|cap|goal|year|national|youth)\w* *=)', '\n| ', box)  # some pages put several fields on one line
    return {m[1]: m[2].strip() for m in re.finditer(r'\n\s*\|\s*(\w+)\s*=[ \t]*(.*?)(?=\n\s*\|\s*\w+\s*=|\n\s*\}\}\s*\Z|\Z)', box, flags=re.S)}


rows = [[x.strip() for x in l.split('|')] for l in (ROOT / 'tools/players.txt').read_text().splitlines() if l.strip() and l[0] != '#']
titles = [r[0] for r in rows]
pages = {}
urls = ['https://en.wikipedia.org/w/api.php?format=json&formatversion=2&redirects=1&action=query&prop=revisions%7Cpageprops&ppprop=wikibase_item'
        '&rvprop=content&rvslots=main&rvsection=0&titles=' + urllib.parse.quote('|'.join(titles[k:k + 20])) for k in range(0, len(titles), 20)]
for r in ThreadPoolExecutor(3).map(get, urls):
    r = r['query']
    origin = {x['to']: x['from'] for x in r.get('redirects', [])}
    for page in r['pages']:
        if 'revisions' in page:
            pages[origin.get(page['title'], page['title'])] = (page['pageprops']['wikibase_item'], infobox(page['revisions'][0]['slots']['main']['content']))
query = '''SELECT ?p ?t ?c WHERE{VALUES ?p{%s}{?p p:P54/ps:P54 ?x.?x rdfs:label ?t FILTER(lang(?t)="en") OPTIONAL{?x wdt:P17/wdt:P297 ?c}}
UNION{?p wdt:P413/rdfs:label ?t FILTER(lang(?t)="en") BIND("POSITION" AS ?c)}}''' % ' '.join('wd:' + q for q, _ in pages.values())
facts = {}
for b in get('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': query, 'format': 'json'}).encode())['results']['bindings']:
    facts.setdefault(b['p']['value'].rsplit('/', 1)[1], []).append((b['t']['value'], b.get('c', {}).get('value', '')))

players, problems = [], []
for row in rows:
    title, name, nation, position, level, clubs, *more = row
    if title not in pages:
        problems.append(f'{title}: no Wikipedia page')
        continue
    q, box = pages[title]
    wiki = [v for k, v in box.items() if re.fullmatch(r'clubs\d+', k)]
    teams = ' '.join(v for k, v in box.items() if re.fullmatch(r'national_?team\d+', k) and not YOUTH.search(v))
    data = [f for f in facts.get(q, []) if f[1] != 'POSITION']
    clubs = [c.strip() for c in clubs.split(';')]
    nation_names = NATION_NAMES.get(nation, [HOME_NATIONS.get(nation) or COUNTRIES[nation]])
    for club in clubs:
        if not any(same_club(club, v) for v in wiki):
            problems.append(f'{title}: {club} not in Wikipedia {wiki}')
        found = [c for t, c in data if same_club(club, t)]
        if not found:
            problems.append(f'{title}: {club} not in Wikidata {sorted({t for t, _ in data})}')
        if any(c.lower() in EXCLUDED['codes'] for c in found):
            problems.append(f'{title}: {club} is in an excluded country')
    if not any(n in teams for n in nation_names):
        problems.append(f'{title}: {nation} team not in Wikipedia {teams[:200]}')
    if not any(n in t and 'national' in t and not YOUTH.search(t) for t, _ in data for n in nation_names):
        problems.append(f'{title}: {nation} team not in Wikidata')
    if not any(w in plain(box.get('position', '')) for w in WORDS[position]):
        problems.append(f"{title}: {POSITIONS[position]}? Wikipedia says {box.get('position')}")
    if not any(w in t for t, c in facts.get(q, []) if c == 'POSITION' for w in WORDS[position]):
        print(f"note: {title} is {POSITIONS[position]} for Wikipedia, {[t for t, c in facts.get(q, []) if c == 'POSITION']} for Wikidata")
    players.append({'id': re.sub(r'\s+', '-', plain(name)), 'name': name, 'aliases': [a.strip() for a in more[0].split(',')] if more else [],
                    'nation': nation, 'position': POSITIONS[position], 'level': int(level), 'clubs': clubs, 'wikidata': q})

if len({p['id'] for p in players}) != len(players):
    problems.append('two players have the same id')
if problems:
    sys.exit('\n'.join(problems))
out = {'about': 'Players of "Guess the player". Clubs shown are some of the clubs of the player, each found in both sources. Built by tools/build_players.py.',
       'sources': ['English Wikipedia, player infobox', 'Wikidata, properties P54 and P413'], 'checked': datetime.date.today().isoformat(),
       'nations': HOME_NATIONS}
body = ',\n    '.join(json.dumps(p, ensure_ascii=False) for p in players)
(ROOT / 'data/players.json').write_text(json.dumps(out, ensure_ascii=False, indent=2)[:-2] + ',\n  "players": [\n    ' + body + '\n  ]\n}\n')
print(len(players), 'players,', sum(p['level'] == 1 for p in players), 'of level 1')
