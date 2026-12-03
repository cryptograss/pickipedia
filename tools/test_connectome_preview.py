"""connectome_preview/: connectome0's server and the stage runner. No network: the wiki is a stand-in on localhost."""
import http.server
import importlib.util
import os
import subprocess
import sys
import threading
import urllib.error
import urllib.request

import pytest

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'connectome_preview')


def load(name):
    spec = importlib.util.spec_from_file_location('connectome_preview_' + name, os.path.join(HERE, name + '.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run(server):
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d' % server.server_address[1]


class StandIn(http.server.BaseHTTPRequestHandler):
    """The wiki: says back what it was asked, and with which headers."""
    seen = []

    def answer(self, body=b''):
        StandIn.seen.append((self.command, self.path, dict(self.headers), body))
        data = ('wiki %s %s' % (self.command, self.path)).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Set-Cookie', 'session=nope')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.answer()

    def do_POST(self):
        self.answer(self.rfile.read(int(self.headers.get('Content-Length') or 0)))

    def log_message(self, *a):
        pass


@pytest.fixture
def preview(tmp_path, monkeypatch):
    serve = load('serve')
    (tmp_path / 'assets/connectome').mkdir(parents=True)
    (tmp_path / 'assets/connectome/index.html').write_text('the explorer')
    (tmp_path / 'assets/connectome/graph.json').write_text('{"branch": true}')
    StandIn.seen = []
    wiki = http.server.ThreadingHTTPServer(('127.0.0.1', 0), StandIn)
    monkeypatch.setattr(serve, 'ROOT', str(tmp_path))
    monkeypatch.setattr(serve, 'WIKI', run(wiki))
    serve.Preview.log_message = lambda *a: None
    here = http.server.ThreadingHTTPServer(('127.0.0.1', 0), serve.Preview)
    yield run(here)
    here.shutdown()
    wiki.shutdown()


def get(url, **kw):
    req = urllib.request.Request(url, **kw)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, dict(r.headers), r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode()


def test_bacon_and_a_kept_graph_are_the_explorers_page(preview):
    assert get(preview + '/bacon')[2] == 'the explorer'
    assert get(preview + '/bacon/?m=wiki:Show:x')[2] == 'the explorer'
    assert get(preview + '/bacon/r0123456789')[2] == 'the explorer'
    assert get(preview + '/bacon/nope')[0] == 404          # not a kept graph's id, and not the wiki's
    assert StandIn.seen == []


def test_a_file_here_wins_over_the_wiki_and_is_never_kept(preview):
    status, headers, body = get(preview + '/assets/connectome/graph.json')
    assert (status, body) == (200, '{"branch": true}')
    assert headers['Cache-Control'] == 'no-store'
    assert StandIn.seen == []


def test_the_wikis_paths_go_to_the_wiki_with_no_cookie_either_way(preview):
    status, headers, body = get(preview + '/wiki/Kyle_Tuttle', headers={'Cookie': 'pickipedia_session=mine'})
    assert (status, body) == (200, 'wiki GET /wiki/Kyle_Tuttle')
    assert 'Set-Cookie' not in headers
    assert 'Cookie' not in StandIn.seen[-1][2]
    assert get(preview + '/assets/connectome/cards.json')[2] == 'wiki GET /assets/connectome/cards.json'
    assert get(preview + '/piki/load.php?x=1')[2] == 'wiki GET /load.php?x=1'


def test_only_the_api_takes_a_post(preview):
    status, _, body = get(preview + '/api.php', data=b'action=query', method='POST',
                          headers={'Content-Type': 'application/x-www-form-urlencoded'})
    assert (status, body) == (200, 'wiki POST /api.php')
    assert StandIn.seen[-1][3] == b'action=query'
    assert get(preview + '/index.php', data=b'x', method='POST')[0] == 405


def test_serve_root_names_the_directory(tmp_path):
    (tmp_path / 'hello.txt').write_text('hi')
    code = 'import importlib.util as u, sys; s = u.spec_from_file_location("s", sys.argv[1]); m = u.module_from_spec(s); ' \
           's.loader.exec_module(m); print(m.ROOT)'
    env = dict(os.environ, SERVE_ROOT=str(tmp_path))
    out = subprocess.run([sys.executable, '-c', code, os.path.join(HERE, 'serve.py')], env=env,
                         capture_output=True, text=True, check=True).stdout.strip()
    assert out == str(tmp_path)
    env.pop('SERVE_ROOT')
    out = subprocess.run([sys.executable, '-c', code, os.path.join(HERE, 'serve.py')], env=env,
                         capture_output=True, text=True, check=True).stdout.strip()
    assert out == HERE


def test_stage_runs_the_stages_own_shell_against_a_sandbox(tmp_path):
    repo, cache, mw = tmp_path / 'repo', tmp_path / 'sandbox/cache', tmp_path / 'mw'
    repo.mkdir()
    cache.mkdir(parents=True)
    (repo / 'Jenkinsfile').write_text(
        "stage('Before') { steps { sh '''echo not this one''' } }\n"
        "stage('Connectome') { steps { sh '''#!/bin/bash\n"
        "  set -e\n"
        "  CACHE=\"/var/jenkins_home/shared/connectome\"\n"
        "  echo cache=$CACHE; echo ws=$WORKSPACE\n"
        "  echo 'mw=\\\n"
        "'$MW_DIR\n"
        "''' } }\n")
    p = subprocess.run([sys.executable, os.path.join(HERE, 'stage.py'), str(repo), str(cache), str(mw)],
                       capture_output=True, text=True)
    assert p.returncode == 0, p.stdout + p.stderr
    assert 'not this one' not in p.stdout
    assert '| cache=%s\n' % cache in p.stdout                 # Jenkins' cache is the sandbox's
    assert '| mw=%s\n' % mw in p.stdout                       # joined as Groovy joins it: bash keeps a backslash in '…'
    assert '| ws=%s\n' % repo in p.stdout
    assert 'stage: rc=0' in p.stdout
