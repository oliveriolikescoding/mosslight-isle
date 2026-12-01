#!/usr/bin/env python3
"""Build playable.html: a single-file, file://-friendly test version of
Mosslight Isle. Inlines every game/src/*.js module (imports/exports
stripped) into game/index.html and appends a pixel-styled mobile D-pad.

This file is for TESTING ONLY. The make.fun entry stays the modular
game/ folder; do not submit playable.html.

The D-pad and the TAP TO START badge are skipped when the page is
opened with ?shot=, so screenshot frames stay pixel-identical to the
modular version (no overlay in the shot).
"""
import re
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "game" / "src"
ORDER = ["config.js", "random.js", "world.js", "input.js", "sfx.js",
         "bgm.js", "render.js", "shots.js", "main.js"]

DPAD = """
(function(){
  if (new URLSearchParams(window.location.search).has('shot')) return;
  var pad = document.createElement('div');
  pad.style.cssText = 'position:fixed;left:12px;bottom:12px;display:grid;grid-template-columns:repeat(3,52px);grid-template-rows:repeat(3,52px);gap:6px;z-index:10;';
  function mk(label, code){
    var b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'font:700 20px "Courier New",monospace;border:2px solid #1E1B18;background:#2E2A26;color:#FFFDF4;box-shadow:3px 3px 0 #1E1B18;padding:0;';
    if (code) {
      b.addEventListener('pointerdown', function(e){ e.preventDefault(); window.dispatchEvent(new KeyboardEvent('keydown', {code: code})); });
      b.addEventListener('pointerup', function(){ window.dispatchEvent(new KeyboardEvent('keyup', {code: code})); });
      b.addEventListener('pointerleave', function(){ window.dispatchEvent(new KeyboardEvent('keyup', {code: code})); });
      b.addEventListener('pointercancel', function(){ window.dispatchEvent(new KeyboardEvent('keyup', {code: code})); });
    }
    return b;
  }
  function empty(){ return document.createElement('span'); }
  pad.appendChild(empty());
  pad.appendChild(mk('^', 'KeyW'));
  pad.appendChild(empty());
  pad.appendChild(mk('<', 'KeyA'));
  pad.appendChild(mk('o', null));
  pad.appendChild(mk('>', 'KeyD'));
  pad.appendChild(empty());
  pad.appendChild(mk('v', 'KeyS'));
  pad.appendChild(empty());
  document.body.appendChild(pad);
  var badge = document.createElement('div');
  badge.textContent = 'TAP TO START - D-PAD TO MOVE';
  badge.style.cssText = "position:fixed;right:12px;bottom:12px;background:#2E2A26;color:#FFFDF4;padding:8px 12px;font:700 13px 'Courier New',monospace;z-index:10;border:2px solid #1E1B18;";
  document.body.appendChild(badge);
})();
"""

def strip_module_syntax(txt, name):
    txt = re.sub(r"^import\b.*?;\s*\n", "", txt, flags=re.M | re.S)
    txt = re.sub(r"^export\s+(const|let|var|function|class)\s", r"\1 ", txt, flags=re.M)
    txt = re.sub(r"^export\s*\{[^}]*\}\s*;?\n", "", txt, flags=re.M)
    assert "import " not in txt and "export " not in txt, f"leftover module syntax in {name}"
    return txt

def main():
    parts = []
    for name in ORDER:
        txt = (SRC / name).read_text()
        parts.append("\n// ---- " + name + " ----\n" + strip_module_syntax(txt, name))
    bundle = "\n".join(parts)
    html = (HERE / "game" / "index.html").read_text()
    inline = "<script>\n" + bundle + "\n</script>\n<script>\n" + DPAD + "\n</script>"
    new_html = html.replace('<script type="module" src="./src/main.js"></script>', inline)
    out = HERE / "playable.html"
    out.write_text(new_html)
    print(f"wrote {out} ({len(new_html)} bytes)")

if __name__ == "__main__":
    main()
