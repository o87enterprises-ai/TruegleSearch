#!/bin/bash
# Rebuilds public/doom/{engine.js,index.wasm,index.data}. Run inside Docker, from a checkout of
# https://github.com/GMH-Code/Dwasm at ddf0347a4fc115b11ffb1c5710768b7c47c46698:
#   docker run --rm -v <dwasm>:/src:ro -v <out>:/out -v <this file>:/build.sh:ro emscripten/emsdk:7.0.1 bash /build.sh
# Then copy index.js to engine.js, plus index.wasm and index.data.
set -e
apt-get update -qq && apt-get install -y -qq build-essential cmake libsdl2-dev >/dev/null

# Native pass: only to generate prboomx.wad, which the engine needs.
cp -r /src /tmp/native && mkdir -p /tmp/native/build_native && cd /tmp/native/build_native
cmake .. -DCMAKE_BUILD_TYPE=Release >/dev/null 2>&1 && make -j8 >/tmp/native.log 2>&1 || tail -20 /tmp/native.log

cp -r /src /tmp/web
cp "$(find /tmp/native/build_native -name prboomx.wad | head -1)" /tmp/web/wasm/fs/prboomx.wad
cp /tmp/web/wasm/fs/defaults/prboomX.cfg /tmp/web/wasm/fs/
# FS + run dependencies let boot.js supply the game data; no eval, for the site's CSP.
sed -i 's/-sUSE_SDL=2 \\/-sUSE_SDL=2 -sEXPORTED_RUNTIME_METHODS=FS,addRunDependency,removeRunDependency -sDYNAMIC_EXECUTION=0 \\/' /tmp/web/CMakeLists.txt
mkdir -p /tmp/web/build && cd /tmp/web/build
emcmake cmake .. -DCMAKE_BUILD_TYPE=Release >/dev/null && emmake make -j8
cp index.js index.wasm index.data /out/
