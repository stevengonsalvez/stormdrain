#!/bin/sh
# Concatenate src/ into the single self-contained page that gets published as the artifact.
cd "$(dirname "$0")" || exit 1
{ cat src/head.html; echo '<style>'; cat src/style.css; echo '</style>'; cat src/markup.html
  echo '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js" integrity="sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu" crossorigin="anonymous"></script>'
  echo '<script>'; echo '(() => {'; echo "'use strict';"; cat src/[0-9]*.js; echo '})();'; echo '</script>'; } > stormdrain.html
awk '/^<script>$/{f=1;next} /^<\/script>$/{f=0} f' stormdrain.html > /tmp/.stormdrain-check.js && node --check /tmp/.stormdrain-check.js && echo "built stormdrain.html ($(wc -c < stormdrain.html) bytes)"
