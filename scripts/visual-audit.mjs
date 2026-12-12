import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { installBuiltPages, installFixtures, session } from './audit-fixtures.mjs'

const base = process.env.SMIS_AUDIT_BASE || 'http://127.0.0.1:5173/'
const output = resolve(process.env.SMIS_AUDIT_OUTPUT || 'artifacts/visual-audit')
const pageConfig = await readFile(new URL('../src/pages.json', import.meta.url), 'utf8')
const { pages: routes } = JSON.parse(pageConfig.replace(/^[ \t]*\/\/ #(?:ifdef|ifndef|endif)\b.*$/gm, ''))
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = [], errors = []
try {
  const screens = [
    [320, 740, 'light'], [375, 812, 'dark'], [393, 852, 'light'], [440, 904, 'dark'],
    [520, 852, 'light'], [768, 1024, 'light'], [812, 375, 'dark']
  ]
  for (const [width, height, colorScheme] of screens) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    await context.addInitScript(value => {
      if (!location.protocol.startsWith('http')) return
      if (location.hash.includes('/pages/login/index')) localStorage.removeItem('smis-mobile-session')
      else localStorage.setItem('smis-mobile-session', JSON.stringify({ type: 'string', data: JSON.stringify(value) }))
    }, session)
    const page = await context.newPage()
    page.setDefaultTimeout(60_000)
    const state = { empty: false, failure: false, dense: true }
    await installBuiltPages(page, base)
    await installFixtures(page, state)
    page.on('pageerror', error => errors.push({ width, url: page.url(), message: error.message, stack: error.stack }))
    page.on('console', async message => { if (message.type() === 'error' && !state.failure) errors.push({ width, url: page.url(), message: message.text(), details: await Promise.all(message.args().map(arg => arg.jsonValue().catch(() => null))) }) })
    page.on('console', message => { if (message.type() === 'warning' && /Invalid prop|Failed to resolve component|Extraneous non-props attributes/.test(message.text())) errors.push({ width, url: page.url(), message: message.text() }) })
    for (const { path } of routes) {
      const route = path.replace(/^pages\//, '')
      await page.goto('about:blank')
      await page.goto(`${base}#/pages/${route}${route.endsWith('detail') ? '?id=audit-task' : ''}`)
      if (route === 'login/index') {
        await page.getByText('登录', { exact: true }).waitFor()
      } else {
        await page.locator('uni-page-body .page-shell').waitFor()
        if (!page.url().includes(`/pages/${route}`)) throw new Error(`Expected ${route}, opened ${page.url()}`)
      }
      await page.waitForTimeout(300)
      await page.evaluate(() => document.fonts.ready)
      await page.locator('.page-shell.mobile-appearance-' + colorScheme).waitFor()
      const touch = await page.evaluate(() => Array.from(document.querySelectorAll('uni-page-body [role=button], uni-page-body [role=link], uni-page-body [role=checkbox]')).flatMap(control => {
        const { width, height } = control.getBoundingClientRect()
        if (width === 0 || height === 0 || width >= 43.99 && height >= 43.99) return []
        return [{ name: control.getAttribute('aria-label') || control.textContent.trim().slice(0, 20), width, height, class: control.className }]
      }))
      const searchContrast = await page.locator('.mobile-search__action-label--compact').evaluateAll(labels => {
        function luminance(rgb) {
          const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255)
            .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        return labels.map(label => {
          const { color, backgroundColor } = getComputedStyle(label)
          const pair = [luminance(color), luminance(backgroundColor)]
          return (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05)
        })
      })
      if (searchContrast.some(ratio => !(ratio >= 4.5))) throw new Error(route + ' compact search action has insufficient contrast')
      const name = route.replace('/', '-')
      await page.screenshot({ path: resolve(output, `${width}-${name}-top.png`) })
      const layout = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('uni-page-body *')].filter(el => { const box = el.getBoundingClientRect(); const style = getComputedStyle(el); return box.width > 0 && box.right > innerWidth + 2 && style.position !== 'absolute' && !el.closest('.wd-popup, .wd-tabs__nav-container, .uni-scroll-view') }).slice(0, 8).map(el => ({ tag: el.tagName, class: el.className })) }))
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      if (route === 'messages/index') {
        // First scroll loads the second page of the dense fixture.
        await page.locator('.message-list .message').nth(23).waitFor()
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      }
      await page.waitForTimeout(100)
      await page.screenshot({ path: resolve(output, `${width}-${name}-bottom.png`) })
      if (route === 'mine/index') {
        await page.getByRole('button', { name: '退出登录', exact: true }).click()
        await page.getByRole('alertdialog', { name: '退出登录', exact: true }).waitFor()
        await page.screenshot({ path: resolve(output, `${width}-mine-logout.png`), animations: 'disabled' })
        await page.getByRole('button', { name: '取消', exact: true }).click()
      }
      results.push({ width, height, colorScheme, touch, searchContrast, route, actualUrl: page.url(), layout })
      console.log(`${width} ${route}: ${layout.document}/${layout.viewport}`)
    }
    state.empty = true
    for (const route of ['risk/index', 'inspection/index', 'equipment/index', 'hazards/index', 'messages/index']) {
      await page.goto('about:blank')
      await page.goto(`${base}#/pages/${route}`)
      await page.locator('.mobile-empty').waitFor()
      await page.screenshot({ path: resolve(output, `${width}-${route.replace('/', '-')}-empty.png`) })
    }
    state.empty = false
    state.failure = true
    for (const route of ['home', 'equipment', 'risk', 'inspection', 'hazards', 'messages']) {
      await page.goto('about:blank')
      await page.goto(`${base}#/pages/${route}/index`)
      await page.locator('.mobile-load-error').waitFor()
      if (await page.locator('.metric-grid__number').filter({ hasText: /\d/ }).count()) throw new Error(route + ' displays unverified counts')
      await page.screenshot({ path: resolve(output, `${width}-${route}-error.png`) })
    }
    await context.close()
  }
} finally {
  await writeFile(resolve(output, 'audit.json'), JSON.stringify({ results, errors }, null, 2))
  await browser.close()
}
if (errors.length || results.some(result => result.touch.length || result.layout.document > result.layout.viewport || result.layout.overflow.length)) process.exitCode = 1
