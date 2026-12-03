#!/usr/bin/env python3
"""Run the Jenkinsfile's Connectome stage's own shell against a sandbox cache. A measuring stick: run it before asking for a merge
that touches the stage or the tools it calls.

    python3 stage.py REPO_DIR CACHE_DIR MW_DIR

Pulls the sh '''…''' block out of stage('Connectome'), joins lines that end in a backslash (as Groovy does),
points /var/jenkins_home/shared/connectome at CACHE_DIR, and runs it with MW_DIR and WORKSPACE set.
Prints the stage's output and how long it took.
"""
import os
import re
import subprocess
import sys
import time

repo, cache, mw = (os.path.abspath(p) for p in sys.argv[1:4])
jf = open(os.path.join(repo, "Jenkinsfile")).read()
stage = jf[jf.index("stage('Connectome')"):]
block = re.search(r"sh '''(.*?)'''", stage, re.S).group(1)
block = block.replace("\\\n", "")
assert "/var/jenkins_home/shared/connectome" in block
block = block.replace("/var/jenkins_home/shared/connectome", cache)
os.makedirs(mw, exist_ok=True)
script = os.path.join(os.path.dirname(cache.rstrip("/")), "stage-run.sh")
open(script, "w").write(block)
t = time.monotonic()
p = subprocess.run(["bash", script], env=dict(os.environ, MW_DIR=mw, WORKSPACE=repo), capture_output=True, text=True)
wall = time.monotonic() - t
for line in (p.stdout + p.stderr).strip().splitlines():
    print("   | " + line[:160])
print(f"   stage: rc={p.returncode}, {wall:.1f} s")
sys.exit(p.returncode)
