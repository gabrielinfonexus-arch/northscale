// Builds the NorthScale Meta dashboard into ONE self-contained HTML file:
//   node artifact/build.mjs  ->  artifact/dist/index.html
// The page is published as a Claude artifact (see artifact/README.md).
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, "src");
const read = (f) => readFileSync(join(src, f), "utf8");

const css = read("styles.css");
const body = read("body.html");
const head = read("head.html");
const js = readdirSync(src)
  .filter((f) => /^\d\d-.*\.js$/.test(f))
  .sort()
  .map((f) => `// ---- ${f} ----\n${read(f)}`)
  .join("\n");

// One script, last in <body>, wrapped in a block so nothing leaks to window by accident.
const script = `<script>\n{\n"use strict";\n${js}\n}\n</script>`;
if (script.includes("</script", 10) && script.indexOf("</script") !== script.length - "</script>".length) {
  throw new Error("A source file contains </script, which would end the inline script early.");
}
const html = head.replace("/*STYLES*/", css) + body + script + "\n</body>\n</html>\n";
mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(join(root, "dist", "index.html"), html);
writeFileSync(join(root, "dist", "app.js"), `{\n"use strict";\n${js}\n}\n`); // for node --check only
console.log(`built dist/index.html (${(html.length / 1024).toFixed(1)} KB)`);
