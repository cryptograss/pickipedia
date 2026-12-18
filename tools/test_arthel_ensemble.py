"""Tests for arthel_ensemble.py: an empty ensemble filled from arthel, and nothing else on the page touched.

What these guard: only `ensemble:` changes, byte for byte the rest stays (the timeline, the state); an ensemble a
person wrote is never overwritten, only compared; a song arthel has no ensemble for is left alone. No test touches
the network.
"""
import arthel_ensemble as ae

EMPTY = "# Recording metadata for Moon Factory.\n# Edited via the timeline editor on this page.\n\ntimeline: {}\nensemble: {}"
SONG = """on_release: "4masks"
studio_versions:
  0:
    4masks:
      ensemble:
        Justin Holmes: [mandolin, throatsinging]
        Cory Walker: [5-string banjo]
      rabbithole:
        timeline:
          0: {soloist: "Cory Walker"}
"""


def arthel(tmp_path, slug="moon-factory", text=SONG):
    d = tmp_path / "src" / "data" / "songs_and_tunes"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{slug}.yaml").write_text(text)
    return tmp_path


def test_reads_only_the_records_ensemble(tmp_path):
    a = arthel(tmp_path)
    assert ae.arthel_ensemble(a, "moon-factory", "4masks") == {
        "Justin Holmes": ["mandolin", "throatsinging"], "Cory Walker": ["5-string banjo"]}
    assert ae.arthel_ensemble(a, "moon-factory", "Vowel Sounds") is None
    assert ae.arthel_ensemble(a, "masks", "4masks") is None


def test_fills_the_empty_ensemble_and_nothing_else(tmp_path):
    ens = ae.arthel_ensemble(arthel(tmp_path), "moon-factory", "4masks")
    new = ae.filled(EMPTY, ens)
    assert new.startswith("# Recording metadata for Moon Factory.\n# Edited via the timeline editor on this page.\n\n"
                          "timeline: {}\nensemble:\n")
    assert ae.page_ensemble(new) == ens
    assert "soloist" not in new


def test_keeps_the_state_and_timeline(tmp_path):
    page = "state: production\ntimeline:\n  '0': {solo: Cory Walker}\nensemble: {}\ntitle: Moon Factory\n"
    new = ae.filled(page, {"Cory Walker": ["5-string banjo"]})
    assert new.replace('ensemble:\n  "Cory Walker": ["5-string banjo"]', "ensemble: {}") == page


def test_never_overwrites_a_written_ensemble():
    page = "timeline: {}\nensemble:\n  Cory Walker: [banjo]\n"
    assert ae.filled(page, {"Cory Walker": ["5-string banjo"]}) is None


def test_differences_name_each_side():
    a = {"Justin Holmes": ["guitar"], "Harry Clark": ["guitar"], "Sam Grisman": ["bass"]}
    w = {"Justin Holmes": ["guitar"], "Harry Clark": ["mandolin"], "Lauren Luz": ["vocals"]}
    assert ae.differences(a, w) == ["only in arthel: Sam Grisman ['bass']", "only on the wiki: Lauren Luz ['vocals']",
                                    "Harry Clark: arthel ['guitar'], wiki ['mandolin']"]
    assert ae.differences(a, a) == []
