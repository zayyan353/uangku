#!/usr/bin/env bash
# MW-357a: Uangku memakai font sistem (system-ui). Di runner Linux nama itu jatuh ke DejaVu Sans, yang jauh
# lebih lebar dari font sistem HP (SF, Roboto). fontconfig diarahkan ke Inter, yang lebarnya mirip,
# supaya tes browser mengukur tata letak yang mendekati perangkat pemakai.
set -euo pipefail
mkdir -p ~/.config/fontconfig
cat > ~/.config/fontconfig/fonts.conf <<'XML'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <alias><family>system-ui</family><prefer><family>Inter</family></prefer></alias>
  <alias><family>sans-serif</family><prefer><family>Inter</family></prefer></alias>
  <alias><family>Sans</family><prefer><family>Inter</family></prefer></alias>
</fontconfig>
XML
fc-cache -f > /dev/null
echo "system-ui: $(fc-match system-ui)"
echo "sans-serif: $(fc-match sans-serif)"
