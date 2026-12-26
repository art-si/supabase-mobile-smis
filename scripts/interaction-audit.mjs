import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { installBuiltPages, installFixtures, launchAuditBrowser, seedSession, session } from './audit-fixtures.mjs'
const base = process.env.SMIS_AUDIT_BASE || 'http://127.0.0.1:5173/'
const flowOutput = process.env.SMIS_AUDIT_FLOW_OUTPUT
if (flowOutput) await mkdir(flowOutput, { recursive: true })
const browser = await launchAuditBrowser()
const photoPng = { name: 'audit.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aA0cAAAAASUVORK5CYII=', 'base64') }
async function choosePhoto(page, photo = photoPng) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '拍照上传' }).click()
  await (await chooser).setFiles(photo)
}
async function capture(page, name) {
  if (!flowOutput) return
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))))
  await page.screenshot({ path: resolve(flowOutput, `${name}.png`), animations: 'disabled' })
}
async function assertFullWidthDock(page, selector) {
  const geometry = await page.locator(selector).evaluate(element => {
    const dock = element.getBoundingClientRect()
    const workspace = element.closest('.mobile-workspace--sticky-dock').getBoundingClientRect()
    return { dock: dock.width, workspace: workspace.width, offset: Math.abs(dock.left - workspace.left) }
  })
  assert.ok(Math.abs(geometry.dock - geometry.workspace) <= 1 && geometry.offset <= 1,
    `The action dock must span its workspace: ${JSON.stringify(geometry)}`)
}
async function pullDown(page) {
  await page.evaluate(() => { window.scrollTo(0, 0); document.body.scrollTop = 0; document.documentElement.scrollTop = 0 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const client = await page.context().newCDPSession(page)
  const touch = (type, y) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: 150, y, id: 1 }]
  })
  try {
    await touch('touchStart', 170)
    for (const y of [185, 210, 245, 285, 330, 375, 420]) await touch('touchMove', y)
    await touch('touchEnd')
  } finally { await client.detach() }
}
async function auditScheduleDay() {
  const runs = []
  for (const [mode, width, largeText] of [['393-touch', 393, false], ['320-default', 320, false], ['320-large', 320, true]]) {
    const page = await browser.newPage({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', timezoneId: 'Asia/Shanghai' })
    try {
      const requestedMonths = []
      await page.clock.setFixedTime(new Date('2026-11-17T10:00:00+08:00'))
      await installBuiltPages(page, base)
      await installFixtures(page)
      await page.route(url => url.pathname.endsWith('/smis_get_employee_shift_calendar_secure'), route => {
        const month = route.request().postDataJSON().p_month.slice(0, 7)
        requestedMonths.push(month)
        const assignments = Array.from({ length: 29 }, (_, index) => {
          const day = Math.min(index + 1, 28)
          return {
            id: `${month}-${index}`, workDate: `${month}-${String(day).padStart(2, '0')}`,
            shiftName: index === 28 ? '夜间巡检及生产风险交接' : '生产车间安全巡检及生产风险交接',
            startTime: index === 28 ? '20:00:00' : '08:00:00', endTime: index === 28 ? '05:00:00' : '17:00:00',
            assignmentStatus: ['scheduled', 'worked', 'leave', 'cancelled'][index % 4], crossDay: index === 28
          }
        })
        return route.fulfill({ status: 200, json: { assignments } })
      })
      await page.addInitScript(value => localStorage.setItem('smis-mobile-session', JSON.stringify({ type: 'string', data: JSON.stringify(value) })), session)
      await page.goto(`${base}#/pages/schedule/index`)
      const shifts = page.locator('.shift-list .shift')
      await shifts.nth(28).waitFor()
      if (largeText) {
        await page.evaluate(() => {
          document.documentElement.style.setProperty('font-size', '24px', 'important')
          return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
      }
      const monthCalendar = page.locator('.days')
      const busyDates = monthCalendar.getByRole('button')
      const day28 = monthCalendar.getByRole('button', { name: /^11月28日/ })
      const returnToThisMonth = page.getByRole('button', { name: '回到本月', exact: true })
      assert.equal(await busyDates.count(), 28, 'Only dates with shifts are interactive')
      assert.equal(await monthCalendar.getByRole('button', { name: /^11月29日/ }).count(), 0, 'Dates without shifts stay static')
      assert.equal(await page.locator('.day__number--today:visible').textContent(), '17')
      assert.match(await monthCalendar.locator('[aria-current="date"]').textContent(), /17/)
      assert.equal(await returnToThisMonth.count(), 0, 'No return button on the current month')
      const geometry = await page.locator('.calendar').evaluate(calendar => {
        const midpoint = rect => rect.left + rect.width / 2
        const textBox = node => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return range.getBoundingClientRect()
        }
        const weekdays = [...calendar.querySelectorAll('.week > *')].map(node => midpoint(node.getBoundingClientRect()))
        const buttons = [...calendar.querySelectorAll('.day')].flatMap((cell, index) => {
          const button = cell.matches('[aria-pressed]') ? cell : cell.querySelector('[aria-pressed]')
          if (!button) return []
          const rect = button.getBoundingClientRect()
          const date = textBox(button.querySelector('.day__number'))
          const mark = textBox(button.querySelector('.day__mark'))
          const overlapX = Math.min(date.right, mark.right) - Math.max(date.left, mark.left)
          const overlapY = Math.min(date.bottom, mark.bottom) - Math.max(date.top, mark.top)
          return [{ width: rect.width, height: rect.height, centerOffset: Math.abs(midpoint(rect) - weekdays[index % 7]), overlap: overlapX > 0.5 && overlapY > 0.5, clipped: [date, mark].some(box => box.left < rect.left - 0.5 || box.right > rect.right + 0.5 || box.top < rect.top - 0.5 || box.bottom > rect.bottom + 0.5) }]
        })
        return {
          rootFont: getComputedStyle(document.documentElement).fontSize,
          minWidth: Math.min(...buttons.map(button => button.width)), minHeight: Math.min(...buttons.map(button => button.height)),
          maxColumnOffset: Math.max(...buttons.map(button => button.centerOffset)),
          overlappingDatesAndMarkers: buttons.filter(button => button.overlap).length,
          clippedDatesOrMarkers: buttons.filter(button => button.clipped).length,
          horizontalOverflow: document.documentElement.scrollWidth - innerWidth
        }
      })
      assert.ok(geometry.minWidth >= 44 && geometry.minHeight >= 44, `${mode}: date buttons must be at least 44 by 44 px (${JSON.stringify(geometry)})`)
      assert.ok(geometry.maxColumnOffset <= 1 && geometry.horizontalOverflow <= 1, `${mode}: align date columns to weekdays without sideways scrolling`)
      assert.equal(geometry.overlappingDatesAndMarkers, 0, `${mode}: the date must not cover its shift marker`)
      assert.equal(geometry.clippedDatesOrMarkers, 0, `${mode}: keep full date and marker text inside their button`)
      await capture(page, `schedule-${mode}-month`)

      assert.equal(await day28.getAttribute('aria-pressed'), 'false')
      if (mode.endsWith('touch')) {
        await day28.tap()
      } else {
        await monthCalendar.getByRole('button', { name: /^11月27日/ }).focus()
        await page.keyboard.press('Tab')
        assert.equal(await day28.evaluate(button => document.activeElement === button), true, 'Consecutive dates follow calendar order for keyboard navigation')
        await page.keyboard.press(largeText ? 'Enter' : 'Space')
      }
      await page.waitForFunction(() => {
        const heading = document.getElementById('schedule-shifts')
        const rect = heading?.getBoundingClientRect()
        return heading === document.activeElement && rect?.top >= 0 && rect.bottom <= innerHeight
      })
      const focus = await page.getByRole('heading', { level: 2 }).and(page.locator('#schedule-shifts')).innerText()
      assert.match(focus, /28日/)
      const headingTop = await page.locator('#schedule-shifts').evaluate(heading => Math.round(heading.getBoundingClientRect().top))
      assert.equal(await day28.getAttribute('aria-pressed'), 'true')
      assert.equal(await shifts.count(), 2)
      assert.equal(await shifts.getByText('20:00–05:00 · 次日结束', { exact: true }).count(), 1)
      assert.deepEqual(requestedMonths, ['2026-11'], 'Choosing a day filters the loaded month without a new request')
      await capture(page, `schedule-${mode}-selected`)

      const restore = page.getByRole('button', { name: '查看整月', exact: true })
      if (mode.endsWith('touch')) await restore.tap()
      else await restore.press('Enter')
      await shifts.nth(28).waitFor()
      assert.equal(await day28.getAttribute('aria-pressed'), 'false')
      assert.deepEqual(requestedMonths, ['2026-11'], 'Returning to the full month uses the same loaded rows')

      await page.getByRole('button', { name: '上个月', exact: true }).click()
      await returnToThisMonth.waitFor()
      await shifts.nth(28).waitFor()
      assert.equal(await monthCalendar.locator('[aria-current="date"]').count(), 0)
      await capture(page, `schedule-${mode}-historical`)
      if (mode.endsWith('touch')) {
        await returnToThisMonth.tap()
      } else {
        await page.getByRole('button', { name: '下个月', exact: true }).focus()
        await page.keyboard.press('Tab')
        assert.equal(await returnToThisMonth.evaluate(button => document.activeElement === button), true)
        await page.keyboard.press('Enter')
      }
      await returnToThisMonth.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.id === 'schedule-month')
      await shifts.nth(28).waitFor()
      assert.equal(await page.locator('.day__number--today:visible').textContent(), '17')
      assert.deepEqual(requestedMonths, ['2026-11', '2026-10', '2026-11'])
      runs.push({ mode, width, geometry, requestedMonths, focusedHeading: focus, headingTop, selectedCount: 2, restoredCount: await shifts.count() })
    } finally {
      await page.close()
    }
  }
  if (flowOutput) await writeFile(resolve(flowOutput, 'schedule-day-report.json'), `${JSON.stringify({ build: process.env.SMIS_AUDIT_BUILD, runs }, null, 2)}\n`)
  console.log('PASS: 393px touch and 320px keyboard schedule filtering, large text, today, history and full month')
}

async function auditDirectoryAndAppearance() {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, colorScheme: 'light', reducedMotion: 'reduce' })
  page.setDefaultTimeout(12000)
  try {
    await installBuiltPages(page, base)
    await installFixtures(page)
    const user = { ...session.user, id: '00000000-0000-4000-8000-000000000001' }
    await page.addInitScript(value => localStorage.setItem('smis-mobile-session', JSON.stringify({ type: 'string', data: JSON.stringify(value) })), { ...session, user })
    let mode = 'dark'
    const writes = []
    await page.route('**/auth/v1/user', route => {
      if (route.request().method() === 'PUT') {
        mode = route.request().postDataJSON().data.mobile_appearance_v1
        writes.push(mode)
      }
      return route.fulfill({ json: { ...user, user_metadata: { mobile_appearance_v1: mode } } })
    })
    const open = async route => {
      await page.goto('about:blank')
      await page.goto(base + '#/pages/' + route + '/index')
      await page.locator('.page-shell.mobile-appearance-dark').waitFor()
    }
    const arrive = route => page.waitForURL(url => url.hash.startsWith('#/pages/' + route + '/index'))
    await open('home')
    for (const [label, route] of [['消息', 'messages'], ['随手拍', 'quick-report'], ['工作台', 'workbench'], ['我的', 'mine'], ['首页', 'home']]) {
      await page.locator('[aria-label="' + label + '"]:visible').last().tap()
      await arrive(route)
    }
    const links = [['风险巡查', 'risk'], ['隐患排查', 'inspection'], ['隐患治理', 'hazards'], ['设备台账', 'equipment'], ['我的排班', 'schedule']]
    for (const source of ['home', 'workbench', 'mine']) {
      const paths = source === 'mine' ? [['我的排班', 'schedule'], ['安全消息', 'messages'], ['外观设置', 'settings']]
        : [...links, [source === 'home' ? '随手拍上报' : '随手拍', 'quick-report']]
      for (const [label, route] of paths) {
        await open(source)
        await page.locator('.page-body').getByText(label, { exact: true }).tap()
        await arrive(route)
        await page.locator('uni-page:last-of-type .page-shell.mobile-appearance-dark').waitFor()
      }
    }
    const current = page.locator('uni-page:last-of-type')
    for (const label of ['经典靛蓝', '海洋蓝', '青松绿']) {
      await current.getByRole('button', { name: label }).tap()
      await current.getByRole('button', { name: label, pressed: true }).waitFor()
    }
    for (const [label, expected] of [['亮色', 'light'], ['暗色', 'dark'], ['跟随系统', 'light']]) {
      const updated = page.waitForResponse(r => r.url().endsWith('/auth/v1/user') && r.request().method() === 'PUT')
      await current.getByRole('button', { name: label, exact: true }).tap()
      await updated
      await current.locator('.mobile-appearance-' + expected).waitFor()
      await capture(page, 'appearance-' + mode)
    }
    assert.deepEqual(writes, ['light', 'dark', 'auto'])
    await page.emulateMedia({ colorScheme: 'dark' })
    await current.locator('.mobile-appearance-dark').waitFor()
    await page.reload()
    await current.locator('.mobile-appearance-dark').waitFor()
    await current.getByRole('button', { name: '青松绿', pressed: true }).waitFor()
    await page.emulateMedia({ colorScheme: 'light' })
    await current.locator('.mobile-appearance-light').waitFor()
    await page.emulateMedia({ forcedColors: 'active' })
    await page.goto('about:blank')
    await page.goto(base + '#/pages/equipment/index')
    const searchInput = page.getByRole('searchbox')
    await searchInput.fill('设备')
    await searchInput.focus()
    await page.keyboard.press('Tab')
    assert.equal(await page.locator('.mobile-search__submit').count(), 0)
    assert.ok(await page.getByRole('button', { name:'清除搜索', exact:true }).evaluate(node => node.matches(':focus-visible')))
    assert.ok(await page.locator('.mobile-search').evaluate(node => {
      const s = getComputedStyle(node)
      return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2
    }), 'Search must keep a visible keyboard focus ring in forced colors')
    await capture(page, 'search-forced-colors-focus')
    console.log('PASS: 5 tabs, 15 home/workbench/account links, 3 theme colors, account light/dark/auto writes, reload and system change')
  } finally { await page.close() }
}

async function auditLiquidGlass() {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, colorScheme: 'light' })
  page.setDefaultTimeout(16000)
  try {
    await installBuiltPages(page, base)
    await installFixtures(page)
    const button = name => page.getByRole('button', { name, exact: true })
    const open = async path => {
      await page.goto('about:blank')
      await page.goto(base + '#/pages/' + path + '/index')
      await page.locator('.page-shell').waitFor()
    }
    const sheet = async (name, title, file, text) => {
      await button(name).click()
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      await dialog.getByText(text).first().waitFor()
      if (title === '选择业务平台') {
        assert.equal(await dialog.getByText('AI 使用指南', { exact:true }).count(), 0)
        assert.equal(await button('返回工作台').count(), 0)
        assert.ok(await button('平台管理').isDisabled())
      }
      await capture(page, file)
      await dialog.getByRole('button', { name: title === '选择业务平台' ? '关闭平台选择' : '关闭' + title }).click()
      await dialog.waitFor({ state: 'hidden' })
    }
    const emulation = await page.context().newCDPSession(page)
    const measurements = []
    for (const scheme of ['light', 'dark']) {
      await emulation.send('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-color-scheme', value: scheme },
        { name: 'prefers-reduced-transparency', value: 'no-preference' },
        { name: 'prefers-reduced-motion', value: 'no-preference' }
      ] })
      await open('login')
      await page.locator('.page-shell.mobile-appearance-' + scheme).waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.locator('.mobile-auth-mark__image').waitFor()
      await capture(page, 'login-375-' + scheme)
      const metrics = await page.evaluate(() => {
        const measure = selector => {
          const node = document.querySelector(selector)
          const rect = node.getBoundingClientRect()
          const css = getComputedStyle(node)
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, size: css.fontSize, radius: css.borderRadius }
        }
        return { mark: measure('.mobile-auth-mark'), heading: measure('.login-wb-title'), field: measure('.login-wb-field'), submit: measure('.login-form__workbench-submit') }
      })
      assert.equal(metrics.mark.width, 48)
      assert.equal(metrics.field.width, 327)
      assert.equal(metrics.submit.height, 48)
      measurements.push({ scheme, ...metrics })
    }
    if (flowOutput) await writeFile(resolve(flowOutput, 'login-metrics.json'), JSON.stringify(measurements, null, 2))
    await sheet('隐私与权限', '隐私与权限', 'login-privacy', /立即上传/)
    await button('忘记密码？').click()
    await page.getByRole('dialog', { name: '账号帮助' }).waitFor()
    await capture(page, 'login-help')
    await button('知道了').click()
    await seedSession(page)
    await open('mine')
    await sheet('查看个人资料', '个人资料', 'employee-profile', /安全生产管理中心/)
    await sheet('隐私与权限', '隐私与权限', 'account-privacy', /手动填写/)
    await open('workbench')
    const tiles = page.locator('.tiles .tile')
    assert.equal(await tiles.count(), 8)
    const selected = page.locator('.tabs [aria-pressed=true]')
    const tabs = page.getByRole('group', { name: '应用分类' })
    for (const [name, count] of [['现场作业', 4], ['基础台账', 2], ['Web 端', 2], ['全部', 8]]) {
      await tabs.getByRole('button', { name }).tap()
      assert.equal(await selected.innerText(), name)
      assert.equal(await tiles.count(), count)
      if (name === 'Web 端') assert.equal(await page.locator('.tile[aria-disabled=true]').count(), 2)
    }
    const search = page.getByRole('searchbox')
    for (const [phrase, matched] of [
      ['巡查记录', ['风险巡查']], ['逐项检查', ['隐患排查']], ['排班 班次安排', ['我的排班']],
      ['仅 Web 端', ['风险辨识', '特殊作业']]
    ]) {
      await search.fill(phrase)
      const labels = page.locator('.tiles .tile-label')
      await labels.filter({ hasText: matched[0] }).waitFor()
      assert.deepEqual(await labels.allTextContents(), matched)
    }
    await search.fill('')
    await tabs.getByRole('button', { name: '现场作业' }).press('Enter')
    await search.fill('设备台账')
    await button('查看全部应用').click()
    assert.equal(await tiles.count(), 8)
    await sheet('切换业务平台', '选择业务平台', 'workbench-actions', '平台管理')
    for (const [mode, color, reduce] of [['standard', 'light', false], ['dark', 'dark', false], ['reduced', 'dark', true]]) {
      await emulation.send('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-color-scheme', value: color },
        { name: 'prefers-reduced-transparency', value: reduce ? 'reduce' : 'no-preference' },
        { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }
      ] })
      await page.locator('.page-shell.mobile-appearance-' + color).waitFor()
      await page.waitForFunction(reduce => matchMedia('(prefers-reduced-transparency:reduce)').matches === reduce
        && (getComputedStyle(document.querySelector('.bottom-nav__bar')).backdropFilter === 'none') === reduce, reduce)
      const style = await page.evaluate(() => {
        const filter = selector => getComputedStyle(document.querySelector(selector)).backdropFilter
        const items = [...document.querySelectorAll('.tabs .tab')].map(node => node.getBoundingClientRect())
        // The lens renderer replaces the CSS blur and the ::before slider.
        const lens = selector => {
          const canvas = document.querySelector(selector + ' canvas[data-glass-lens]')
          return !!canvas && canvas.width > 0 && canvas.height > 0 && canvas.getClientRects().length > 0
        }
        return {
          nav: filter('.bottom-nav__bar'), tile: filter('.tile'),
          hasSearchGlass: filter('.mobile-search') !== 'none' || lens('.mobile-search[data-glass-paint]'),
          aligned: items.every(r => r.height >= 44 && r.width >= 44 && Math.abs(r.top - items[0].top) < 1),
          hasSlider: getComputedStyle(document.querySelector('.tabs'), '::before').content !== 'none'
            || (lens('.tabs') && !!document.querySelector('.tabs [data-glass-highlight]'))
        }
      })
      assert.equal(style.tile, 'none')
      assert.ok(style.aligned)
      assert.equal(style.nav !== 'none', !reduce)
      assert.equal(style.hasSearchGlass, !reduce)
      assert.equal(style.hasSlider, !reduce)
      await capture(page, 'workbench-' + mode)
    }
    await page.setViewportSize({ width: 320, height: 740 })
    await page.waitForFunction(() => innerWidth === 320)
    const wrapped = await page.locator('.tabs .tab-label').evaluateAll(labels => labels
      .filter(label => label.getBoundingClientRect().height > parseFloat(getComputedStyle(label).lineHeight) + 1)
      .map(label => label.textContent))
    assert.deepEqual(wrapped, [], 'Directory labels must fit one line at 320px')
    await button('切换业务平台').press('Enter')
    await button('关闭平台选择').click()
    await page.getByRole('link', { name:'我的', exact:true }).click()
    await page.getByRole('button', { name: /外观设置/ }).click()
    await page.waitForURL(/#\/pages\/settings\/index/)
    await emulation.detach()
    console.log('PASS: privacy and employee sheets, login recovery, directory tabs/menu, stable touch regions and reduced transparency fallback')
  } finally { await page.close() }
}

async function auditInteractions() {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true })
  const state = { empty: false, failure: false }
  await installBuiltPages(page, base)
  await installFixtures(page, state)
  await page.goto(`${base}#/pages/login/index`)
  await page.getByText('登录', { exact: true }).click()
  await page.locator('#mobile-login-account-error').getByText('请输入手机号或邮箱', { exact: true }).waitFor()
  await page.getByRole('button', { name: '忘记密码？' }).click()
  const help = page.getByRole('dialog', { name: '账号帮助' })
  await help.getByText(/联系管理员重置密码/).waitFor()
  await help.getByRole('button', { name: '知道了' }).click()
  await help.waitFor({ state: 'hidden' })
  await page.locator('input').first().fill('test')
  await page.getByRole('button', { name: '清除账号' }).click()
  await page.waitForFunction(() => document.querySelector('#mobile-login-account input')?.value === '')
  await page.getByRole('button', { name: '显示密码' }).click()
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await page.getByRole('button', { name: '显示密码' }).waitFor()
  const reads = []
  const recordRead = request => {
    const { pathname, searchParams } = new URL(request.url())
    if (pathname === '/rest/v1/sys_dict_type' || pathname === '/rest/v1/sys_dictionary') {
      reads.push({ pathname, searchParams, authenticated: request.headers().authorization === 'Bearer ' + session.access_token })
    }
  }
  page.on('request', recordRead)
  const loginRequests = []
  page.on('request', request => { if (/functions\/v1\/check_user_status|auth\/v1\/token/.test(request.url())) loginRequests.push(request.url()) })
  await page.locator('input').nth(0).fill('audit@example.com')
  await page.locator('input').nth(1).fill('audit-password')
  await page.getByText('登录', { exact: true }).click()
  await page.waitForURL(/#\/pages\/workbench\/index/)
  page.off('request', recordRead)
  for (const [table, columns] of [
    ['sys_dict_type', 'id,code,name'],
    ['sys_dictionary', 'id,type_id,value,label,color,tag_type']
  ]) {
    const pages = reads.filter(read => read.pathname === '/rest/v1/' + table)
    assert.deepEqual(pages.map(read => read.searchParams.get('offset')), ['0', '2', '3'])
    for (const { searchParams, authenticated } of pages) {
      assert.ok(authenticated)
      assert.equal(searchParams.get('select'), columns)
      assert.equal(searchParams.get('limit'), '500')
      assert.equal(searchParams.get('order'), 'sort.asc,id.asc')
      assert.equal(searchParams.get('status'), 'eq.1')
      assert.equal(searchParams.get('node_type'), table === 'sys_dict_type' ? 'eq.dictionary' : null)
    }
  }
  assert.ok(loginRequests.some(url => url.includes('check_user_status')), 'Login must send the account status request')
  assert.ok(loginRequests.some(url => url.includes('grant_type=password')), 'Login must send the password token request')
  await seedSession(page)
  await page.goto(`${base}#/pages/settings/index`)
  await page.getByRole('button', { name: '海洋蓝' }).click()
  await page.getByRole('button', { name: '海洋蓝', pressed: true }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: '海洋蓝', pressed: true }).waitFor()
  await page.goto(`${base}#/pages/quick-report/index`)
  const siteTrigger = page.getByRole('button', { name: '场所区域', exact: true })
  await siteTrigger.press('Enter')
  const siteOptions = page.getByRole('dialog', { name: '场所区域' })
  await siteOptions.waitFor()
  await page.waitForFunction(() => {
    const panel = document.querySelector('[role="dialog"][aria-label="场所区域"]')?.getBoundingClientRect()
    return panel?.height > 64 && panel.bottom <= innerHeight + 1
  })
  await capture(page, 'report-site-select')
  await siteOptions.getByRole('button', { name: '二号生产车间南侧危险化学品暂存区与设备维修作业现场', exact: true }).click()
  await siteTrigger.getByText('二号生产车间南侧危险化学品暂存区与设备维修作业现场', { exact: true }).waitFor()
  await siteOptions.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.activeElement?.id === 'report-siteId')
  await page.locator('.report-submit').click()
  await page.getByRole('alert').getByText('请填写或采集具体位置', { exact: true }).waitFor()
  assert.equal(await page.locator('.location-field__input input').evaluate(input => document.activeElement === input), true)
  await capture(page, 'report-inline-errors')
  state.uploadFailure = true
  await choosePhoto(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') })
  const retryPhoto = page.getByRole('button', { name: '重新上传第 1 张现场照片' })
  await retryPhoto.waitFor()
  await page.getByRole('button', { name: '预览第 1 张现场照片原图' }).waitFor()
  const removePhoto = page.getByRole('button', { name: '删除第 1 张现场照片' })
  const uploadControls = await removePhoto.evaluate(element => {
    const item = element.closest('.mobile-evidence__item')
    const remove = element.getBoundingClientRect(), tile = item.getBoundingClientRect()
    const thumbnail = item.querySelector('.mobile-evidence__preview').getBoundingClientRect()
    const retry = item.querySelector('.evidence-upload__retry').getBoundingClientRect()
    const original = item.querySelector('.mobile-evidence__original').getBoundingClientRect()
    return { width: remove.width, height: remove.height, top: remove.top - tile.top, right: tile.right - remove.right,
      overlap: Math.max(remove.bottom, thumbnail.bottom) - retry.top, originalOverlap: retry.bottom - original.top }
  })
  assert.ok(uploadControls.width >= 44 && uploadControls.height >= 44 && uploadControls.top <= 1 && uploadControls.right <= 1 && uploadControls.overlap <= 0 && uploadControls.originalOverlap <= 0,
    `The upload controls must not overlap: ${JSON.stringify(uploadControls)}`)
  await capture(page, 'report-photo-upload-error')
  state.uploadFailure = false
  await retryPhoto.click()
  await retryPhoto.waitFor({ state: 'hidden' })
  await removePhoto.click()
  await removePhoto.waitFor({ state: 'hidden' })
  await page.locator('.location-field__input input').fill('二号车间东侧设备点位')
  const clearLocation = page.getByRole('button', { name: '清除位置', exact: true })
  await clearLocation.waitFor()
  const locationActions = await page.locator('.location-field__actions').evaluate(actions => {
    const center = node => {
      const rect = node.getBoundingClientRect()
      return rect.y + rect.height / 2
    }
    const label = actions.querySelector('.location-field__button .mobile-inline-pair__label')
    const textCenter = element => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return center(range)
    }
    return {
      icon: center(actions.querySelector('.location-field__button .mobile-icon')),
      label: center(label),
      capture: textCenter(label),
      clear: textCenter(actions.querySelector('.location-field__clear'))
    }
  })
  assert.ok(Math.abs(locationActions.icon - locationActions.label) <= 1 && Math.abs(locationActions.capture - locationActions.clear) <= 1,
    'Location icon and action labels stay vertically centered')
  await clearLocation.click()
  const location = page.getByRole('textbox', { name: '具体位置' })
  await page.waitForFunction(() => {
    const input = document.getElementById('report-location-input')
    return input?.value === '' && document.activeElement === input
  })
  await location.fill('二号车间东侧设备点位')
  await page.getByRole('button', { name: '隐患等级', exact: true }).click()
  const grades = page.getByRole('dialog', { name: '隐患等级' })
  const grade = grades.getByRole('button', { name: 'D级 · 一般现场隐患', exact: true })
  await grade.waitFor()
  await capture(page, 'report-web-grade')
  await grade.click()
  const description = page.getByRole('textbox', { name: '隐患描述' })
  await page.locator('.report-submit').click()
  await page.getByRole('alert').getByText('请描述现场隐患', { exact: true }).waitFor()
  assert.equal(await description.evaluate(input => document.activeElement === input), true)
  assert.equal(await description.getAttribute('aria-describedby'), 'report-description-hint report-description-error')
  await capture(page, 'report-description-error')
  const reportText = '设备防护罩松动，需隔离检查。'
  await description.fill(reportText)
  await page.getByText(`${reportText.length}/500`, { exact: true }).waitFor()
  assert.equal(await description.getAttribute('aria-invalid'), null)
  await page.locator('.report-submit').click()
  await page.getByText('请至少上传 1 张现场照片', { exact: true }).waitFor()
  await choosePhoto(page)
  await removePhoto.waitFor()
  state.rejectReport = true
  await page.locator('.report-submit').click()
  const reportError = page.locator('.report-action-dock').getByRole('alert')
  await reportError.waitFor()
  await assertFullWidthDock(page, '.report-action-dock')
  const reportErrorBox = await reportError.boundingBox()
  const reportSubmitBox = await page.locator('.report-submit').boundingBox()
  assert.ok(reportErrorBox.y + reportErrorBox.height <= reportSubmitBox.y, 'Submit failure stays above the report action')
  await capture(page, 'report-dock-error')
  assert.equal(await page.locator('textarea').first().inputValue(), '设备防护罩松动，需隔离检查。')
  await removePhoto.waitFor()
  state.rejectReport = false
  const reportRequest = page.waitForRequest(request => request.url().includes('smis_submit_hazard_source_report_secure'))
  await page.locator('.report-submit').click()
  assert.equal((await reportRequest).postDataJSON().p_payload.hazard_level, 'D')
  await page.getByText('上报成功', { exact: true }).waitFor()
  assert.equal(await page.locator('#report-receipt-reference').innerText(), '隐患编号 HZ-20261008-0001')
  await capture(page, 'report-receipt')
  await page.getByText('查看隐患', { exact: true }).last().click()
  await page.waitForURL(/#\/pages\/hazards\/detail\?id=audit-hazard/)
  await page.goto(`${base}#/pages/risk/detail?id=audit-task`)
  const riskResult = page.getByRole('group', { name: '第 1 项检查结果' })
  await riskResult.getByRole('button', { name: '异常', exact: true }).click()
  await riskResult.getByRole('button', { name: '异常', exact: true, pressed: true }).waitFor()
  const remark = page.locator('.check-item__remark textarea')
  await remark.waitFor()
  await page.getByText('完成并提交', { exact: true }).click()
  await page.getByText('请补充异常情况与位置', { exact: true }).waitFor()
  assert.equal(await remark.evaluate(input => document.activeElement === input), true)
  await capture(page, 'inspection-inline-errors')
  const actionBox = await page.locator('.result-button').first().boundingBox()
  assert.ok(actionBox.height >= 44, 'Inspection actions must be at least 44px tall')
  state.failure = true
  await page.getByRole('button', { name: '保存进度', exact: true }).click()
  const saveError = page.locator('.task-dock').getByRole('alert')
  await saveError.waitFor()
  await assertFullWidthDock(page, '.task-dock')
  const taskErrorBox = await saveError.boundingBox()
  const taskActionBox = await page.locator('.task-dock .mobile-dock__actions').boundingBox()
  assert.ok(taskErrorBox.y + taskErrorBox.height <= taskActionBox.y, 'Save failure stays above the inspection actions')
  await capture(page, 'inspection-dock-error')
  state.failure = false
  state.mutationDelay = 600
  const saveRisk = page.waitForRequest(request => request.url().includes('smis_save_risk_inspection_execution'))
  await page.getByText('保存进度', { exact: true }).click()
  assert.equal((await saveRisk).postDataJSON().p_complete, false)
  await page.getByText('正在保存…', { exact: true }).waitFor()
  assert.equal(await remark.isDisabled(), true)
  await page.getByText('进度已保存', { exact: true }).waitFor()
  state.mutationDelay = 0
  await page.goto(`${base}#/pages/inspection/detail?id=audit-task`)
  await page.locator('.result-button').nth(0).click()
  await page.locator('.result-button').nth(2).click()
  const submitInspection = page.waitForRequest(request => request.url().includes('smis_save_hidden_hazard_inspection_execution'))
  await page.getByText('完成并提交', { exact: true }).click()
  assert.equal((await submitInspection).postDataJSON().p_complete, true)
  await page.locator('.closed-note').waitFor()
  for (const width of [320, 393, 520]) {
    await page.setViewportSize({ width, height: 852 })
    await page.goto(`${base}#/pages/risk/index`)
    await page.locator('.task-list').waitFor()
    const taskSearch = page.getByRole('searchbox', { name: '搜索任务' })
    await taskSearch.waitFor()
    // Uni keeps previous routes mounted. Measure the visible task page once its transition settles.
    await taskSearch.click({ trial: true })
    assert.equal(await page.locator('.mobile-search__submit:visible').count(), 0, 'Live search uses the field and clear action')
    const alignment = await taskSearch.evaluate(el => {
      const host = el.closest('.mobile-search')
      const search = host.getBoundingClientRect()
      const input = host.querySelector('.mobile-search__field').getBoundingClientRect()
      const surface = host.querySelector('.mobile-search__icon').getBoundingClientRect()
      const meta = host.closest('.page-shell').querySelector('.card__meta')
      const icon = meta.querySelector('.mobile-icon').getBoundingClientRect()
      const text = meta.querySelector('.line-clamp-2')
      const firstLineCenter = text.getBoundingClientRect().top + parseFloat(getComputedStyle(text).lineHeight) / 2
      return { fieldHeight: input.height, surfaceHeight: surface.height, searchCenter: Math.abs(surface.y + surface.height / 2 - search.y - search.height / 2), metaCenter: Math.abs(icon.y + icon.height / 2 - firstLineCenter) }
    })
    assert.ok(alignment.fieldHeight >= 44, 'Live search retains a 44px touch target at ' + width + 'px, got ' + alignment.fieldHeight)
    assert.ok(alignment.surfaceHeight > 0 && alignment.surfaceHeight <= 33, 'The search icon must remain compact')
    assert.ok(alignment.searchCenter <= 1, 'Search icon must be vertically centered')
    assert.ok(alignment.metaCenter <= 1, 'Task metadata icon must align with the first line of text')
  }
  await page.setViewportSize({ width: 320, height: 852 })
  for (const { route, groupName, list, rpc, delayedStatus, first, last } of [
    { route: 'risk', groupName: '筛选任务状态', list: '.task-list', rpc: 'smis_list_risk_inspection', delayedStatus: 'overdue', first: '已逾期', last: '执行中' },
    { route: 'inspection', groupName: '筛选任务状态', list: '.task-list', rpc: 'smis_list_hidden_hazard_inspection', delayedStatus: 'not_started', first: '待执行', last: '执行中' },
    { route: 'hazards', groupName: '筛选隐患状态', list: '.hazard-list', rpc: 'smis_list_hidden_hazard_governance', delayedStatus: 'pending_acceptance', first: '待验收', last: '整改中' }
  ]) {
    await page.goto(`${base}#/pages/${route}/index`)
    const results = page.locator(list)
    await results.waitFor()
    const statusGroup = page.getByRole('group', { name: groupName })
    const statusButtons = statusGroup.getByRole('button')
    await statusButtons.first().click({ trial: true })
    const options = await statusButtons.evaluateAll(nodes => nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return { x, y, width, height }
    }))
    assert.equal(options.length, 5)
    assert.ok(options.every(option => option.width >= 44 && option.height >= 44 && option.y === options[0].y), `${route} uses five aligned touch targets at 320px`)
    let releaseStatus
    state.delayedStatus = delayedStatus
    state.statusResponseGate = new Promise(resolve => { releaseStatus = resolve })
    const isDelayedStatus = request => request.url().includes(rpc) && request.postDataJSON().p_status === delayedStatus
    const delayedRequest = page.waitForRequest(isDelayedStatus)
    const delayedResponse = page.waitForResponse(response => isDelayedStatus(response.request()))
    await statusGroup.getByRole('button', { name: first, exact: true }).click()
    await delayedRequest
    const latest = statusGroup.getByRole('button', { name: last, exact: true })
    await latest.press('Enter')
    await results.getByText(last, { exact: true }).waitFor()
    assert.equal(await latest.getAttribute('aria-pressed'), 'true')
    releaseStatus()
    await delayedResponse
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await results.getByText(first, { exact: true }).count(), 0, `${route} ignores the stale status response`)
    state.delayedStatus = undefined
    await capture(page, `${route}-status-selection-320`)
  }
  await page.setViewportSize({ width: 393, height: 852 })
  state.failure = true
  await page.goto(`${base}#/pages/equipment/index`)
  await page.locator('.mobile-load-error').waitFor()
  state.failure = false
  await page.locator('.mobile-load-error__retry').click()
  await page.locator('.equipment-list').waitFor()
  await page.locator('.mobile-load-error').waitFor({ state: 'hidden' })
  state.equipmentCount = 18
  state.delayEquipmentKeyword = '旧型号'
  let releaseOldEquipment
  state.equipmentResponseGate = new Promise(resolve => { releaseOldEquipment = resolve })
  const searchEquipment = page.getByRole('searchbox', { name: '搜索设备' })
  assert.equal(await page.locator('.mobile-search__submit').count(), 0)
  const isEquipmentQuery = (request, keyword) => request.url().includes('smis_list_equipment') && request.postDataJSON().p_keyword === keyword
  const oldEquipmentRequest = page.waitForRequest(request => isEquipmentQuery(request, '旧型号'))
  await searchEquipment.fill('旧型号')
  await oldEquipmentRequest
  try {
    await page.getByText('正在查询设备…', { exact: true }).waitFor()
    const newEquipment = page.waitForRequest(request => isEquipmentQuery(request, '新型号'))
    await searchEquipment.fill('新型号')
    await newEquipment
    await page.getByText('“新型号”的查询结果', { exact: true }).waitFor()
  } finally {
    const oldEquipment = page.waitForResponse(response => isEquipmentQuery(response.request(), '旧型号'))
    releaseOldEquipment()
    await oldEquipment
  }
  assert.equal(await page.locator('.equipment-result').innerText(), '“新型号”的查询结果')
  await capture(page, 'equipment-query-results')
  await page.getByRole('button', { name: '加载更多', exact: true }).waitFor()
  state.equipmentPageFailure = true
  const equipmentPage = page.waitForRequest(request => request.url().includes('smis_list_equipment') && request.postDataJSON().p_from === 15)
  await page.getByRole('button', { name: '加载更多', exact: true }).click()
  assert.equal((await equipmentPage).postDataJSON().p_keyword, '新型号')
  await page.getByText('无法加载更多设备', { exact: true }).waitFor()
  assert.equal(await page.locator('.equipment-list .equipment').count(), 15)
  state.equipmentPageFailure = false
  await page.locator('.mobile-load-error__retry').click()
  await page.locator('.equipment-list .equipment').nth(17).waitFor()
  state.equipmentCount = 0
  await page.goto(`${base}#/pages/home/index`)
  await page.locator('[aria-label="工作台"]').click()
  await page.waitForURL(/#\/pages\/workbench\/index/)
  await page.getByRole('searchbox', { name: '搜索应用' }).fill('不存在的应用')
  await page.getByText('未找到相关应用', { exact: true }).waitFor()
  await page.getByRole('button', { name: '清除搜索' }).click()
  await page.getByRole('button', { name: /风险巡查/ }).waitFor()
  await page.getByRole('searchbox', { name: '搜索应用' }).fill('Web 作业')
  await page.getByText('特殊作业', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: /特殊作业/ }).isDisabled(), true)
  await page.getByRole('button', { name: '清除搜索' }).click()
  await capture(page, 'workbench-native-groups')
  await page.getByRole('button', { name: /设备台账/ }).click()
  await page.waitForURL(/#\/pages\/equipment\/index/)
  await page.locator('.equipment-list').getByText('投入使用', { exact: true }).first().waitFor()
  await page.locator('.equipment-list .equipment').first().click()
  await page.waitForURL(/#\/pages\/equipment\/detail/)
  await page.getByText('A级重点', { exact: true }).waitFor()
  state.shiftByMonth = true
  await page.goto(`${base}#/pages/schedule/index`)
  const monthLabel = page.locator('.calendar__head').getByText(/^\d{4}年\d{1,2}月$/)
  const originalMonth = await monthLabel.innerText()
  const [year, month] = originalMonth.match(/\d+/g).map(Number)
  const next = new Date(year, month, 1)
  state.delayShiftMonth = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
  await page.locator('.shift').nth(1).waitFor()
  const nextMonthResponse = page.waitForResponse(response => response.url().includes('smis_get_employee_shift_calendar') && response.request().postDataJSON().p_month.startsWith(state.delayShiftMonth))
  await page.getByRole('button', { name: '下个月' }).click()
  assert.notEqual(await monthLabel.innerText(), originalMonth)
  assert.equal(await page.locator('.day__mark').count(), 0, 'Do not show previous shifts in a different month')
  await page.getByRole('button', { name: '上个月' }).click()
  await nextMonthResponse
  assert.equal(await monthLabel.innerText(), originalMonth)
  await page.getByText(`${year}-${String(month).padStart(2, '0')} 白班`, { exact: true }).waitFor()
  await page.getByText('2 班', { exact: true }).waitFor()
  await page.getByRole('button', { name: '上个月' }).click()
  await page.locator('.shift').nth(1).waitFor()
  await page.getByText('20:00–05:00 · 次日结束', { exact: true }).waitFor()
  await capture(page, 'schedule-historical-shifts')
  state.dense = true
  state.delayMessagePage = true
  await page.goto(`${base}#/pages/home/index`)
  await page.getByRole('link', { name: '消息', exact: true }).click()
  await page.waitForURL(/#\/pages\/messages\/index/)
  await page.locator('.message').nth(15).waitFor()
  await page.getByRole('button', { name: '加载更多', exact: true }).waitFor()
  const messagePage = page.waitForResponse(response => response.url().includes('smis_list_risk_inspection') && response.request().postDataJSON().p_from === 8)
  // Scrolling to the footer triggers the app's automatic reach-bottom loading.
  await page.getByRole('button', { name: '加载更多', exact: true }).evaluate(element => element.scrollIntoView({ block: 'end' }))
  await page.getByText('正在加载更多…', { exact: true }).waitFor()
  state.dense = false
  const refreshRequest = page.waitForRequest(request => request.url().includes('smis_list_risk_inspection') && request.postDataJSON().p_from === 0, { timeout: 5000 })
  await pullDown(page)
  await refreshRequest
  await page.getByText('已加载全部 2 条', { exact: true }).waitFor()
  await messagePage
  await page.getByText('已加载全部 2 条', { exact: true }).waitFor()
  assert.equal(await page.locator('.message').count(), 2, 'A stale next page must not append to a refreshed message feed')
  await capture(page, 'messages-refreshed')
  await page.locator('.message').first().click()
  await page.waitForURL(/#\/pages\/(risk|hazards)\/detail/)
  state.hazardStatus = 'rectifying'
  await page.goto(`${base}#/pages/hazards/detail?id=audit-hazard`)
  await page.getByText('提交整改，等待验收', { exact: true }).click()
  await page.getByText('请填写处理说明', { exact: true }).waitFor()
  await capture(page, 'hazard-inline-errors')
  await page.locator('.action__textarea textarea').fill('重新安装护罩并完成复核。')
  await choosePhoto(page)
  await page.locator('.evidence-upload__quota').filter({ hasText: /^1 \/ 6$/ }).waitFor()
  await page.getByText('提交整改，等待验收', { exact: true }).click()
  await page.getByText('退回整改', { exact: true }).waitFor()
  await page.locator('.action__textarea textarea').fill('还有一处螺丝未紧固。')
  await choosePhoto(page)
  await page.locator('.evidence-upload__quota').filter({ hasText: /^1 \/ 6$/ }).waitFor()
  state.mutationDelay = 600
  await page.getByText('退回整改', { exact: true }).click()
  await page.getByText('正在退回…', { exact: true }).waitFor()
  assert.equal(await page.locator('.action__textarea textarea').isDisabled(), true)
  assert.ok(await page.getByText('验收通过', { exact: true }).isVisible())
  await page.getByText('提交整改，等待验收', { exact: true }).waitFor()
  await page.getByText('已退回整改', { exact: true }).waitFor()
  await capture(page, 'hazard-return-receipt')
  state.mutationDelay = 0
  state.hazardStatus = 'pending_acceptance'
  await page.reload()
  await page.locator('.action__textarea textarea').fill('已确认护罩紧固、联锁恢复。')
  await choosePhoto(page)
  await page.locator('.evidence-upload__quota').filter({ hasText: /^1 \/ 6$/ }).waitFor()
  await page.getByText('验收通过', { exact: true }).click()
  await page.getByText('验收通过', { exact: true }).waitFor({ state: 'hidden' })
  assert.equal(state.hazardStatus, 'completed')
  // The local H5 server can use any nonempty VITE_AMAP_KEY; this context intercepts every map script request.
  const mapContext = await browser.newContext({ viewport: { width: 393, height: 852 }, permissions: ['geolocation'], geolocation: { longitude: 114.196188, latitude: 30.509834 } })
  const mapPage = await mapContext.newPage()
  await installBuiltPages(mapPage, base)
  await installFixtures(mapPage)
  await mapPage.addInitScript(value => {
    localStorage.setItem('smis-mobile-session', JSON.stringify({ type: 'string', data: JSON.stringify(value) }))
  }, session)
  let mapUnavailable = true
  await mapPage.route('https://webapi.amap.com/maps**', route => mapUnavailable ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: `window.AMap = { Geocoder: class { getAddress(position, callback) { callback('complete', { regeocode: { formattedAddress: '武汉市现场定位测试点' } }) } }, Marker: class {}, Map: class { constructor(id) { this.element = document.getElementById(id); this.element.dataset.mapReady = 'true' } add() {} on(event, callback) { if (event === 'complete') setTimeout(callback, 20) } off() {} destroy() { delete this.element.dataset.mapReady } } }` }))
  await mapPage.goto(`${base}#/pages/quick-report/index`)
  await mapPage.evaluate(() => {
    const actual = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
    let attempt = 0
    navigator.geolocation.getCurrentPosition = (success, fail, options) => {
      if (++attempt === 1) fail({ code: 1 })
      else actual(success, fail, options)
    }
  })
  await mapPage.locator('.location-field__button').click()
  const locationFeedback = mapPage.locator('.mobile-location-feedback')
  await locationFeedback.getByText(/定位权限未开启.*手动填写具体位置/).waitFor()
  assert.equal(await locationFeedback.getByRole('button', { name: '打开定位设置' }).count(), 0, 'H5 must explain browser settings without a WeChat-only control')
  assert.equal(await mapPage.locator('.location-field__map-shell').count(), 0)
  await capture(mapPage, '393-location-denied')
  await mapPage.locator('.location-field__button').click()
  await locationFeedback.waitFor({ state: 'hidden' })
  await mapPage.getByText('重新加载地图', { exact: true }).waitFor()
  assert.match(await mapPage.locator('.location-field__coordinates').innerText(), /114\./, 'Map failure must preserve captured coordinates')
  mapUnavailable = false
  await mapPage.getByText('重新加载地图', { exact: true }).click()
  await mapPage.locator('[data-map-ready="true"]').waitFor().catch(error => {
    throw new Error('Map fixture not reached. Start local H5 with VITE_AMAP_KEY=smis-browser-fixture.', { cause: error })
  })
  await mapPage.locator('.location-field__map-state').waitFor({ state: 'hidden' })
  assert.deepEqual(await mapPage.evaluate(() => {
    const config = window._AMapSecurityConfig
    return { path: new URL(config.serviceHost).pathname, clientSecret: 'securityJsCode' in config }
  }), { path: '/_AMapService', clientSecret: false })
  const capturedLocation = mapPage.locator('.location-field__input input')
  assert.match(await capturedLocation.inputValue(), /114\./)
  await mapPage.getByRole('button', { name: '清除位置', exact: true }).click()
  await mapPage.locator('.location-field__map-shell').waitFor({ state: 'hidden' })
  await mapPage.waitForFunction(() => document.querySelector('.location-field__input input')?.value === '')
  await mapContext.close()
  const manualPage = await browser.newPage({ viewport: { width: 320, height: 730 }, isMobile: true, hasTouch: true })
  await installBuiltPages(manualPage, base)
  await installFixtures(manualPage)
  let reverseGeocoded
  const geocodeSettled = new Promise(resolve => { reverseGeocoded = resolve })
  await manualPage.exposeFunction('markAuditReverseGeocoded', () => reverseGeocoded())
  await manualPage.route('https://webapi.amap.com/maps**', route => route.fulfill({ contentType: 'application/javascript', body: `window.AMap = { Geocoder: class { getAddress(position, callback) { callback('complete', { regeocode: { formattedAddress: '晚到的定位结果' } }); requestAnimationFrame(() => window.markAuditReverseGeocoded()) } } }` }))
  await manualPage.addInitScript(value => {
    localStorage.setItem('smis-mobile-session', JSON.stringify({ type: 'string', data: JSON.stringify(value) }))
    navigator.geolocation.getCurrentPosition = success => {
      window.completeLocationCapture = () => success({ coords: { longitude: 114.19, latitude: 30.5, accuracy: 18 } })
    }
  }, session)
  await manualPage.goto(`${base}#/pages/quick-report/index`)
  await manualPage.locator('.location-field__button').tap()
  await manualPage.getByText('定位中…', { exact: true }).waitFor()
  const manualLocation = manualPage.locator('.location-field__input input')
  await manualLocation.fill('手工填写：设备区北侧')
  await manualPage.evaluate(() => window.completeLocationCapture())
  await Promise.race([geocodeSettled, manualPage.waitForTimeout(5000).then(() => { throw new Error('Delayed location fixture did not settle') })])
  await manualPage.getByText('采集位置', { exact: true }).waitFor()
  assert.equal(await manualLocation.inputValue(), '手工填写：设备区北侧', 'A late location result must not overwrite manual entry')
  assert.equal(await manualPage.locator('.location-field__map-shell').count(), 0)
  await capture(manualPage, '320-location-manual-while-pending')
  await manualPage.close()
  await page.goto(`${base}#/pages/mine/index`)
  const logout = page.getByRole('button', { name: '退出登录', exact: true })
  let logoutRequests = 0
  let releaseLogout
  const pendingLogout = new Promise(resolve => { releaseLogout = resolve })
  await page.route('**/auth/v1/logout', async route => {
    logoutRequests += 1
    await pendingLogout
    await route.fulfill({ status: 200, json: {} })
  })
  await logout.focus()
  await logout.press('Enter')
  const confirm = page.getByRole('alertdialog', { name: '退出登录' })
  const cancelLogout = confirm.getByRole('button', { name: '取消' })
  await cancelLogout.waitFor()
  await page.waitForFunction(() => document.activeElement?.classList.contains('mobile-confirm__cancel'))
  await cancelLogout.click()
  await confirm.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === '退出登录')
  assert.match(page.url(), /#\/pages\/mine\/index/)
  assert.equal(logoutRequests, 0, 'Cancel must not request logout')
  await logout.click()
  try {
    await confirm.getByRole('button', { name: '退出登录', exact: true }).click()
    const pendingButton = confirm.getByRole('button', { name: '正在退出…', exact: true })
    await pendingButton.waitFor()
    assert.equal(await confirm.getAttribute('aria-busy'), 'true')
    assert.equal(await pendingButton.isDisabled(), true)
    assert.equal(await cancelLogout.isDisabled(), true)
    await page.keyboard.press('Escape')
    assert.equal(await confirm.isVisible(), true)
    await capture(page, 'logout-pending')
  } finally {
    releaseLogout()
  }
  await page.waitForURL(/#\/(?:pages\/login\/index)?$/)
  await page.getByText('登录', { exact: true }).waitFor()
  assert.equal(logoutRequests, 1, 'Confirm must request logout only once')
  assert.equal(await page.evaluate(() => localStorage.getItem('smis-mobile-session')), null)
  assert.equal(await page.evaluate(() => localStorage.getItem('smis-mobile-session')), null)
  console.log('PASS: login/logout, theme, selector keyboard/focus, required fields and character counts, location clear, photo upload failure/retry/remove, quick report, risk progress, inspection completion, status filter races, hazard rectification and acceptance/return, failure/retry, workbench search/navigation, equipment details, schedule, messages, map retry, touch targets and alignment')
}

try {
  if (process.env.SMIS_AUDIT_FLOW === 'glass') await auditLiquidGlass()
  else if (process.env.SMIS_AUDIT_FLOW !== 'schedule') {
    await auditLiquidGlass()
    await auditDirectoryAndAppearance()
    await auditInteractions()
  }
  if (process.env.SMIS_AUDIT_FLOW !== 'glass') await auditScheduleDay()
} finally { await browser.close() }
