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
    const order = ['actions/download-artifact@', 'dist-digest.sh dist "$DIUJI"', 'npm run preview', 'node scripts/suite-browser.mjs'].map(step => browser.indexOf(step));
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
  const list = JSON.parse(readFileSync(new URL('../../tests/daftar-suite.json', import.meta.url), 'utf8')) as {
    kelompok: { id: number; suite: { berkas: string; argumen?: string[]; browser?: string[] }[] }[];
  };
  const groups = list.kelompok;
  const engines = ['chromium', 'firefox', 'webkit'];
  /** What one engine runs across all groups, in order: file name plus `--mobile` when given. */
  const runsOn = (engine: string) => groups.flatMap(group => group.suite
    .filter(suite => (suite.browser ?? engines).includes(engine))
    .map(suite => suite.berkas + (suite.argumen?.includes('--mobile') ? ' --mobile' : '')));
  const runs = runsOn('chromium');

  it('runs every engine against every group', () => {
    expect(browser).toMatch(/browser: \[chromium, firefox, webkit\]/);
    const listed = /kelompok: \[([\d, ]+)\]/.exec(browser)?.[1].split(',').map(Number);
    expect(listed).toEqual(groups.map(group => group.id));
    expect(groups.length).toBeGreaterThan(1);
    expect(browser).toContain('fail-fast: false');
  });

  it('MW-142b reads the suites from the one list instead of naming them in ci.yml', () => {
    expect(browser).toContain('KELOMPOK: ${{ matrix.kelompok }}');
    expect(browser).toContain('BROWSER: ${{ matrix.browser }}');
    expect(count(browser, 'node scripts/suite-browser.mjs "$KELOMPOK" "$BROWSER" "$out"')).toBe(1);
    expect(ci).not.toMatch(/python tests\//);
  });

  it('runs each suite exactly once per engine; none is lost between groups', () => {
    // Not suites of their own: shared helpers, modules whose cases run inside another suite, and a manual visual check.
    const notInCi = ['browser_support.py', 'full_backup_browser.py', 'offline_browser.py', 'visual_browser.py'];
    const suites = readdirSync(new URL('../../tests', import.meta.url)).filter(name => /browser.*\.py$/.test(name) && !notInCi.includes(name));
    expect([...runs].sort()).toEqual([...suites, 'source_browser.py --mobile'].sort());
    for (const engine of ['firefox', 'webkit']) {
      expect([...runsOn(engine)].sort()).toEqual([...suites, 'source_browser.py --mobile'].filter(name => name !== 'performance_browser.py').sort());
    }
  });

  it('still runs the modules without a line of their own, through the suites that import them', () => {
    const suite = (name: string) => readFileSync(new URL(`../../tests/${name}`, import.meta.url), 'utf8');
    expect(suite('ux_browser.py')).toMatch(/from offline_browser import offline_cases/);
    expect(suite('category_browser.py')).toMatch(/from full_backup_browser import category_suite_case/);
    expect(runs).toContain('ux_browser.py');
    expect(runs).toContain('category_browser.py');
  });

  it('runs exactly the suites, in the same order, that ci.yml ran on every engine before MW-138, plus later suites', () => {
    // The browser step of ci.yml on main (c39145f) just before this change; Chromium also ran performance_browser.py last.
    const before = [
      'browser_smoke.py', 'recovery_browser.py', 'ux_browser.py', 'theme_browser.py', 'category_browser.py',
      'keyword_pack_browser.py', 'confirmed_mapping_browser.py', 'bank_description_browser.py', 'bank_auto_browser.py',
      'bank_review_browser.py', 'wallet_browser.py', 'currency_import_browser.py', 'jago_browser.py', 'cashflow_browser.py',
      'source_browser.py', 'source_browser.py --mobile', 'backfill_browser.py', 'kerangka_browser.py', 'performance_browser.py',
    ];
    // Suites added after MW-138 run just before the timing test: MW-260 tablet_browser.py.
    const now = [...before.slice(0, -1), 'tablet_browser.py', 'performance_browser.py'];
    expect(runs).toEqual(now);
    expect(runsOn('webkit')).toEqual(now.slice(0, -1));
  });

  it('keeps the timing test on Chromium only, with the CI budgets', () => {
    const timing = groups.flatMap(group => group.suite).filter(suite => suite.berkas === 'performance_browser.py');
    expect(timing).toEqual([expect.objectContaining({
      browser: ['chromium'],
      argumen: ['--median-budget-ms', '7000', '--frame-budget-ms', '350'],
    })]);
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

describe('MW-151b zizmor blocks a workflow with security findings', () => {
  const config = new URL('../../.github/zizmor.yml', import.meta.url);

  it('fails the run on a finding instead of only warning', () => {
    const audit = job(ci, 'zizmor');
    expect(audit).not.toContain('continue-on-error');
    expect(audit).not.toContain('::warning::');
    expect(audit).toContain('zizmor==1.33.1');
    expect(audit).toMatch(/zizmor" --offline --config \.github\/zizmor\.yml \.github\//);
    expect(audit).toContain('persist-credentials: false');
  });

  it('keeps the publication behind the same check, since pages.yml runs all of ci.yml first', () => {
    expect(pages).toMatch(/verify:\n[\s\S]*?uses: \.\/\.github\/workflows\/ci\.yml/);
    expect(job(pages, 'build')).toContain('needs: verify');
  });

  it('does not leave the GitHub token in the checked-out repository', () => {
    const checkouts = [...(ci + pages).matchAll(/uses: actions\/checkout@\S+[^\n]*\n((?:\s+(?:with:|[\w-]+: [^\n]*|#[^\n]*)\n)*)/g)];
    expect(checkouts.length).toBe(5);
    for (const [, options] of checkouts) expect(options).toContain('persist-credentials: false');
  });

  it('gives a written reason for every finding it ignores', () => {
    const text = readFileSync(config, 'utf8');
    const ignored = [...text.matchAll(/^ {2}([\w-]+):\n/gm)].map(match => match[1]);
    expect(ignored).toEqual(['self-repository']);
    for (const rule of ignored) {
      const block = text.slice(text.indexOf(`  ${rule}:\n`));
      expect(block.split('\n').slice(1, 4).join('\n')).toMatch(/#\s*Alasan:/);
    }
  });
});

describe('MW-152c knip blocks unused files, exports and dependencies', () => {
  const config = JSON.parse(readFileSync(new URL('../../knip.json', import.meta.url), 'utf8')) as Record<string, unknown>;

  it('runs knip in the build job, before the build, without letting a finding through', () => {
    const build = job(ci, 'test-and-build');
    expect(build).toMatch(/- name: Periksa kode yang tidak terpakai \(knip\)\n\s+run: npm run knip\n/);
    expect(build.indexOf('run: npm run knip')).toBeGreaterThan(build.indexOf('run: npm ci'));
    expect(build.indexOf('run: npm run knip')).toBeLessThan(build.indexOf('run: npm run build'));
    expect(build).not.toContain('continue-on-error');
  });

  it('exits non-zero on a finding: the npm script passes no flag that hides one', () => {
    const scripts = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).scripts as Record<string, string>;
    expect(scripts.knip).toBe('knip');
  });

  it('checks the app source without switching any rule off', () => {
    expect(config).toEqual({ project: ['src/**/*.{ts,tsx}'] });
  });
});

describe('MW-156b dependency-cruiser blocks new architecture violations', () => {
  const scripts = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).scripts as Record<string, string>;
  const known = JSON.parse(
    readFileSync(new URL('../../.dependency-cruiser-known-violations.json', import.meta.url), 'utf8'),
  ) as { type: string; rule: { name: string } }[];

  it('runs the architecture check in the build job, before the build, without letting a finding through', () => {
    const build = job(ci, 'test-and-build');
    expect(build).toMatch(/- name: Periksa aturan arsitektur \(dependency-cruiser\)\n\s+run: npm run arsitektur\n/);
    expect(build.indexOf('run: npm run arsitektur')).toBeGreaterThan(build.indexOf('run: npm ci'));
    expect(build.indexOf('run: npm run arsitektur')).toBeLessThan(build.indexOf('run: npm run build'));
    expect(build).not.toContain('continue-on-error');
  });

  it('ignores only the recorded baseline, not every violation', () => {
    expect(scripts.arsitektur).toBe(
      'depcruise --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json src',
    );
    expect(scripts['arsitektur:susutkan']).toContain('--baseline-mode shrink-only');
  });

  it('keeps the baseline to the 19 cycles that existed before the gate', () => {
    expect(known.length).toBeLessThanOrEqual(19);
    for (const violation of known) {
      expect(violation.type).toBe('cycle');
      expect(violation.rule.name).toBe('tanpa-siklus');
    }
  });

  it('only warns when the code map is stale', () => {
    const build = job(ci, 'test-and-build');
    expect(build).toContain('if ! npm run peta-kode -- --periksa; then');
    expect(build).toContain('::warning::');
  });
});

describe('MW-155c screenshot comparison of main and the pull request, as a report only', () => {
  const url = new URL('../../.github/workflows/visual.yml', import.meta.url);
  const visual = () => readFileSync(url, 'utf8');

  it('runs only on pull requests, with a read-only token and no fork-writable trigger', () => {
    const text = visual();
    expect(text).toMatch(/^on:\n {2}pull_request:\n {4}branches: \[main\]\n\n/m);
    expect(text).not.toMatch(/pull_request_target|workflow_run|workflow_call|push:|secrets\./);
    expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(text).not.toMatch(/: write/);
    expect(count(text, 'permissions:')).toBe(1);
    expect(text).toMatch(/cancel-in-progress: true/);
  });

  it('stays off the publication path: pages.yml and ci.yml never run it', () => {
    expect(pages).not.toContain('visual.yml');
    expect(ci).not.toContain('visual.yml');
    expect(ci).not.toContain('visual_browser.py');
  });

  it('never fails the pull request because pixels changed', () => {
    const text = visual();
    expect(text).toContain('continue-on-error: true');
    expect(text).not.toMatch(/exit 1/);
    expect(text).toContain('node .github/scripts/laporan-visual.mjs "$HASIL"');
    expect(text).toMatch(/actions\/upload-artifact@[0-9a-f]{40}/);
  });

  it('compares the merge result with its own main parent, using the same script for both', () => {
    const text = visual();
    expect(text).toContain('fetch-depth: 2');
    expect(text).toContain('git worktree add --detach "$MAIN" HEAD^1');
    expect(text).toContain('cp -R tests "$MAIN/tests"');
    const order = ['ambil "$MAIN" 4174 acuan', 'ambil . 4175 kandidat "$HASIL/acuan"'].map(step => text.indexOf(step));
    expect(order.every(index => index > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).toContain('node .github/scripts/hanya-dokumen.mjs');
  });

  it('pins every action by commit and keeps the token out of the checkout', () => {
    const text = visual();
    const uses = [...text.matchAll(/uses: (\S+)/g)].map(match => match[1]);
    expect(uses.length).toBeGreaterThan(3);
    for (const reference of uses) expect(reference).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/);
    expect(text).toContain('persist-credentials: false');
    expect(text).not.toMatch(/run:[^\n]*\$\{\{/);
    // Multi-line run blocks are not caught by the line check above, so list every expression in the file:
    // none of them may sit inside a shell script, and none may read pull request text such as the title.
    const expressions = text.split('\n').filter(line => line.includes('${{')).map(line => line.trim());
    expect(expressions).toEqual([
      'group: uangku-visual-pr-${{ github.event.pull_request.number }}',
      'HASIL: ${{ runner.temp }}/perbandingan-tampilan',
      'path: ${{ runner.temp }}/perbandingan-tampilan',
    ]);
  });
});
