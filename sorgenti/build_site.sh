#!/bin/bash
set -e
cd /home/claude/gestionale
OUT=/home/claude/gestionale-site
mkdir -p $OUT/.github/workflows
printf '@tailwind base;@tailwind components;@tailwind utilities;' > src/in.css
npx --yes tailwindcss@3.4.17 -c tailwind.config.js -i src/in.css -o src/out.css --minify 2>&1 | tail -1
echo 'const DEMO={marco:[],famiglia:[],sw:[]};' > src/demo_stub.js
{
 echo '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
 echo '<meta name="theme-color" content="#ffffff"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Conti di casa"><meta name="apple-mobile-web-app-status-bar-style" content="default">'
 echo '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-192.png"><link rel="icon" href="icon-192.png">'
 grep -v 'claude:viewport-fit-sides' src/head.html
 echo '<style>'; cat src/out.css; echo '</style>'
 echo '</head><body><div id="root"></div>'
 echo '<script src="config.js"></script>'
 echo '<script src="https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js"></script>'
 echo '<script src="https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js"></script>'
 echo '<script src="https://cdn.jsdelivr.net/npm/htm@3.1.1/dist/htm.umd.js"></script>'
 echo '<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>'
 echo '<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>'
 echo '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>'
 echo '<script src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"></script>'
 echo '<script>'; cat src/demo_stub.js src/cloud.js src/app.js; echo '</script></body></html>'
} > $OUT/index.html
wc -c $OUT/index.html
