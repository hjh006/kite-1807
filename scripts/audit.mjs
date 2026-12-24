// Run after npm ci and npm run build. Purely local, no registry or Docker access.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const read = path => readFileSync(path, "utf8");
const json = path => JSON.parse(read(path));
const digest = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const report = json("docs/dependencies.json");
for (const [path, hash] of Object.entries(report.locks)) assert.equal(digest(path), hash, path);

const lock = json("package-lock.json").packages;
const app = json("package.json");
for (const key of ["dependencies", "devDependencies"]) assert.deepEqual(app[key], lock[""][key]);
assert.deepEqual(Object.keys(app.devDependencies), ["playwright-core"]);
assert.equal(Object.keys(lock).length, Object.keys(report.npm).length + 1);
for (const [name, meta] of Object.entries(report.npm)) {
  const info = lock["node_modules/" + name];
  assert.equal(info.version, meta.version, name);
  assert.equal(info.license, meta.license, name);
  assert.ok(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "PostgreSQL"].includes(info.license));
  assert.match(info.integrity, /^sha512-/);
  assert.equal(new URL(info.resolved).origin, "https://registry.npmjs.org");
  assert.equal(Boolean(info.dev), meta.category === "qa", name);
  if (info.optional && (!info.os.includes(process.platform) || !info.cpu.includes(process.arch))) continue;
  if (info.dev && !existsSync("node_modules/" + name)) continue;
  const installed = json("node_modules/" + name + "/package.json");
  assert.equal(installed.version, meta.version, name);
  assert.equal(installed.license, meta.license, name);
}
if (existsSync("node_modules/playwright-core")) {
  for (const [path, hash] of Object.entries(report.qaNoticeHashes))
    assert.equal(digest("node_modules/playwright-core/" + path), hash, path);
  console.log("QA notices checked, including ISC and BlueOak-1.0.0 components in Playwright.");
} else {
  console.log("No Playwright installed. QA notice files not checked locally.");
}
const requirements = read("requirements.txt").split("\n").filter(s => /^[a-z]/.test(s));
assert.equal(requirements.length, Object.keys(report.python).length);
for (const line of requirements) {
  const [name, version] = line.split(/\s+/)[0].split("==");
  const dep = report.python[name];
  assert.equal(dep.version, version);
  if (name === "typing-extensions") assert.equal(dep.license, "PSF-2.0");
  else assert.ok(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "PostgreSQL"].includes(dep.license));
}
console.log("Locks OK:", Object.keys(report.npm).length, "npm,", requirements.length, "Python. PSF-2.0 exception unresolved.");

const compose = json("compose.yaml"); // JSON is a subset of YAML, no YAML dependency needed here.
assert.deepEqual(Object.keys(compose), ["services"]);
assert.deepEqual(Object.keys(compose.services), ["kite"]);
const svc = compose.services.kite;
assert.deepEqual(Object.keys(svc).sort(), ["build","cap_drop","healthcheck","ports","read_only","security_opt","tmpfs","user"]);
assert.deepEqual(svc.ports, ["127.0.0.1:8207:8207"]);
assert.equal(svc.build, ".");
assert.equal(svc.user, "10001:10001");
assert.equal(svc.read_only, true);
assert.deepEqual(svc.cap_drop, ["ALL"]);
assert.deepEqual(svc.security_opt, ["no-new-privileges:true"]);
assert.deepEqual(svc.tmpfs, ["/tmp:size=16m,mode=1777"]);
assert.deepEqual(svc.healthcheck.test.slice(0,4), ["CMD","python","-B","-c"]);
assert.ok(svc.healthcheck.test[4].includes("http://127.0.0.1:8207/api/v1/health"));
const docker = read("Dockerfile").trim().split("\n");
assert.equal(docker.filter(s=>s.startsWith("FROM ")).length, 2);
assert.ok(docker.some(s=>s.startsWith("RUN npm ci --omit=dev --ignore-scripts ")));
assert.ok(docker.some(s=>s.includes("pip install --no-cache-dir --require-hashes --only-binary=:all:")));
assert.deepEqual(docker.filter(s=>s.startsWith("COPY ")), [
  "COPY package.json package-lock.json ./",
  "COPY scripts/build.mjs ./scripts/build.mjs",
  "COPY web/app.css web/main.jsx web/art.jsx web/index.html ./web/",
  "COPY requirements.txt ./",
  "COPY --chown=10001:10001 server/__init__.py server/main.py ./server/",
  "COPY --chown=10001:10001 --from=ui /build/dist/ ./dist/",
]);
assert.deepEqual(docker.slice(-3,-1), ["USER 10001:10001","EXPOSE 8207"]);
assert.deepEqual(JSON.parse(docker.at(-1).slice(4)), [
  "python","-B","-m","uvicorn","server.main:app","--host","0.0.0.0","--port","8207",
  "--no-access-log","--no-proxy-headers"
]);
assert.ok(read(".dockerignore").startsWith("**\n"));
for (const path of ["web/app.css","web/main.jsx","web/art.jsx","web/index.html","server/__init__.py","server/main.py","scripts/build.mjs"]) {
  assert.ok(read(".dockerignore").split("\n").includes("!" + path));
  assert.ok(read(path).trim().length > 0, path);
}
console.log("Compose and Dockerfile static checks OK. Image build and container startup NOT tested by this check.");
for (const path of ["index.html", "app.css"]) assert.equal(digest("web/" + path), digest("dist/" + path));
const bundle = read("dist/bundle.js");
for (const name of ["react", "react-dom", "scheduler"]) {
  assert.ok(bundle.includes(read("node_modules/" + name + "/LICENSE").trim()));
}
console.log("Built assets and bundled React notices OK.");
