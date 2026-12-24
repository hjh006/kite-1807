import { build } from "esbuild";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const licenses = new Set();
for (const pkg of ["react", "react-dom", "scheduler"]) {
  licenses.add((await readFile("node_modules/" + pkg + "/LICENSE", "utf8")).trim());
}
await mkdir("dist", { recursive: true });
const result = await build({
  metafile: true,
  entryPoints: ["web/main.jsx"],
  bundle: true,
  minify: true,
  platform: "browser",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  target: ["chrome100", "safari15"],
  legalComments: "eof",
  banner: { js: "/*! React, React DOM, scheduler\n" + [...licenses].join("\n\n") + "\n*/" },
  outfile: "dist/bundle.js",
});
for (const name of Object.keys(result.metafile.inputs)) {
  const local = ["web/main.jsx", "web/art.jsx"].includes(name);
  const approved = ["react", "react-dom", "scheduler"].some(n => name.startsWith("node_modules/" + n + "/"));
  if (!local && !approved) throw new Error("Review new bundle source: " + name);
}
for (const file of ["app.css", "index.html"]) {
  await copyFile("web/" + file, "dist/" + file);
}
for (const file of ["index.html", "bundle.js", "app.css"]) {
  const bytes = await readFile("dist/" + file);
  console.log(file, bytes.length, "bytes,", gzipSync(bytes).length, "bytes gzip estimate");
}
