#!/usr/bin/env python3
"""Scans the car, track and code folders and writes their list into index.html (between the MANIFEST marks).
Run it after every change: python3 build.py
To try the game: python3 build.py serve, then open http://localhost:8000 (each page load runs the build again).

  tracks/*.json   tracks; the game shows them in the order of their file names
  cars/<id>.json  cars; the menu lists them alphabetically by title. models/cars.py (Blender) writes title, txt, wheels, colors
                  and parts (the model); the rest is edited by hand and anything missing gets a usual value:
                  speed and grip (1 = average), camera = [forward, height] of the cockpit view,
                  tall = tall body, lamp = where to put the tail light if the model has none,
                  beam = [forward, height] of the headlights if they are not at the front,
                  motor = v8 | six | boxer | v12 | four | racing8 | twin, tone = pitch, open = 0 covered engine to 1 exposed engine
  game/*.js       game code, in the order given by CODE

Every file has a hash of its content in its address (?v=...), so the browser can keep it forever
and downloads only what has really changed (see sw.js)."""
import glob, hashlib, json, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
CODE = ['three.min', 'track', 'physics', 'settings', 'panels', 'quality', 'race', 'simulation', 'scene', 'track-parts', 'chassis', 'cars', 'cameras', 'render', 'film', 'grass', 'shadows', 'sound', 'controls', 'main']

def read(p):
    with open(os.path.join(HERE, p), encoding='utf-8') as f: return f.read()
def digest(p):
    with open(os.path.join(HERE, p), 'rb') as f: return hashlib.sha256(f.read()).hexdigest()[:8]
def data(p):
    try: return json.loads(read(p))
    except json.JSONDecodeError as e: sys.exit(f'{p}: syntax error on line {e.lineno}: {e.msg}')
def names(folder, ext): return sorted(os.path.basename(p)[:-len(ext)] for p in glob.glob(os.path.join(HERE, folder, '*' + ext)))

def main():
    odd = set(names('game', '.js')) ^ set(CODE)
    if odd: sys.exit(f'The game folder and the CODE list differ: {", ".join(sorted(odd))}')
    tracks = [data(f'tracks/{n}.json') for n in names('tracks', '.json')]
    cars = {}
    for n in names('cars', '.json'):
        d = data(f'cars/{n}.json'); lost = [k for k in ('title', 'txt', 'wheels', 'colors', 'parts') if k not in d]
        if lost: sys.exit(f'cars/{n}.json: missing {", ".join(lost)}')
        del d['parts']; cars[n] = {'v': digest(f'cars/{n}.json'), **d} # the model itself is downloaded separately
    cars = dict(sorted(cars.items(), key=lambda q: unicodedata.normalize('NFKD', q[1]['title']).casefold()))
    code = [f'game/{n}.js?v={digest(f"game/{n}.js")}' for n in CODE]; css = f'style.css?v={digest("style.css")}'
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    out = '\n'.join(['<!-- MANIFEST made by build.py, do not edit -->', f'<link rel="stylesheet" href="{css}">',
        f'<script>const MANIFEST = {{"tracks":{dump(tracks)},\n"cars":{dump(cars)},\n"files":{dump([css, *code])}}};</script>',
        *(f'<script defer src="{p}"></script>' for p in code), '<!-- /MANIFEST -->'])
    page = read('index.html'); new, n = re.subn(r'<!-- MANIFEST.*<!-- /MANIFEST -->', lambda _: out, page, flags=re.S)
    if n != 1: sys.exit('index.html: the MANIFEST marks are missing')
    if new != page:
        with open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8') as f: f.write(new)
    print(f'{len(cars)} cars, {len(tracks)} tracks, {len(code)} code files: index.html ' + ('written' if new != page else 'unchanged'))

def serve(port=8000):
    import http.server
    class Page(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a): super().__init__(*a, directory=HERE)
        def do_GET(self):
            if self.path.split('?')[0] in ('/', '/index.html'):
                try: main()
                except SystemExit as e: self.send_error(500, 'Build failed', str(e)); return
            super().do_GET()
        def log_message(self, *a): pass
    print(f'http://localhost:{port}'); http.server.ThreadingHTTPServer(('127.0.0.1', port), Page).serve_forever()

if __name__ == '__main__': serve() if 'serve' in sys.argv[1:] else main()
