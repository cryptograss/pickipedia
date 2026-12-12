#!/usr/bin/env python3
"""
connectome0's preview server: this directory as it is, /bacon as the explorer's page (as pickipedia's .htaccess does
it), and the wiki's own paths passed through to pickipedia.xyz, so Rabbithole (built into rabbithole/) runs here as it
does there. A file here wins over the wiki's: assets/connectome/ is the branch being previewed.

    python3 serve.py [port]        15080 is https://connectome0.hunter.cryptograss.live (.previews, one level up)

Passed through anonymously: no cookie or login goes to the wiki, so nothing here can write to it.
Standard library only, so it runs in workbench as it is.

This file is the source. connectome0 runs a copy of it, /moods/connectome/graph/serve.py (hunter's mood_servers,
in maybelle-config's inventory), serving the directory it sits in. To change connectome0, change it here and copy it
there: that copy goes and comes back as the new one on its own. To serve some other directory, set SERVE_ROOT.

    SERVE_ROOT=/path/to/a/build python3 tools/connectome_preview/serve.py 15090 127.0.0.1
"""
import http.server
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.abspath(os.environ.get('SERVE_ROOT') or os.path.dirname(os.path.abspath(__file__)))
WIKI = 'https://pickipedia.xyz'
# What Rabbithole's own dev server sends to the wiki (rabbithole's vite.config.js, server.proxy), and /rest.php.
WIKI_PATHS = ('/api.php', '/index.php', '/load.php', '/rest.php', '/wiki/', '/images/', '/resources/',
              '/extensions/', '/assets/', '/skins/', '/piki/')
GRAPH_PAGE = re.compile(r'^/bacon(/[cfmr][0-9a-hjkmnp-tv-z]{10})?/?$')    # /bacon, and a kept graph's /bacon/<id>
KEPT_HEADERS = ('Content-Type', 'Cache-Control', 'Last-Modified', 'ETag', 'Expires', 'Content-Language')


class Preview(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def _wiki_bound(self):
        """Point /bacon at the explorer's page, and say whether this request goes to the wiki."""
        path, _, query = self.path.partition('?')
        if GRAPH_PAGE.match(path):
            self.path = '/assets/connectome/index.html' + ('?' + query if query else '')
            return False
        if not path.startswith(WIKI_PATHS):
            return False
        return not os.path.exists(self.translate_path(path))

    def _from_wiki(self, body=None):
        target = self.path[len('/piki'):] if self.path.startswith('/piki/') else self.path
        headers = {'User-Agent': 'connectome0-preview (blu; https://pickipedia.xyz)',
                   'Accept': self.headers.get('Accept', '*/*')}
        if body is not None and self.headers.get('Content-Type'):
            headers['Content-Type'] = self.headers['Content-Type']
        req = urllib.request.Request(WIKI + target, data=body, headers=headers, method=self.command)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                status, got, data = r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            status, got, data = e.code, e.headers, e.read()
        except (urllib.error.URLError, TimeoutError) as e:
            self.send_error(502, 'the wiki did not answer: %s' % e)
            return
        self.send_response(status)
        for name in KEPT_HEADERS:
            if got.get(name):
                self.send_header(name, got[name])
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def do_GET(self):
        if self._wiki_bound():
            self._from_wiki()
        else:
            super().do_GET()

    def do_HEAD(self):
        if self._wiki_bound():
            self._from_wiki()
        else:
            super().do_HEAD()

    def do_POST(self):
        if self.path.split('?', 1)[0] != '/api.php':
            self.send_error(405, 'only the API takes a POST here')
            return
        length = int(self.headers.get('Content-Length') or 0)
        self._from_wiki(self.rfile.read(length))

    def end_headers(self):
        # A preview changes under the reader: never keep its own files.
        if not self.path.startswith(WIKI_PATHS) or self.path.startswith('/assets/connectome/'):
            self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def go_when_changed(path, every=2):
    """Run as the Mood's own preview server (hunter's mood_servers: this directory at /serve, in a container that
    comes back whenever it stops), go when this file has changed and settled, so the new one runs: nobody has to
    restart the container by hand. As a dev server by hand (in workbench, where nothing brings it back), never."""
    seen = os.stat(path).st_mtime_ns
    changed = None
    while True:
        time.sleep(every)
        try:
            now = os.stat(path).st_mtime_ns
        except OSError:
            continue
        if now != seen and now == changed:   # changed, and the same one tick later: written
            os._exit(0)
        changed = now if now != seen else None


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 15080
    host = sys.argv[2] if len(sys.argv) > 2 else '0.0.0.0'
    if ROOT == '/serve' or os.environ.get('SERVE_RELOAD') == '1':
        threading.Thread(target=go_when_changed, args=(os.path.abspath(__file__),), daemon=True).start()
    http.server.ThreadingHTTPServer((host, port), Preview).serve_forever()
