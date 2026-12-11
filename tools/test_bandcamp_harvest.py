"""Tests for bandcamp_harvest.py: what a record's own Bandcamp page states, and the way to its files."""
import html
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bandcamp_harvest as H  # noqa: E402

SA = 'https://creativecommons.org/licenses/by-sa/4.0/'


def a_page(tracks, licence_block, record_name='attribution_share_alike', least=0.0, free='https://bandcamp.com/download?fsig=f&id=1&ts=1&type=album',
           kind='MusicAlbum', email=None):
    """A record's page as Bandcamp writes one: the JSON-LD, the player's data, the rights block."""
    ld = {'@type': kind, 'name': 'Vowel Sounds', 'byArtist': {'name': 'Justin Holmes'}, 'publisher': {'name': 'Justin Holmes'},
          'datePublished': '09 Sep 2023 00:00:00 GMT', 'keywords': ['bluegrass'], 'image': 'https://f4.bcbits.com/img/a1_10.jpg',
          'creditText': 'Justin Holmes - Guitar, Vocals, Overtone Singing,\r\nTin Whistle, Wood Flute, Melodica\r\n\r\nCory Walker - 5-string Banjo\r\n\r\n'
                        'Jake Stargel - Production and Engineering\r\n\r\nAll music and lyrics by Justin Holmes except: a cover.',
          'description': 'Recorded in Nashville.',
          'additionalProperty': [{'name': 'license_name', 'value': record_name}],
          'track': {'itemListElement': [{'position': n, 'item': {
              '@id': f'https://justinholmes.bandcamp.com/track/t{n}', 'name': title, 'duration': 'P00H04M17S',
              'additionalProperty': [{'name': 'track_id', 'value': 100 + n}, {'name': 'license_name', 'value': name}]}}
              for n, (title, name) in enumerate(tracks, 1)]}}
    tralbum = {'current': {'minimum_price': least, 'upc': '197084872156', 'require_email': email}, 'freeDownloadPage': free,
               'trackinfo': [{'track_id': 100 + n, 'track_num': n, 'duration': 257.159, 'has_info': n == 1, 'has_lyrics': False}
                             for n, _ in enumerate(tracks, 1)]}
    return ('<html><script type="application/ld+json">\n' + json.dumps(ld) + '\n</script>'
            '<script data-tralbum="' + html.escape(json.dumps(tralbum)) + '"></script>' + licence_block + '</html>')


CC_BLOCK = f'<div id="license" class="info license"><a class="cc-icons" href="{SA}"></a><a href="{SA}">some rights reserved</a></div>'
MIXED_BLOCK = '<div id="license" class="info license">Some rights reserved. Please refer to individual track pages for license info.</div>'
URL = 'https://justinholmes.bandcamp.com/album/vowel-sounds'


def test_a_record_page_says_the_record_and_each_track_with_its_own_licence():
    m = H.page_facts(a_page([('return(Place)', 'attribution_share_alike'), ('gm☕', 'attribution_share_alike')], CC_BLOCK), URL)
    assert (m['title'], m['artist'], m['released'], m['upc']) == ('Vowel Sounds', 'Justin Holmes', '09 Sep 2023', '197084872156')
    assert (m['rights'], m['licence'], m['licence_name']) == ('some rights reserved', SA, 'attribution_share_alike')
    assert m['given_away'] is True and m['least_price'] == 0.0
    assert [(t['number'], t['title'], t['cc'], t['licence'], t['page']) for t in m['tracks']] == [
        (1, 'return(Place)', True, SA, 'https://justinholmes.bandcamp.com/track/t1'), (2, 'gm☕', True, SA, 'https://justinholmes.bandcamp.com/track/t2')]
    assert m['tracks'][0]['seconds'] == 257.159 and m['tracks'][0]['has_info'] is True
    assert m['credits_text'].startswith('Justin Holmes - Guitar') and '\r' not in m['credits_text']


def test_a_record_licensed_track_by_track_says_which_tracks():
    # The Steel Wheels (2025): ten of eleven under a licence, and the record's own block links none.
    m = H.page_facts(a_page([('Easy', 'attribution_non_commercial_no_derivatives'), ('Go Back', 'all_rights_reserved')], MIXED_BLOCK,
                            record_name='various', least=10.0, free=None), URL)
    assert m['licence'] == '' and m['licence_name'] == 'various'
    assert [(t['title'], t['cc'], t['licence_name'], t['licence']) for t in m['tracks']] == [
        ('Easy', True, 'attribution_non_commercial_no_derivatives', ''),      # which version: only the track's own page says
        ('Go Back', False, 'all_rights_reserved', '')]
    assert m['given_away'] is False                                            # sold: someone buys it


def test_given_away_means_free_with_no_address_asked_for():
    assert H.page_facts(a_page([('A', 'attribution')], CC_BLOCK, email=1), URL)['given_away'] is False
    assert H.page_facts(a_page([('A', 'attribution')], CC_BLOCK, least=7.0), URL)['given_away'] is False
    assert H.page_facts(a_page([('A', 'attribution')], CC_BLOCK, free=None), URL)['given_away'] is False


def test_a_page_that_is_no_record_is_refused():
    for page in ('', '<html>challenge</html>', a_page([], CC_BLOCK, kind='MusicGroup')):
        try:
            H.page_facts(page, URL)
        except H.NotARecord:
            continue
        raise AssertionError(page[:40])


def test_claims_are_the_lines_shaped_like_a_name_and_what_it_plays():
    m = H.page_facts(a_page([('A', 'attribution')], CC_BLOCK), URL)
    got = H.claims(m['credits_text'])
    assert [(c['name'], c['plays']) for c in got] == [
        ('Justin Holmes', 'Guitar, Vocals, Overtone Singing, Tin Whistle, Wood Flute, Melodica'),   # the line carried over is his
        ('Cory Walker', '5-string Banjo')]                                     # not the producer, not the prose
    assert H.claims('Recorded live at High Peaks Sound.\nAll songs by The Band.') == []
    assert H.claims('') == [] and H.claims(None) == []


def test_arthel_gives_each_track_its_song_and_the_ensemble_people_wrote(tmp_path):
    (tmp_path / 'the-place-to-which-ill-return-someday.yaml').write_text(
        'primary_display_name: "The Place to Which I\'ll Return, Someday"\nalternate_names:\n  - "return(Place)"\n'
        'studio_versions:\n  0:\n    Vowel Sounds:\n      ensemble:\n        Justin Holmes: [six-whistle, guitar]\n        Cory Walker: [5-string banjo]\n'
        '    Another Record:\n      ensemble:\n        Somebody Else: [kazoo]\n')
    (tmp_path / 'gm.yaml').write_text('studio_versions:\n  0:\n    Another Record:\n      ensemble:\n        Somebody Else: [kazoo]\n')
    m = H.page_facts(a_page([('return(Place)', 'attribution_share_alike'), ('gm☕', 'attribution_share_alike'), ('Unknown To Arthel', 'attribution')], CC_BLOCK), URL)
    place, gm, unknown = H.arthel_ensembles(m, str(tmp_path))['tracks']
    assert place['arthel_song'] == 'the-place-to-which-ill-return-someday'     # by its other name
    assert place['ensemble'] == {'Justin Holmes': ['six-whistle', 'guitar'], 'Cory Walker': ['5-string banjo']}
    assert place['ensemble_source'].endswith('/the-place-to-which-ill-return-someday.yaml')
    assert gm['arthel_song'] == 'gm' and 'ensemble' not in gm                  # its song, with nobody written down for this record
    assert 'arthel_song' not in unknown and 'ensemble' not in unknown


def test_the_way_to_a_given_away_records_files():
    blob = {'digital_items': [{'downloads': {'flac': {'url': 'https://popplers5.bandcamp.com/download/album?enc=flac&fsig=old&id=1&ts=1'},
                                             'mp3-320': {'url': 'https://popplers5.bandcamp.com/download/album?enc=mp3-320&fsig=old&id=1&ts=1'}}}]}
    page = '<div id="pagedata" data-blob="' + html.escape(json.dumps(blob)) + '"></div>'
    assert sorted(H.formats(page)) == ['flac', 'mp3-320']
    assert H.formats('<html></html>') == {} and H.formats('') == {}
    asked = []

    def get(url):
        asked.append(url)
        if 'fsig=old' in url:                                                  # the page's own address is stale by the time it is read
            return ('if ( window.Downloads ) { Downloads.statResult( {"result":"err","errortype":"ExpiredFreeDownloadError",'
                    '"retry_url":"https://popplers5.bandcamp.com/download/album?enc=flac&fsig=new&id=1&ts=2"} ) };')
        return '{"result":"ok","download_url":"https://p4.bcbits.com/download/album/x/flac/1?fsig=z"}'
    assert H.ready(H.formats(page)['flac'], get, wait=lambda s: None) == 'https://p4.bcbits.com/download/album/x/flac/1?fsig=z'
    assert all('/statdownload/album?' in u for u in asked) and 'fsig=new' in asked[1] and len(asked) == 2
    assert H.ready('https://popplers5.bandcamp.com/download/album?enc=flac', lambda u: 'not ready', tries=2, wait=lambda s: None) is None


def test_harvest_reads_a_tracks_own_page_only_where_it_has_something(tmp_path):
    record = a_page([('return(Place)', 'attribution_share_alike'), ('gm☕', 'attribution_share_alike')], CC_BLOCK)
    track = '<script type="application/ld+json">' + json.dumps({'@type': 'MusicRecording', 'description': 'A cover.', 'recordingOf': {'lyrics': {'text': 'la la'}}}) + '</script>'
    asked = []

    def get(url):
        asked.append(url)
        return record if url == URL else track
    m = H.harvest(URL, get=get, tracks=True)
    assert asked == [URL, 'https://justinholmes.bandcamp.com/track/t1']        # the second track's page says it has nothing more
    assert (m['tracks'][0]['about_text'], m['tracks'][0]['lyrics']) == ('A cover.', 'la la')
    assert 'about_text' not in m['tracks'][1] and len(m['claims']) == 2 and m['read'].endswith('Z')
