#!/usr/bin/env bash
# The prices of every day live on a branch of their own, `catalog-data`. `main` takes
# changes from pull requests only, and a reading is not a change anybody reviews.
#
#   data-branch.sh open <remote> <dir>          puts the branch in <dir>
#   data-branch.sh store <remote> <dir> <new>   adds the files in <new>, and pushes
#
# The branch creates itself: on the first day `open` leaves an empty folder and `store`
# starts the branch with no history in common with `main`. Used by index.yml. Any remote
# git understands will do, so it can be tried with a folder on this machine.
set -euo pipefail

branch=catalog-data
action=$1 remote=$2 dir=$3

exists() {
  local status=0
  git ls-remote --exit-code --heads "$remote" "$branch" > /dev/null || status=$?
  # 2 is git's word for "no such branch". Anything else is a network or a permission, and
  # taking that for a first day would throw the whole history away.
  case $status in
    0) return 0 ;;
    2) return 1 ;;
    *)
      echo "could not ask $remote for its branches (git said $status)" >&2
      exit 1
      ;;
  esac
}

# Byte for byte: git on Windows would change the end of every line on the way out, and the
# history would not be the one that was stored.
fetch() {
  git clone --quiet --depth 1 --single-branch --branch "$branch" \
    --config core.autocrlf=false "$remote" "$dir"
}

case $action in
  open)
    if exists; then
      fetch
      echo "$branch: $(git -C "$dir" log -1 --format='%h %s')"
    else
      mkdir -p "$dir"
      echo "$branch does not exist yet. This is the first reading."
    fi
    ;;

  store)
    new=$4
    if exists; then
      fetch
    else
      git init --quiet --initial-branch "$branch" "$dir"
      git -C "$dir" config core.autocrlf false
      git -C "$dir" remote add origin "$remote"
      cat > "$dir/README.md" << 'TEXT'
# catalog-data

A workflow writes this branch once a day. Do not edit it by hand: a wrong price is fixed
in the collector that read it, or reported in an
[issue](https://github.com/Navesz/prumo/issues/new?template=price_correction.yml).

- `catalog.json`: the last reading. The
  [format](https://github.com/Navesz/prumo/blob/main/packages/catalog/README.md) is
  described with the code.
- `history.jsonl`: one line per price that changed, since the first day.

Price and model data from Prumo (<https://github.com/Navesz/prumo>), licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
TEXT
    fi

    # The history only grows. A shorter one means that this reading started from another
    # day than the one stored here, and pushing it would erase what happened in between.
    if [ -f "$dir/history.jsonl" ]; then
      kept=$(wc -c < "$dir/history.jsonl")
      if ! head -c "$kept" "$new/history.jsonl" | cmp --silent - "$dir/history.jsonl"; then
        echo "history.jsonl does not continue the one on $branch. Nothing stored." >&2
        exit 1
      fi
    fi

    cp "$new/catalog.json" "$new/history.jsonl" "$dir/"
    git -C "$dir" add --all
    if git -C "$dir" diff --cached --quiet; then
      echo "Nothing new to store."
      exit 0
    fi
    git -C "$dir" \
      -c user.name='github-actions[bot]' \
      -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
      commit --quiet --message "Prices read on $(date -u +%F)"
    git -C "$dir" push --quiet origin "$branch"
    echo "$branch: $(git -C "$dir" log -1 --format='%h %s')"
    ;;

  *)
    echo "usage: data-branch.sh open|store <remote> <dir> [<new>]" >&2
    exit 64
    ;;
esac
