"""Production-only theme gate, using fresh profiles and synthetic financial data.

Run after building and starting the matching production preview:
  python tests/theme_browser.py --output ../work/theme-browser
The report explicitly scopes contrast checks; it is not a general accessibility audit.
"""
from __future__ import annotations

import argparse
import faulthandler
import hashlib
import json
import os
from pathlib import Path
import re
import time
import traceback
from urllib.parse import urlsplit

from browser_support import (backup_action, assert_production_url, install_playwright_path,
                             launch_browser, new_page, read_document, stored_document)
install_playwright_path()
from playwright.sync_api import sync_playwright, expect
from ux_browser import CONTRAST_JS, fixture as ordinary_fixture
from source_browser import fixture as source_fixture, make_statement

FINANCIAL_KEY = 'uangku:v1'
PREFERENCES_KEY = 'uangku:preferences:v1'
THEME_KEY = 'uangku:theme:v1'
PREFERENCES = {'currency': 'IDR', 'lastWallets': {
    'IDR': 'cash', 'TRY': 'try-bank', 'USD': 'synthetic-retained-usd'}}
MISSING = object()


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


# Observe before page scripts run. oldValue retains intermediate values even if
# two attribute changes occur in the same task. Null before bootstrap is allowed.
STARTUP_JS = r'''(() => {
  const trace = window.__themeStartup = {attributes: [], frames: []};
  const record = value => { if (value !== null) trace.attributes.push(value); };
  record(document.documentElement?.getAttribute('data-theme') ?? null);
  new MutationObserver(records => {
    for (const change of records) {
      if (change.type === 'attributes' && change.target === document.documentElement) {
        record(change.oldValue); record(change.target.getAttribute('data-theme'));
      }
    }
  }).observe(document, {subtree: true, attributes: true,
      attributeOldValue: true, attributeFilter: ['data-theme']});
  requestAnimationFrame(() => {
    trace.frames.push(document.documentElement?.getAttribute('data-theme') ?? null);
    requestAnimationFrame(() => trace.frames.push(document.documentElement?.getAttribute('data-theme') ?? null));
  });
})();'''

# Use the existing text audit, scoped to the modal when its backdrop obscures the
# page. Native input values, selected option text, and placeholders need separate
# samples because they are not ordinary DOM text nodes.
TEXT_CONTRAST_JS = CONTRAST_JS.replace(
    'document.body,NodeFilter',
    "(document.querySelector('[role=dialog]') ?? document.body),NodeFilter")
CONTROL_CONTRAST_JS = r'''() => {
 const parse = text => {const n=text.match(/[\d.]+/g)?.map(Number)??[];return [...n.slice(0,3),n[3]??1];};
 const over = (fg,bg) => [0,1,2].map(i=>fg[i]*fg[3]+bg[i]*(1-fg[3]));
 const lum = rgb => rgb.map(v=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;})
   .reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const results=[],excluded={gradient:0,disabled:0,invisible:0};
 const root=document.querySelector('[role=dialog]')??document.body;
 for(const el of root.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select')) {
   if(['checkbox','radio'].includes(el.type))continue;
   const cs=getComputedStyle(el),r=el.getBoundingClientRect();
   if(!r.width||!r.height||r.bottom<0||r.top>innerHeight||cs.visibility==='hidden'||cs.display==='none'){excluded.invisible++;continue;}
   if(el.matches(':disabled,[aria-disabled=true]')){excluded.disabled++;continue;}
   const ancestors=[];for(let a=el;a;a=a.parentElement)ancestors.unshift(a);
   // A small no-repeat icon on the control itself (the select chevron) sits beside the
   // text, not under it; any other background image still makes the colour unknown.
   const iconOnly=a=>{const s=getComputedStyle(a);return a===el&&s.backgroundRepeat==='no-repeat'&&parseFloat(s.backgroundSize)<=16;};
   if(ancestors.some(a=>getComputedStyle(a).backgroundImage!=='none'&&!iconOnly(a))){excluded.gradient++;continue;}
   let bg=[255,255,255];for(const a of ancestors)bg=over(parse(getComputedStyle(a).backgroundColor),bg);
   const placeholder=!el.value&&!!el.placeholder;
   const style=placeholder?getComputedStyle(el,'::placeholder'):cs;
   const color=parse(style.color);if(placeholder)color[3]*=Number(style.opacity);
   const fg=over(color,bg),a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   const text=placeholder?el.placeholder:el.tagName==='SELECT'?el.selectedOptions[0]?.text:el.value;
   if(!text)continue;
   const large=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6667&&Number(cs.fontWeight)>=700);
   results.push({kind:placeholder?'placeholder':'control-value',text:text.slice(0,90),
     label:el.getAttribute('aria-label'),foreground:style.color,background:bg,ratio,required:large?3:4.5});
 }
 return {samples:results.length,excluded,minimum:results.length?Math.min(...results.map(x=>x.ratio)):null,
   failures:results.filter(x=>x.ratio+.01<x.required),results};
}'''


def nav(page, name):
    scope = page.locator('.sidebar' if page.locator('.sidebar').is_visible() else '.mobile-nav')
    scope.get_by_role('button', name=re.compile('^' + re.escape(name) + r'(?:\s+\d+)?$')).click()


class Case:
    def __init__(self, browser, args, name, *, width=390, scheme='light', theme=MISSING,
                 financial=None, preferences=PREFERENCES, fault=None):
        self.name, self.args, self.width = name, args, width
        self.reports, self.issues, self.errors, self.traces = [], [], [], []
        self.comparisons = 0
        self.raw = compact(ordinary_fixture()) if financial is None else financial
        self.prefs = compact(preferences)
        parts = urlsplit(args.url)
        origin = f'{parts.scheme}://{parts.netloc}'
        items = [{'name': FINANCIAL_KEY, 'value': self.raw},
                 {'name': PREFERENCES_KEY, 'value': self.prefs}]
        if theme is not MISSING:
            items.append({'name': THEME_KEY, 'value': theme})
        self.context = browser.new_context(
            viewport={'width': width, 'height': 1000 if width == 1440 else 844},
            is_mobile=width < 600, has_touch=width < 600, color_scheme=scheme,
            timezone_id='Europe/Istanbul', accept_downloads=True,
            storage_state={'cookies': [], 'origins': [{'origin': origin, 'localStorage': items}]})
        init_script = STARTUP_JS
        # Keep a test-only reader for proving underlying synthetic bytes even
        # when the public storage API deliberately throws.
        init_script += r'''(() => {
          const get=Storage.prototype.getItem;
          window.__themeTestRead = key => get.call(localStorage,key);
        })();'''
        if fault:
            all_keys = fault.startswith('all-')
            methods = ['getItem', 'setItem'] if fault.endswith('read-write') else ['setItem']
            init_script += '''(() => {
              for (const method of %s) {
                const original=Storage.prototype[method];
                Storage.prototype[method]=function(key,...rest) {
                  if (%s || key===%s) throw new DOMException('Synthetic denied storage','SecurityError');
                  return original.call(this,key,...rest);
                };
              }
            })();''' % (compact(methods), 'true' if all_keys else 'false', compact(THEME_KEY))
        self.context.add_init_script(init_script)
        self.page = new_page(self.context)
        self.page.set_default_timeout(12_000)
        self.page.on('pageerror', lambda err: self.errors.append(str(err)))

    def goto(self):
        self.page.goto(self.args.url, wait_until='networkidle')
        expect(self.picker).to_be_visible()

    @property
    def picker(self):
        return self.page.get_by_label('Tema tampilan', exact=True)

    def resolved(self, preference, actual):
        expect(self.picker).to_have_value(preference)
        expect(self.page.locator('html')).to_have_attribute('data-theme', actual)

    def startup(self, actual):
        self.page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
        trace = self.page.evaluate('window.__themeStartup')
        self.traces.append(trace)
        assert trace['attributes'], 'Startup never assigned data-theme'
        assert all(value == actual for value in trace['attributes']), trace
        assert trace['frames'] and all(value == actual for value in trace['frames']), trace

    def unchanged(self):
        values = self.page.evaluate('keys=>keys.map(key=>window.__themeTestRead(key))',
                                    [FINANCIAL_KEY, PREFERENCES_KEY])
        assert values == [self.raw, self.prefs], 'Theme/UI action changed financial or currency/lastWallets bytes'
        self.comparisons += 1

    def choose(self, value, actual=None):
        self.picker.select_option(value)
        self.resolved(value, actual or value)
        self.unchanged()

    def capture(self, state, *, screenshot=True):
        page = self.page
        # A finite animation that never finishes used to hang this wait with no timeout; it now
        # names the animations still pending after a few seconds so the case fails with a reason.
        pending = page.evaluate('''async () => {
          const finite = document.getAnimations().filter(animation =>
            animation.effect?.getComputedTiming().iterations !== Infinity);
          const settled = Promise.all(finite.map(animation => animation.finished.catch(() => {}))).then(() => []);
          const late = new Promise(resolve => setTimeout(() => resolve(finite
            .filter(animation => animation.playState !== 'finished' && animation.playState !== 'idle')
            .map(animation => {
              const target = animation.effect?.target;
              return {type: animation.constructor.name, name: animation.transitionProperty ?? animation.animationName ?? animation.id,
                      playState: animation.playState, currentTime: animation.currentTime,
                      target: target ? `${target.tagName?.toLowerCase()}.${String(target.className?.baseVal ?? target.className ?? '').trim().replace(/\\s+/g, '.')}` : null};
            })), 4000));
          return Promise.race([settled, late]);
        }''')
        assert not pending, f'{state}: animations never finished {pending[:8]}'
        target = page.locator('[role=dialog] .modal-body')
        modal = target.count() > 0
        extent = (target.evaluate('(el)=>Math.max(0,el.scrollHeight-el.clientHeight)') if modal
                  else page.evaluate('Math.max(0,document.documentElement.scrollHeight-innerHeight)'))
        offsets = sorted(set([0, round(extent / 2), extent]))
        for offset in offsets:
            if modal:
                target.evaluate('(el,y)=>el.scrollTop=y', offset)
            else:
                page.evaluate('(y)=>scrollTo(0,y)', offset)
            # Allow computed layout to follow the scroll without animation waits.
            for kind, script in [('text', TEXT_CONTRAST_JS), ('controls', CONTROL_CONTRAST_JS)]:
                report = page.evaluate(script)
                report.update({'state': state, 'kind': kind, 'scroll_offset': offset})
                self.reports.append(report)
                for failure in report['failures']:
                    self.issues.append({'state': state, 'kind': kind, **failure})
        if modal:
            target.evaluate('(el)=>el.scrollTop=0')
        else:
            page.evaluate('scrollTo(0,0)')
        assert not page.evaluate('document.documentElement.scrollWidth>innerWidth+1'), state + ': horizontal page overflow'
        if modal:
            assert not page.locator('[role=dialog]').evaluate('(el)=>el.scrollWidth>el.clientWidth+1'), state + ': horizontal dialog overflow'
        else:
            expect(self.picker).to_be_visible()
            box = self.picker.bounding_box()
            assert box and box['x'] >= 0 and box['x'] + box['width'] <= self.width + 1, box
        self.unchanged()
        if screenshot:
            page.screenshot(path=str(self.args.output / f'{self.name}-{state}.png'), full_page=not modal)

    def finish(self):
        assert not self.errors, self.errors
        assert not self.issues, 'Contrast failures: ' + repr(self.issues[:16])

    def details(self):
        return {'read_only_comparisons': self.comparisons, 'startup_traces': self.traces,
                'financial_string_sha256_utf8': hashlib.sha256(self.raw.encode('utf-8')).hexdigest(),
                'preferences_preserved': json.loads(self.prefs),
                'contrasts': self.reports, 'contrast_failures': self.issues,
                'page_errors': self.errors}


def startup_case(case, scheme):
    case.goto()
    case.resolved('system', scheme)
    case.startup(scheme)
    expect(case.picker.locator('option')).to_have_text(['Sistem', 'Terang', 'Gelap'])
    case.unchanged()
    assert case.page.evaluate('(key)=>localStorage.getItem(key)', THEME_KEY) in [None, 'system']


def persistence_case(case, theme):
    case.goto()
    case.resolved(theme, theme)
    case.startup(theme)
    opposite = 'light' if theme == 'dark' else 'dark'
    case.choose(opposite)
    case.page.reload(wait_until='networkidle')
    case.resolved(opposite, opposite)
    case.startup(opposite)
    case.unchanged()
    case.choose(theme)
    case.page.reload(wait_until='networkidle')
    case.resolved(theme, theme)
    case.startup(theme)
    case.unchanged()


def system_and_keyboard(case):
    case.goto()
    case.resolved('system', 'dark')
    case.page.emulate_media(color_scheme='light')
    case.resolved('system', 'light')
    case.page.emulate_media(color_scheme='dark')
    case.resolved('system', 'dark')
    # Reach the native select using actual Tab navigation, then change it with
    # keyboard keys. No select_option or programmatic focus for this assertion.
    for _ in range(40):
        case.page.keyboard.press('Tab')
        if case.picker.evaluate('(el)=>el===document.activeElement'):
            break
    assert case.picker.evaluate('(el)=>el===document.activeElement'), 'Theme picker not keyboard reachable'
    # MW-76: keyboard focus draws the shared ring on the pill around the select, not a second one on the select.
    ring = case.picker.evaluate("""(el) => {
      const pill = getComputedStyle(el.closest('.theme-picker'));
      return [pill.outlineStyle, pill.outlineWidth, pill.outlineOffset, getComputedStyle(el).outlineStyle];
    }""")
    assert ring == ['solid', '2px', '2px', 'none'], f'Theme picker focus ring: {ring}'
    case.page.keyboard.press('Home')
    case.page.keyboard.press('ArrowDown')
    case.resolved('light', 'light')
    case.page.emulate_media(color_scheme='light')
    case.page.emulate_media(color_scheme='dark')
    case.resolved('light', 'light')
    case.page.keyboard.press('End')
    case.resolved('dark', 'dark')
    case.page.emulate_media(color_scheme='light')
    case.resolved('dark', 'dark')
    case.page.keyboard.press('Home')
    case.resolved('system', 'light')
    case.page.emulate_media(color_scheme='dark')
    case.resolved('system', 'dark')
    case.unchanged()


def print_and_contrast_case(case):
    """MW-82: printouts use the light theme and only the page content; forced colors mark the selection."""
    case.goto()
    case.resolved('dark', 'dark')
    page = case.page
    page.evaluate("dispatchEvent(new Event('beforeprint'))")
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    page.emulate_media(media='print')
    hidden = page.evaluate("""() => ['.sidebar', '.mobile-nav', '.topbar-tools', '.page-actions']
      .filter(selector => [...document.querySelectorAll(selector)].some(el => getComputedStyle(el).display !== 'none'))""")
    assert hidden == [], f'Still printed: {hidden}'
    width = page.evaluate("document.querySelector('.main-content').getBoundingClientRect().width")
    assert width >= case.width - 1, f'Printed content is {width}px of {case.width}px'
    page.emulate_media(media='screen')
    page.evaluate("dispatchEvent(new Event('afterprint'))")
    case.resolved('dark', 'dark')
    # Not every engine emulates these media features; check only where the query really matches.
    page.emulate_media(forced_colors='active')
    if page.evaluate("matchMedia('(forced-colors: active)').matches"):
        outline = page.evaluate("getComputedStyle(document.querySelector('.nav-item.active')).outlineStyle")
        assert outline == 'solid', f'Selected navigation item has no outline in forced colors: {outline}'
    page.emulate_media(forced_colors='none', contrast='more')
    if page.evaluate("matchMedia('(prefers-contrast: more)').matches"):
        muted, text = page.evaluate("""() => { const s = getComputedStyle(document.documentElement);
          return [s.getPropertyValue('--text-muted').trim(), s.getPropertyValue('--text').trim()]; }""")
        assert muted == 'var(--text)' or muted == text, f'prefers-contrast: more keeps muted text {muted}'
    page.emulate_media(contrast='no-preference')
    case.unchanged()


def invalid_case(case):
    case.goto()
    case.resolved('system', 'dark')
    case.startup('dark')
    case.choose('light')
    case.page.reload(wait_until='networkidle')
    case.resolved('light', 'light')
    case.startup('light')
    case.unchanged()


def cross_tab_case(case):
    case.goto()
    second = new_page(case.context)
    second.set_default_timeout(12_000)
    second.on('pageerror', lambda error: case.errors.append('second tab: ' + str(error)))
    second.emulate_media(color_scheme='dark')
    second.goto(case.args.url, wait_until='networkidle')
    second_picker = second.get_by_label('Tema tampilan', exact=True)
    case.choose('dark')
    expect(second_picker).to_have_value('dark')
    expect(second.locator('html')).to_have_attribute('data-theme', 'dark')
    second_picker.select_option('light')
    case.resolved('light', 'light')
    case.unchanged()
    case.choose('system', 'light')
    expect(second_picker).to_have_value('system')
    expect(second.locator('html')).to_have_attribute('data-theme', 'dark')
    second.reload(wait_until='networkidle')
    expect(second_picker).to_have_value('system')
    expect(second.locator('html')).to_have_attribute('data-theme', 'dark')
    assert second.evaluate('keys=>keys.map(key=>window.__themeTestRead(key))',
                          [FINANCIAL_KEY, PREFERENCES_KEY]) == [case.raw, case.prefs]
    case.comparisons += 1
    case.unchanged()


def storage_failure_case(case, denied_read):
    case.goto()
    case.resolved('system' if denied_read else 'dark', 'dark')
    case.startup('dark')
    case.choose('light')
    expect(case.page.locator('.toast')).to_contain_text('Tema berlaku untuk sesi ini')
    case.page.emulate_media(color_scheme='dark')
    case.resolved('light', 'light')
    case.page.reload(wait_until='networkidle')
    case.resolved('system' if denied_read else 'dark', 'dark')
    case.unchanged()


def icon_fixture():
    data = ordinary_fixture()
    state = data['state']
    transfer = next(e for e in state['entries'] if e['type'] == 'transfer')
    next(w for w in state['wallets'] if w['id'] == transfer['toWalletId'])['kind'] = 'ewallet'
    row = next(e for e in state['entries'] if e['type'] == 'expense')
    state['entries'] = [{**row, 'id': kind, 'type': kind, 'note': kind,
                         'category': '' if kind == 'adjustment' else row['category']}
                        for kind in ('income', 'expense', 'adjustment', 'unreviewed')] + [transfer]
    return compact(data)


def luminance(color):
    red, green, blue = [int(value) / 255 for value in re.findall(r'\d+', color)]
    linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in (red, green, blue)]
    return sum(v * weight for v, weight in zip(linear, (.2126, .7152, .0722)))


def semantic_icon_colors(case, theme):
    case.goto()
    case.resolved(theme, theme)
    page = case.page

    def colors(selector):
        icon = page.locator(selector).first
        expect(icon).to_be_visible()
        return icon.evaluate('(el) => { const s = getComputedStyle(el); return [s.color, s.backgroundColor]; }')

    stats = {kind: colors('.stat-icon.' + kind) for kind in ('income', 'expense')}
    nav(page, 'Dompet')
    bank, ewallet = colors('.wallet-icon.bank'), colors('.wallet-icon.ewallet')
    neutral = colors('.add-wallet-icon')
    nav(page, 'Transaksi')
    types = ('income', 'expense', 'transfer', 'adjustment', 'unreviewed')
    rows = {kind: colors('.transaction-icon.' + kind) for kind in types}
    # Signed amounts keep their own colour over the table text rules in both themes.
    amounts = page.evaluate('''() => {
      const probe = document.createElement('span');
      document.body.append(probe);
      try {
        const want = Object.fromEntries(['positive', 'negative'].map(sign => {
          probe.style.color = `var(--readable-${sign})`;
          return ['amount-' + sign, getComputedStyle(probe).color];
        }));
        const found = [...document.querySelectorAll('.transactions-table .amount-cell strong')]
          .map(el => [el.className, getComputedStyle(el).color]);
        return {want, found};
      } finally { probe.remove(); }
    }''')
    signed = amounts['want']
    assert signed['amount-positive'] != signed['amount-negative'], amounts
    assert {name for name, _ in amounts['found']} == {'amount-positive', 'amount-negative', ''}, amounts
    for name, color in amounts['found']:
        assert (color == signed[name]) if name else (color not in signed.values()), amounts
    pairs = [neutral, *rows.values()]
    for component in ((0, 1) if theme == 'dark' else (0,)):
        assert len({pair[component] for pair in pairs}) == len(pairs), f'Semantic icon colors: {rows}, neutral: {neutral}'
    assert rows['income'][0] == stats['income'][0]
    assert rows['expense'][0] == stats['expense'][0]
    badge = page.locator('.badge.unreviewed').first
    expect(badge).to_be_visible()
    # The history page shows the unreviewed badge. Exercise the other badge styles
    # in that same table cell without changing the transaction or its category.
    badges = badge.evaluate('''(el, types) => {
      const sample = el.cloneNode(false);
      el.after(sample);
      try {
        return Object.fromEntries(types.map(type => {
          sample.className = 'badge ' + type;
          const style = getComputedStyle(sample);
          return [type, [style.color, style.backgroundColor]];
        }));
      } finally { sample.remove(); }
    }''', types)
    for kind in types:
        assert badges[kind][0] == rows[kind][0]
    if theme == 'dark':
        assert rows['income'] == stats['income']
        assert rows['expense'] == stats['expense'] == ewallet
        assert rows['transfer'] == bank
    else:
        # The five roles describe transactions. Wallet kind is a separate attribute.
        assert bank[0] == ewallet[0] == neutral[0]
    for foreground, background in [*rows.values(), *stats.values(), *badges.values()]:
        low, high = sorted((luminance(foreground), luminance(background)))
        assert (high + .05) / (low + .05) >= 4.5, (foreground, background)
    case.unchanged()


def visual_case(case, theme):
    case.goto()
    case.choose(theme)
    page = case.page
    for label, state in [('Ringkasan', 'overview'), ('Dompet', 'wallets'),
                         ('Transaksi', 'transactions'), ('Impor mutasi', 'import')]:
        nav(page, label)
        case.capture(state)
    nav(page, 'Ringkasan')
    # MW-63c: the chosen currency tab stands out from the others in both themes.
    tabs = page.get_by_role('group', name='Mata uang', exact=True)
    expect(tabs.locator('button[aria-pressed="true"]')).to_have_count(1)
    tab_colors = tabs.evaluate('''(group) => ({
      chosen: getComputedStyle(group.querySelector('button[aria-pressed="true"]')).color,
      others: [...group.querySelectorAll('button[aria-pressed="false"]')].map(button => getComputedStyle(button).color),
    })''')
    assert tab_colors['others'] and all(color != tab_colors['chosen'] for color in tab_colors['others']), tab_colors
    page.get_by_role('button', name='Catat transaksi', exact=True).click()
    dialog = page.get_by_role('dialog')
    expect(dialog.get_by_label('Dompet', exact=True)).to_have_value('cash')
    case.capture('ordinary-entry')
    # MW-63b: the pressed date shortcut keeps its emphasis in both themes.
    shortcuts = dialog.get_by_role('group', name='Tanggal cepat', exact=True)
    today = shortcuts.get_by_role('button', name='Hari ini', exact=True)
    expect(today).to_have_attribute('aria-pressed', 'true')
    shortcut_colors = shortcuts.evaluate('''(group) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--text)';
      group.append(probe);
      try {
        const color = name => getComputedStyle([...group.querySelectorAll('button')]
          .find(button => button.textContent === name)).color;
        return {text: getComputedStyle(probe).color, today: color('Hari ini'), yesterday: color('Kemarin')};
      } finally { probe.remove(); }
    }''')
    assert shortcut_colors['today'] == shortcut_colors['text'] != shortcut_colors['yesterday'], shortcut_colors
    dialog.get_by_role('button', name='Batal', exact=True).click()
    page.get_by_role('button', name='Pindah uang', exact=True).click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Dari dompet', exact=True).select_option('bank')
    dialog.get_by_label('Ke dompet', exact=True).select_option('try-bank')
    case.capture('fx-entry')
    dialog.get_by_label('Nominal yang keluar', exact=True).fill('10')
    dialog.get_by_label('1 IDR = berapa TRY?', exact=True).fill('0')
    expect(dialog.locator('#fx-input-feedback')).to_be_visible()
    expect(dialog.get_by_label('1 IDR = berapa TRY?', exact=True)).to_have_attribute('aria-invalid', 'true')
    case.capture('fx-error')
    dialog.get_by_role('button', name='Batal', exact=True).click()
    page.get_by_role('button', name='Buang isian', exact=True).click()
    nav(page, 'Transaksi')
    page.get_by_label('Cari transaksi', exact=True).fill('Synthetic exact large amount')
    page.get_by_role('button', name='Rincian transaksi Synthetic exact large amount', exact=True).click()
    dialog = page.get_by_role('dialog', name='Rincian transaksi', exact=True)
    expect(dialog).to_contain_text('90.071.992.540.000,01')
    expect(dialog.locator('input,select,textarea')).to_have_count(0)
    case.capture('read-only-large-detail')
    dialog.get_by_role('button', name='Tutup rincian', exact=True).click()
    page.get_by_label('Cari transaksi', exact=True).fill('Synthetic transfer detail')
    page.get_by_role('button', name='Rincian transaksi Synthetic transfer detail', exact=True).click()
    dialog = page.get_by_role('dialog', name='Rincian transaksi', exact=True)
    expect(dialog).to_contain_text('Total debit dompet asal')
    case.capture('read-only-transfer-detail')
    dialog.get_by_role('button', name='Tutup rincian', exact=True).click()
    privacy = page.get_by_role('button', name='Lokal & pribadi', exact=True)
    (privacy if privacy.is_visible() else backup_action(page, 'Privasi')).click()
    case.capture('privacy-modal')
    page.get_by_role('button', name='Tutup penjelasan privasi', exact=True).click()
    case.choose('light' if theme == 'dark' else 'dark')
    case.choose(theme)
    page.reload(wait_until='networkidle')
    case.resolved(theme, theme)
    case.startup(theme)
    case.unchanged()


def download_backup(case, name):
    button = 'Cadangkan transaksi saja'
    with case.page.expect_download() as download:
        backup_action(case.page, button).click()
    path = case.args.output / name
    download.value.save_as(path)
    return path


def metadata_case(case):
    case.goto()
    nav(case.page, 'Impor mutasi')
    path = case.args.output / 'synthetic-theme-statement.xlsx'
    make_statement(path, '31.10.2026', -20, 100, 'Synthetic theme source')
    case.page.get_by_label('Dompet impor', exact=True).select_option('bank')
    case.page.get_by_label('File mutasi Ziraat', exact=True).set_input_files(path)
    expect(case.page.get_by_role('heading', name='Periksa sebelum disimpan')).to_be_visible()
    case.page.get_by_role('button', name='Simpan 1 transaksi', exact=True).click()
    expect(case.page.get_by_role('heading', name='Periksa sebelum disimpan')).to_have_count(0)
    expect(case.page.get_by_test_id('save-status')).to_contain_text('Tersimpan di browser')
    case.page.wait_for_function("() => JSON.parse(localStorage.getItem('uangku:v1')).version===2")
    case.raw = case.page.evaluate('(key)=>localStorage.getItem(key)', FINANCIAL_KEY)
    baseline = stored_document(case.page)
    assert baseline['metadata']['facts'] and baseline['metadata']['links']
    before = download_backup(case, 'metadata-before-theme.json')
    assert json.loads(before.read_text(encoding='utf-8'))['version'] == 2
    assert read_document(before) == baseline
    for theme in ['dark', 'light', 'system', 'dark', 'light']:
        case.choose(theme, 'light' if theme == 'system' else theme)
        case.page.reload(wait_until='networkidle')
        case.resolved(theme, 'light' if theme == 'system' else theme)
        case.startup('light' if theme == 'system' else theme)
        case.unchanged()
        assert stored_document(case.page) == baseline
    after = download_backup(case, 'metadata-after-theme.json')
    assert read_document(after) == baseline
    assert json.loads(after.read_text(encoding='utf-8')) == json.loads(before.read_text(encoding='utf-8'))


READABILITY_KEY = 'uangku:readability:v1'


def readability_case(case, theme, size):
    """MW-217a: text size and high contrast from the account menu survive a reload and keep the ledger bytes."""
    case.goto()
    case.resolved(theme, theme)
    page = case.page
    html = page.locator('html')
    base = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--text-base').trim()")
    assert base == '14px', f'Default --text-base: {base}'
    page.get_by_role('button', name='Menu akun').click()
    # MW-315: on a phone the Uangku name sits left of the tools, so the menu opens inside the screen.
    if (page.viewport_size or {}).get('width', 1280) <= 640:
        expect(page.locator('.topbar-brand')).to_be_visible()
    panel = page.locator('.account-panel')
    expect(panel).to_be_visible()
    box = panel.bounding_box()
    assert box and box['x'] >= 0 and box['x'] + box['width'] <= page.viewport_size['width'], f'Account menu outside the screen: {box}'
    size_picker = page.get_by_label('Ukuran huruf', exact=True)
    expect(size_picker.locator('option')).to_have_text(['Biasa', 'Besar', 'Lebih besar'])
    size_picker.select_option(size)
    expect(html).to_have_attribute('data-text-size', size)
    page.get_by_label('Kontras tinggi', exact=True).check()
    expect(html).to_have_attribute('data-contrast', 'high')
    expected = {'large': '16px', 'larger': '18px'}[size]
    base = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--text-base').trim()")
    assert base == expected, f'{size} --text-base: {base}'
    muted, text = page.evaluate("""() => { const s = getComputedStyle(document.documentElement);
      return [s.getPropertyValue('--text-muted').trim(), s.getPropertyValue('--text').trim()]; }""")
    assert muted == 'var(--text)' or muted == text, f'High contrast keeps muted text {muted}'
    stored = json.loads(page.evaluate('(key)=>localStorage.getItem(key)', READABILITY_KEY))
    assert stored == {'textSize': size, 'contrast': True}, stored
    case.unchanged()
    case.capture(f'readability-{size}-menu')
    page.keyboard.press('Escape')
    page.reload(wait_until='networkidle')
    expect(html).to_have_attribute('data-text-size', size)
    expect(html).to_have_attribute('data-contrast', 'high')
    case.resolved(theme, theme)
    case.capture(f'readability-{size}-page')
    # MW-316: the chosen month and every wallet name stay whole with bigger text, also between 420 and 640 px.
    month = page.locator('.month-stepper select')
    if month.count():
        room, need = month.first.evaluate("""el => { const s = getComputedStyle(el), c = document.createElement('canvas').getContext('2d');
          c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
          return [el.clientWidth, c.measureText(el.options[el.selectedIndex].text).width + parseFloat(s.paddingLeft) + 16]; }""")
        assert need <= room + 1, f'Month picker cuts the month: needs {need}, has {room}'
    page.evaluate("location.hash = '#/dompet'")
    names = page.locator('.wallet-card .wallet-info strong')
    expect(names.first).to_be_visible()
    cut = names.evaluate_all('els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)')
    assert not cut, f'Wallet names cut with {size} text: {cut}'
    page.evaluate("location.hash = ''")
    page.get_by_role('button', name='Menu akun').click()
    page.get_by_label('Ukuran huruf', exact=True).select_option('normal')
    page.get_by_label('Kontras tinggi', exact=True).uncheck()
    expect(html).not_to_have_attribute('data-text-size', re.compile('.'))
    expect(html).not_to_have_attribute('data-contrast', re.compile('.'))
    assert page.evaluate('(key)=>localStorage.getItem(key)', READABILITY_KEY) is None
    case.unchanged()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--url', default=os.environ.get('UANGKU_TEST_URL', 'http://127.0.0.1:4180'))
    parser.add_argument('--only', help='Optional case-name substring for focused reruns')
    args = parser.parse_args()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    dist_sha = assert_production_url(args.url)
    results = []
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        version = browser.version
        cases = []
        for scheme in ['light', 'dark']:
            cases.append((f'default-system-{scheme}', {'scheme': scheme},
                          lambda case, scheme=scheme: startup_case(case, scheme)))
        for theme in ['light', 'dark']:
            cases.append((f'explicit-{theme}-startup-reload',
                          {'scheme': 'dark' if theme == 'light' else 'light', 'theme': theme},
                          lambda case, theme=theme: persistence_case(case, theme)))
        for theme in ['light', 'dark']:
            cases.append((f'{theme}-semantic-icon-colors', {'width': 1440, 'theme': theme, 'financial': icon_fixture()},
                          lambda case, theme=theme: semantic_icon_colors(case, theme)))
        cases.append(('live-system-and-keyboard', {'scheme': 'dark'}, system_and_keyboard))
        cases.append(('real-second-tab-preference-sync', {'scheme': 'light'}, cross_tab_case))
        cases.append(('print-forced-colors-and-more-contrast', {'width': 1440, 'theme': 'dark'}, print_and_contrast_case))
        for number, invalid in enumerate(['sepia', 'DARK', 'null', '{broken', 'x' * 8193]):
            cases.append((f'invalid-preference-{number}', {'scheme': 'dark', 'theme': invalid}, invalid_case))
        for fault in ['theme-read-write', 'theme-write', 'all-read-write']:
            cases.append((f'storage-unavailable-{fault}', {'scheme': 'dark', 'theme': 'dark', 'fault': fault},
                          lambda case, fault=fault: storage_failure_case(case, fault.endswith('read-write'))))
        for width in [320, 390, 1440]:
            for theme in ['light', 'dark']:
                cases.append((f'{width}-{theme}', {'width': width, 'theme': theme},
                              lambda case, theme=theme: visual_case(case, theme)))
        for width, theme, size in [(1440, 'light', 'large'), (500, 'dark', 'larger'), (390, 'dark', 'larger'), (320, 'light', 'larger')]:
            cases.append((f'readability-{size}-{width}-{theme}', {'width': width, 'theme': theme},
                          lambda case, theme=theme, size=size: readability_case(case, theme, size)))
        source_prefs = {'currency': 'TRY', 'lastWallets': {'IDR': 'synthetic-retained-idr', 'TRY': 'cash'}}
        cases.append(('metadata-v2-byte-and-backup-preservation',
                      {'width': 1440, 'financial': compact(source_fixture()), 'preferences': source_prefs}, metadata_case))
        try:
            for name, options, run in cases:
                if args.only and args.only not in name:
                    continue
                began = time.monotonic()
                case = None
                result = {'name': name, 'status': 'failed'}
                try:
                    assert assert_production_url(args.url) == dist_sha, 'Production build changed during suite'
                    case = Case(browser, args, name, **options)
                    # Print where a case is stuck if a wait without its own timeout never returns.
                    faulthandler.dump_traceback_later(180)
                    run(case)
                    case.finish()
                    result['status'] = 'passed'
                except Exception as error:
                    result.update({'error': str(error), 'traceback': traceback.format_exc()})
                    if case:
                        try:
                            case.page.screenshot(path=str(args.output / f'{name}-failure.png'), full_page=True)
                        except Exception:
                            pass
                finally:
                    faulthandler.cancel_dump_traceback_later()
                    if case:
                        result.update(case.details())
                        case.context.close()
                result['seconds'] = round(time.monotonic() - began, 3)
                results.append(result)
                print(compact({key: value for key, value in result.items()
                               if key not in ['contrasts', 'startup_traces', 'traceback']}), flush=True)
        finally:
            browser.close()
    identity_verified = False
    try:
        assert assert_production_url(args.url) == dist_sha, 'Production build changed before completion'
        identity_verified = True
    except Exception as error:
        results.append({'name': 'final-build-identity', 'status': 'failed',
                        'error': str(error), 'traceback': traceback.format_exc()})
    report = {'synthetic_only': True, 'fresh_browser_contexts': True,
              'dist_sha256': dist_sha, 'final_build_identity_verified': identity_verified,
              'browser_version': version, 'url': args.url,
              'scope': 'Chromium desktop/mobile viewport emulation; no physical-device or manual screen-reader claim',
              'contrast_scope': 'Visible DOM text, native control values and placeholders on solid computed backgrounds after finite CSS transitions/animations settle, at top/middle/bottom scroll positions; gradients and disabled controls explicitly excluded; not a zero-bug or complete accessibility claim',
              'startup_scope': 'Pre-script data-theme MutationObserver, intermediate old values, and first two animation-frame attributes; no pixel-level filmstrip claim',
              'results': results, 'passed': bool(results) and all(r['status'] == 'passed' for r in results)}
    (args.output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(compact({'passed': sum(r['status'] == 'passed' for r in results),
                   'failed': sum(r['status'] != 'passed' for r in results), 'dist_sha256': dist_sha}), flush=True)
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
