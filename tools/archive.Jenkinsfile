// The archiver's own job: connectome-archive on maybelle (maybelle-config, maybelle/jobs/connectome-archive.groovy).
//
// A record in Category:Archival on delivery-kid requested is harvested from its Bandcamp page and delivered to
// delivery-kid (tools/bandcamp_archive.py says how, step by step). A record is hundreds of megabytes up to one
// post and minutes of transcoding, which the wiki's own build, every five minutes and one at a time, has no room
// for: so a job of its own, started by a person ("Build Now") until it has earned a timer. Its state is in the
// connectome cache (archive/archive.json), and a run that is stopped is taken up by the next.
//
// The login is the walk's (CONNECTOME_WALK_BOT_USER and _PASSWORD, in Jenkins' own environment; never printed).
// Without the release group and the grant "Deliver to delivery-kid" it fetches nothing and says so.
pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '30'))
        timeout(time: 120, unit: 'MINUTES')
    }

    stages {
        stage('Archive') {
            steps {
                sh '''#!/bin/bash
                    set -e
                    set +x
                    CACHE="/var/jenkins_home/shared/connectome"
                    mkdir -p "${CACHE}/archive"
                    # arthel's songs, so a track is known by the name its song has there. A clone of its own: the
                    # wiki's build takes its copy away and makes it again every five minutes.
                    rm -rf "${CACHE}/archive/arthel"
                    git clone -q --depth 1 --branch production file:///srv/git/arthel.git "${CACHE}/archive/arthel"
                    # The venv the wiki's build keeps (PyYAML, for arthel's YAML); the image's own Python where
                    # that build has not run yet, and then a track is known by Bandcamp's name alone.
                    PY="${CACHE}/venv-$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')/bin/python"
                    ARTHEL="--arthel ${CACHE}/archive/arthel/src/data/songs_and_tunes"
                    if ! "${PY}" -c 'import yaml' 2>/dev/null; then
                        echo "Archiver: no venv with PyYAML in the cache yet; tracks go by Bandcamp's names alone"
                        PY=python3
                        ARTHEL=""
                    fi
                    df -h "${CACHE}" | tail -1
                    cd "${WORKSPACE}/tools"
                    "${PY}" bandcamp_archive.py --cache "${CACHE}" ${ARTHEL} --budget 5400
                '''
            }
        }
    }
}
