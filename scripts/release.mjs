/* global AbortSignal, console, fetch, process, setTimeout */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STABLE_VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const PRERELEASE_VERSION_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-([a-z][a-z0-9-]*)\.(0|[1-9]\d*)$/;

function parseVersion(version) {
  if (STABLE_VERSION_RE.test(version || '')) {
    return { isStable: true, distTag: 'latest' };
  }
  const match = (version || '').match(PRERELEASE_VERSION_RE);
  if (match) {
    return { isStable: false, distTag: match[4] };
  }
  return null;
}

function assertNotOlderStable(version, versions) {
  const candidate = version.split('.').map(Number);
  const higher = versions
    .filter((value) => STABLE_VERSION_RE.test(value))
    .find((value) => {
      const other = value.split('.').map(Number);
      for (let i = 0; i < 3; i += 1) {
        if (other[i] !== candidate[i]) {
          return other[i] > candidate[i];
        }
      }
      return false;
    });

  if (higher) {
    throw new Error(`已有较新稳定版本 ${higher}，阻止发布旧版本 ${version}`);
  }
}

function verifyArchive(archivePath) {
  const entries = new Set(
    execFileSync('tar', ['-tzf', archivePath], { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );

  for (const required of [
    'package/package.json',
    'package/README.md',
    'package/dist/fetch/index.js',
    'package/dist/fetch/index.cjs',
    'package/dist/fetch/index.d.ts',
    'package/dist/fetch/index.d.cts',
    'package/dist/hooks/index.js',
    'package/dist/hooks/index.cjs',
    'package/dist/hooks/index.d.ts',
    'package/dist/hooks/index.d.cts',
    'package/dist/utils/index.js',
    'package/dist/utils/index.cjs',
    'package/dist/utils/index.d.ts',
    'package/dist/utils/index.d.cts',
  ]) {
    assert.ok(entries.has(required), `发布包缺少 ${required}`);
  }
}

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const version = process.env.GITHUB_REF_NAME?.replace(/^v/, '');
const parsed = parseVersion(version);
if (!parsed) {
  throw new Error('仅支持 x.y.z 或 x.y.z-<channel>.<n> 格式的版本号');
}
if (process.env.GITHUB_REF_NAME !== `v${version}` || version !== pkg.version) {
  throw new Error('tag 与 package.json 版本不一致');
}

const registryUrl = `https://registry.npmjs.org/${encodeURIComponent(pkg.name)}`;
const runNpm = (...args) =>
  execFileSync('npm', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

async function fetchMetadata() {
  const response = await fetch(registryUrl, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    throw new Error(`无法读取 npm 包元数据：${response.status}`);
  }
  return response.json();
}

const verifyOnly = process.argv.includes('--verify-only');
const before = await fetchMetadata();
if (!verifyOnly && parsed.isStable && !before.versions[version]) {
  assertNotOlderStable(version, Object.keys(before.versions));
}

fs.mkdirSync('release', { recursive: true });
const packed = JSON.parse(
  runNpm('pack', '--json', '--ignore-scripts', '--pack-destination', 'release'),
);
const archive = path.resolve('release', packed[0].filename);
verifyArchive(archive);

if (!verifyOnly && !before.versions[version]) {
  runNpm(
    'publish',
    archive,
    '--access=public',
    `--tag=${parsed.distTag}`,
    '--registry=https://registry.npmjs.org',
  );
}

let published = before.versions[version];
for (let attempt = 0; !published && attempt < 21; attempt += 1) {
  if (attempt > 0) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  const data = await fetchMetadata();
  published = data.versions[version];
  if (!published) {
    console.log(`等待 npm 返回 ${version}：${attempt + 1}/21`);
  }
}

if (!published) {
  throw new Error(
    'npm 暂未返回目标版本，请检查 registry 中的版本状态，可使用 --verify-only 重试校验，不要重复发布同版本',
  );
}

const integrity = `sha512-${createHash('sha512').update(fs.readFileSync(archive)).digest('base64')}`;
if (published.dist.integrity !== integrity) {
  throw new Error('实际发布包与本次包的完整性不一致');
}

console.log(`已验证发布包 ${pkg.name}@${version}（tag: ${parsed.distTag}）`);
