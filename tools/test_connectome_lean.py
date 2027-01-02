"""Tests for connectome_lean.mjs: the bacon graphs' scripts as they are served, without their notes."""
import os
import shutil
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
TRICKY = r'''/** a note
 * of two lines */
export const a = 'it\'s // no note', b = "/* nor this */"; // but this is
	const c = `a ${ a ? `in ${ b } // kept
	  and its indent ` : '}' } /* kept */`;   /* gone */
const d = 8 / 2 / 1, e = /[/"'`]\/\/x/g, p = { of: 4 };
const f = p.of / 2, g = ( d ) / 2, h = [ 1 ][ 0 ] / 2; // '
export const all = [ a, b, c, d, e.source, f, g, h ].map( ( x ) => /a\/b/.test( x ) ? 1 : x );
'''


def lean(tmp_path, name, text):
    (tmp_path / name).write_text(text)
    os.utime(tmp_path / name, (1_700_000_000, 1_700_000_000))
    said = subprocess.run(['node', os.path.join(HERE, 'connectome_lean.mjs'), str(tmp_path), name], capture_output=True, text=True, check=True)
    return (tmp_path / name).read_text(), said.stdout


def run(tmp_path, text):
    (tmp_path / 'run.mjs').write_text(text + '\nconsole.log( JSON.stringify( all ) );\n')
    return subprocess.run(['node', str(tmp_path / 'run.mjs')], capture_output=True, text=True, check=True).stdout


def test_notes_go_and_strings_stay(tmp_path):
    out, _ = lean(tmp_path, 'x.js', TRICKY)
    assert 'a note' not in out and 'but this is' not in out and 'gone' not in out
    assert "it\\'s // no note" in out and '/* nor this */' in out and '// kept\n\t  and its indent ' in out and '/* kept */' in out
    assert out.count('\n') == TRICKY.count('\n')                            # every line keeps its number
    assert run(tmp_path, out) == run(tmp_path, TRICKY)
    assert os.stat(tmp_path / 'x.js').st_mtime == 1_700_000_000            # and the file its date


def test_a_script_it_cannot_read_is_served_as_it_is(tmp_path):
    for broken in ('const a = `never closed;\n', "const a = 'nor this;\n", 'const a = ;\n'):
        out, said = lean(tmp_path, 'x.js', broken)
        assert out == broken and 'as it is written' in said


def test_the_two_scripts_come_out_lean(tmp_path):
    for name in ('connectome.js', 'connectome-core.js'):
        shutil.copy(os.path.join(HERE, '..', 'assets', 'connectome', name), tmp_path / name)
        src = (tmp_path / name).read_text()
        said = subprocess.run(['node', os.path.join(HERE, 'connectome_lean.mjs'), str(tmp_path), name], capture_output=True, text=True, check=True).stdout
        out = (tmp_path / name).read_text()
        assert 'served as it is' not in said, said
        assert len(out) < 0.7 * len(src) and out.count('\n') == src.count('\n')
