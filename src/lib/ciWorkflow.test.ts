import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const pages = readFileSync(new URL('../../.github/workflows/pages.yml', import.meta.url), 'utf8');
const count = (text: string, needle: string) => text.split(needle).length - 1;

/** Steps of one job as text, from its `  id:` line up to the next job. */
function job(text: string, id: string): string {
  const start = text.indexOf(`\n  ${id}:\n`);
  expect(start, `job ${id}`).toBeGreaterThan(-1);
  const next = text.slice(start + 1).search(/\n  [a-z][a-z-]*:\n/);
  return next < 0 ? text.slice(start) : text.slice(start, start + 1 + next);
}

describe('MW-138 one tested build is the published build', () => {
  it('builds the site once for the checks and the publication together', () => {
    expect(count(ci, 'npm run build')).toBe(1);
    expect(job(ci, 'test-and-build')).toContain('npm run build');
    expect(pages).not.toMatch(/npm (ci|run build)|vite build/);
  });

  it('hands the build to later jobs with a digest taken right after building', () => {
    const build = job(ci, 'test-and-build');
    const order = ['npm test', 'npm run build', 'dist-digest.sh dist', 'actions/upload-artifact@'].map(step => build.indexOf(step));
    expect(order.every(index => index > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(build).toMatch(/outputs:\n\s+dist_sha256: \$\{\{ steps\.digest\.outputs\.dist_sha256 \}\}/);
    expect(ci).toMatch(/workflow_call:\n\s+outputs:\n\s+dist_sha256:[\s\S]*?value: \$\{\{ jobs\.test-and-build\.outputs\.dist_sha256 \}\}/);
  });

  it('checks the downloaded build against that digest before any browser test', () => {
    const browser = job(ci, 'browser');
    expect(browser).toMatch(/needs: \[test-and-build, perubahan\]/);
    expect(browser).not.toContain('npm run build');
    const order = ['actions/download-artifact@', 'dist-digest.sh dist "$DIUJI"', 'npm run preview', 'python tests/'].map(step => browser.indexOf(step));
    expect(order.every(index => index > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(browser).toContain('DIUJI: ${{ needs.test-and-build.outputs.dist_sha256 }}');
  });

  it('publishes that same build, checked again, and only adds the release manifest afterwards', () => {
    const site = job(pages, 'build');
    expect(site).toMatch(/needs: verify/);
    const order = ['actions/download-artifact@', 'dist-digest.sh dist "$DIUJI"', 'dist/BUILD_INFO.json', 'actions/upload-pages-artifact@'].map(step => site.indexOf(step));
    expect(order.every(index => index > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(site).toContain('DIUJI: ${{ needs.verify.outputs.dist_sha256 }}');
    expect(job(pages, 'deploy')).toMatch(/needs: build/);
  });
});

describe('MW-138 browser tests split into a matrix', () => {
  const browser = job(ci, 'browser');
  const groups = [...browser.matchAll(/\n {12}(\d+)\)\n([\s\S]*?)\n {14};;/g)].map(match => ({ id: Number(match[1]), body: match[2] }));
  const runs = groups.flatMap(group => [...group.body.matchAll(/python tests\/(\w+\.py)( --mobile)?/g)].map(match => match[1] + (match[2] ?? '')));

  it('runs every engine against every group', () => {
    expect(browser).toMatch(/browser: \[chromium, firefox, webkit\]/);
    const listed = /kelompok: \[([\d, ]+)\]/.exec(browser)?.[1].split(',').map(Number);
    expect(listed).toEqual(groups.map(group => group.id));
    expect(groups.length).toBeGreaterThan(1);
    expect(browser).toMatch(/\n {12}\*\)\n\s+echo "::error::[^\n]*\n\s+exit 1/);
    expect(browser).toContain('fail-fast: false');
  });

  it('runs each suite exactly once per engine; none is lost between groups', () => {
    // Not suites of their own: shared helpers, modules whose cases run inside another suite, and a manual visual check.
    const notInCi = ['browser_support.py', 'full_backup_browser.py', 'offline_browser.py', 'visual_browser.py'];
    const suites = readdirSync(new URL('../../tests', import.meta.url)).filter(name => /browser.*\.py$/.test(name) && !notInCi.includes(name));
    expect([...runs].sort()).toEqual([...suites, 'source_browser.py --mobile'].sort());
    expect(count(browser, 'python tests/')).toBe(runs.length);
  });

  it('still runs the modules without a line of their own, through the suites that import them', () => {
    const suite = (name: string) => readFileSync(new URL(`../../tests/${name}`, import.meta.url), 'utf8');
    expect(suite('ux_browser.py')).toMatch(/from offline_browser import offline_cases/);
    expect(suite('category_browser.py')).toMatch(/from full_backup_browser import category_suite_case/);
    expect(runs).toContain('ux_browser.py');
    expect(runs).toContain('category_browser.py');
  });

  it('runs exactly the suites, in the same order, that ci.yml ran on every engine before MW-138', () => {
    // The browser step of ci.yml on main (c39145f) just before this change; Chromium also ran performance_browser.py last.
    const before = [
      'browser_smoke.py', 'recovery_browser.py', 'ux_browser.py', 'theme_browser.py', 'category_browser.py',
      'keyword_pack_browser.py', 'confirmed_mapping_browser.py', 'bank_description_browser.py', 'bank_auto_browser.py',
      'bank_review_browser.py', 'wallet_browser.py', 'currency_import_browser.py', 'jago_browser.py', 'cashflow_browser.py',
      'source_browser.py', 'source_browser.py --mobile', 'backfill_browser.py', 'kerangka_browser.py', 'performance_browser.py',
    ];
    expect(runs).toEqual(before);
  });

  it('keeps the timing test on Chromium only, with the CI budgets', () => {
    expect(browser).toMatch(/if \[ "\$BROWSER" = chromium \]; then\n\s+python tests\/performance_browser\.py [^\n]*--median-budget-ms 7000 --frame-budget-ms 350\n/);
  });
});

describe('MW-139 browser tests skipped only for documentation-only pull requests', () => {
  it('works out the kind of change from the merge the pull request would make, removals included', () => {
    const kind = job(ci, 'perubahan');
    expect(kind).toContain('fetch-depth: 2');
    expect(kind).toContain('persist-credentials: false');
    expect(kind).toMatch(/if \[ "\$PERISTIWA" = pull_request \]/);
    expect(kind).toContain('git diff --name-only --no-renames HEAD^1 HEAD');
    expect(kind).toContain('node .github/scripts/hanya-dokumen.mjs');
    // Anything other than a pull request (push, workflow_call from pages.yml, manual run) stays `false`.
    expect(kind).toMatch(/hasil=false\n/);
    expect(kind).toMatch(/hanya_dokumen: \$\{\{ steps\.jenis\.outputs\.hanya_dokumen \}\}/);
  });

  it('skips browser tests only on a pull request that changes documentation alone', () => {
    const browser = job(ci, 'browser');
    expect(browser).toMatch(/needs: \[test-and-build, perubahan\]/);
    expect(browser).toContain("if: github.event_name != 'pull_request' || needs.perubahan.outputs.hanya_dokumen != 'true'");
  });

  it('reports one check that passes only when the browser tests passed or were rightly skipped', () => {
    const gate = job(ci, 'browser-gerbang');
    expect(gate).toMatch(/needs: \[perubahan, browser\]/);
    expect(gate).toContain('if: ${{ !cancelled() }}');
    expect(gate).toContain('HASIL: ${{ needs.browser.result }}');
    expect(gate).toMatch(/if \[ "\$HASIL" = success \]; then/);
    expect(gate).toMatch(/elif \[ "\$HASIL" = skipped \] && \[ "\$PERISTIWA" = pull_request \] && \[ "\$PERUBAHAN" = success \] && \[ "\$HANYA_DOKUMEN" = true \]; then/);
    expect(gate).toMatch(/else\n\s+echo "::error::[^\n]*\n\s+exit 1/);
  });

  it('never skips the browser tests on the way to publication', () => {
    // pages.yml calls ci.yml on a push to main, where the event is `push`, never `pull_request`.
    expect(pages).toMatch(/on:\n\s+push:\n\s+branches: \[main\]/);
    expect(pages).not.toMatch(/pull_request/);
    expect(pages).toMatch(/uses: \.\/\.github\/workflows\/ci\.yml/);
    expect(ci).not.toMatch(/paths-ignore|paths:/);
  });
});

describe('MW-140b actions stay pinned', () => {
  it('refers to every external action by commit', () => {
    const uses = [...(ci + pages).matchAll(/uses: (\S+)/g)].map(match => match[1]);
    expect(uses.length).toBeGreaterThan(10);
    for (const reference of uses) expect(reference).toMatch(/^(\.\/\.github\/workflows\/[\w-]+\.yml|[\w-]+\/[\w-]+@[0-9a-f]{40})$/);
  });
});
