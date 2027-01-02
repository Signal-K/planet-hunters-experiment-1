# Gzip-only fallback
The retained decoder is tree-shaken **gunzipSync only**, fflate 0.8.4 (MIT, Arjun
Barrett). It is loaded dynamically only if native DecompressionStream is absent
or rejects trusted same-origin mesh bytes. No ZIP parsing, CDN or npm runtime
dependency. LICENSE is copied unchanged and shipped with the decoder.

Registry tarball sha256:
fb742a2bbbd6a68afe814a60ae109e18433e2fee4a6a4980f3dec0141306c952
(NPM sha512 integrity:
31zLjOeUJqsPvFbeH42HtJbWsD1yuoqmx8qkBr34rC7FbWbN8R8wdFydoXLcT2zM+LjOdXZxUQ6e7lcub5vuoQ==).
Original package esm/browser.js sha256:
5b481cfde32ce03ade6f88e8be3561ffacb56962ae4451da4506b0ed3a6c378c.
Bundle sha256:
5def59f7edecbb9658fe77887fd5da4e8dcaa6bd6c1ab0aa6127934f06816eca.

Reproduce in a temporary directory:
```sh
npm pack fflate@0.8.4
tar -xzf fflate-0.8.4.tgz
printf 'export {gunzipSync} from "./package/esm/browser.js";\n' > gzip-only.js
npm exec --yes --package esbuild@0.28.2 -- esbuild gzip-only.js --bundle --minify --format=esm --platform=browser --target=es2018 --legal-comments=none --outfile=fflate-gunzip-0.8.4.js
sha256sum fflate-gunzip-0.8.4.js
```
Original upstream: https://github.com/101arrowz/fflate/releases/tag/v0.8.4 (release
documentation https://github.com/101arrowz/fflate/releases).
