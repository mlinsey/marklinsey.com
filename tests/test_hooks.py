import os
import subprocess
from pathlib import Path

HOOKS = Path(__file__).resolve().parent.parent / ".githooks"
KURAGE = "kurage@superfastjellyfish.org"


def git(cwd, *args, email=KURAGE, check=True):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_AUTHOR_NAME="kurage", GIT_AUTHOR_EMAIL=email,
               GIT_COMMITTER_NAME="kurage", GIT_COMMITTER_EMAIL=email)
    return subprocess.run(["git", "-c", "commit.gpgsign=false", *args], cwd=cwd, env=env,
                          capture_output=True, text=True, check=check)


def commit(repo, message, email=KURAGE):
    git(repo, "commit", "--allow-empty", "--no-verify", "-m", message, email=email)


def test_pre_push_refuses_force_push_over_unfetched_remote(tmp_path):
    remote, mine, theirs = tmp_path / "remote.git", tmp_path / "mine", tmp_path / "theirs"
    git(tmp_path, "init", "--bare", "-b", "main", str(remote))
    git(tmp_path, "clone", str(remote), str(mine))
    commit(mine, "base")
    git(mine, "push", "--no-verify", "origin", "HEAD:main")
    git(tmp_path, "clone", str(remote), str(theirs))
    commit(theirs, "moved on")
    git(theirs, "push", "--no-verify", "origin", "HEAD:main")
    moved = git(remote, "rev-parse", "main").stdout

    commit(mine, "wrong identity", email="personal@example.com")
    push = git(mine, "-c", f"core.hooksPath={HOOKS}", "push", "--force", "origin", "HEAD:main", check=False)
    assert push.returncode != 0
    assert "run git fetch" in push.stderr
    assert git(remote, "rev-parse", "main").stdout == moved

    # After a fetch, a correctly authored force-push still goes through.
    git(mine, "reset", "--hard", "HEAD~1")
    commit(mine, "right identity")
    git(mine, "fetch", "origin")
    push = git(mine, "-c", f"core.hooksPath={HOOKS}", "push", "--force", "origin", "HEAD:main", check=False)
    assert push.returncode == 0, push.stderr
