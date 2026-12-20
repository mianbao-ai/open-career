// Use an isolated workspace, synthetic documents and loopback model fixtures.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
const dir = await mkdtemp(join(tmpdir(), 'career-test-'))
const backend = fileURLToPath(new URL('../../backend/', import.meta.url))
const local = process.env.LOCAL_VOICE
assert.ok(!local || ['zh', 'en'].includes(local))
const english = local === 'en'
const questions = english
  ? [
      'Please describe your search project.',
      'How did you measure latency?',
      'How did you test for regressions?',
    ]
  : ['请介绍你的索引项目。', '怎样评估检索延时？', '如何进行性能回归？']
const followup = english ? 'What was your personal contribution?' : '可以具体说明个人贡献吗？'
const jd = '负责 Python 搜索服务，优化索引性能，熟悉 SQL'
const revised = '用 Python 开发检索模块，负责索引优化'
const calls = []
const mock = createServer(async (req, res) => {
  const bytes = []
  for await (const chunk of req) bytes.push(chunk)
  const raw = Buffer.concat(bytes)
  res.setHeader('Content-Type', 'application/json')
  if (req.url.endsWith('/models')) {
    const route = req.url.split('/')[1]
    assert.equal(req.headers.authorization, route === 'chat' ? 'Bearer test-chat-key' : undefined)
    return res.end(JSON.stringify({ data: [{ id: 'other' }, { id: 'mock-' + route }] }))
  }
  calls.push(req.url)
  if (req.url === '/stt/audio/transcriptions') {
    assert.ok(raw.includes('RIFF'))
    return res.end(JSON.stringify({ text: '我在实习中优化了倒排索引' }))
  }
  if (req.url === '/tts/audio/speech') {
    const wave = Buffer.alloc(64044)
    wave.write('RIFF')
    wave.writeUInt32LE(wave.length - 8, 4)
    wave.write('WAVEfmt ', 8)
    wave.writeUInt32LE(16, 16)
    wave.writeUInt16LE(1, 20)
    wave.writeUInt16LE(1, 22)
    wave.writeUInt32LE(16000, 24)
    wave.writeUInt32LE(32000, 28)
    wave.writeUInt16LE(2, 32)
    wave.writeUInt16LE(16, 34)
    wave.write('data', 36)
    wave.writeUInt32LE(wave.length - 44, 40)
    res.setHeader('Content-Type', 'audio/wav')
    return res.end(wave)
  }
  const { messages, stream, tools } = JSON.parse(raw)
  const system = messages[0].content
  const data = messages.at(-1).content
  if (stream) {
    assert.ok(system.includes(jd))
    res.setHeader('Content-Type', 'text/event-stream')
    const patch = {
      title: '突出搜索经验',
      rationale: '对应岗位职责',
      patches: [{ op: 'replace', path: '/selfEvaluation', before: '开发检索模块', after: revised }],
    }
    const send = (delta) => res.write('data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\n')
    if (tools) {
      const hasRead = messages.at(-1).role === 'tool'
      if (hasRead) {
        assert.equal(messages.at(-1).tool_call_id, 'call_read_resume')
        assert.equal(JSON.parse(data).selfEvaluation, patch.patches[0].before)
      }
      const name = hasRead ? 'propose_patches' : 'read_resume'
      assert.ok(tools.some((tool) => tool.function.name === name))
      const args = JSON.stringify(hasRead ? patch : { sections: ['selfEvaluation'] })
      const call = { index: 0, id: 'call_' + name, type: 'function' }
      send({ tool_calls: [{ ...call, function: { name, arguments: args.slice(0, 8) } }] })
      send({ tool_calls: [{ index: 0, function: { arguments: args.slice(8) } }] })
    } else {
      send({ content: '建议突出搜索经验。<res' })
      send({ content: 'ume_proposal>' + JSON.stringify(patch) + '</resume_proposal>' })
    }
    return res.end('data: [DONE]\n\n')
  }
  let content = '复盘完成，建议说明索引优化的基线。'
  if (system.includes('可编辑的求职简历')) {
    assert.ok(data.includes(jd) && data.includes('合成候选人'))
    content = JSON.stringify({
      name: '合成候选人',
      Skills: ['Python', 'SQL'],
      Self_evaluation: '开发检索模块',
    })
  } else if (system.includes('JSON 字符串数组')) {
    assert.ok(data.includes(jd) && data.includes(revised))
    assert.ok(system.includes(english ? '英文问题' : '中文问题'))
    content = JSON.stringify(questions)
  } else if (system.includes('NEXT')) {
    if (local) assert.ok(system.includes(english ? '英文追问' : '中文追问'))
    content = followup
  }
  res.end(JSON.stringify({ choices: [{ message: { content } }] }))
})
await new Promise((r) => mock.listen(0, '127.0.0.1', r))
const model = 'http://127.0.0.1:' + mock.address().port
const port = process.env.TEST_PORT || '18796'
const url = 'http://127.0.0.1:' + port
const app = spawn(
  process.env.PYTHON || join(backend, '.venv/bin/python'),
  ['-m', 'uvicorn', 'main:app', '--app-dir', backend, '--port', port, '--log-level', 'warning'],
  {
    cwd: dir,
    stdio: 'inherit',
    env: {
      ...process.env,
      VOICE_MODEL_DIR: local ? join(backend, 'data/voice') : join(dir, 'voice'),
      STT_ENGINE: 'api',
      TTS_ENGINE: 'api',
      SQL_DATABASE_URL: 'sqlite+aiosqlite:///data/resumes.sqlite',
      AI_CONSENT: 'false',
    },
  },
)
let browser, page
try {
  for (let n = 0; n < 80; n++) {
    if (app.exitCode !== null) throw Error('Server failed')
    if (await fetch(url + '/health').catch(() => null)) break
    await wait(200)
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  page.setDefaultTimeout(local ? 45000 : 8000)
  const shot = async (name) => {
    if (process.env.CAPTURE_DIR) await page.screenshot({ path: join(process.env.CAPTURE_DIR, name + '.png') })
  }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) console.error(r.status(), r.url())
  })
  const received = []
  const sent = []
  page.on('websocket', (socket) => {
    if (!socket.url().endsWith('/live')) return
    const kind = (frame) => (typeof frame.payload === 'string' ? JSON.parse(frame.payload).type : 'audio')
    socket.on('framereceived', (frame) => received.push(kind(frame)))
    socket.on('framesent', (frame) => sent.push(kind(frame)))
  })
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints.video) {
        const canvas = document.createElement('canvas')
        window.camera = canvas.captureStream(1)
        return window.camera
      }
      if (window.denyMic) throw new DOMException('Denied', 'NotAllowedError')
      const ctx = new AudioContext()
      const out = ctx.createMediaStreamDestination()
      window.mic = out.stream
      window.talk = () => {
        const tone = ctx.createOscillator()
        tone.connect(out)
        tone.start()
        return tone
      }
      if (window.sample) {
        const audio = ctx.createBufferSource()
        audio.buffer = await ctx.decodeAudioData(window.sample)
        audio.connect(out)
        window.answer = () => audio.start(ctx.currentTime + 0.25)
        return out.stream
      }
      const tone = ctx.createOscillator()
      tone.connect(out)
      window.answer = () => {
        tone.start(ctx.currentTime + 0.25)
        tone.stop(ctx.currentTime + 0.95)
      }
      return out.stream
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const answer = window.answer
      window.answer = null
      const result = start.apply(this, args)
      if (answer) answer()
      return result
    }
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function (...args) {
      window.interrupted = true
      return stop.apply(this, args)
    }
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const visible = (text) => page.getByText(text, { exact: false }).first().waitFor()
  const current = page.locator('nav [aria-current="page"]')
  const stages = page.getByRole('navigation').getByRole('group')
  const checkStages = async () => {
    assert.deepEqual(
      await stages.evaluateAll((groups) => groups.map((group) => [
        group.getAttribute('aria-label'),
        ...Array.from(group.querySelectorAll('a'), (link) => link.hash),
      ])),
      [
        ['准备', '#library', '#history'],
        ['情报收集', '#search', '#radar', '#saved'],
        ['进度管理', '#applications'],
      ],
    )
  }
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goto(url + '/#settings')
  assert.equal(await current.getAttribute('href'), '#settings')
  await checkStages()
  const workspace = page.locator('.oc-content')
  const initialWidth = (await workspace.boundingBox()).width
  await click('折叠侧边栏')
  await page.reload()
  await page.getByRole('button', { name: '展开侧边栏' }).waitFor()
  await checkStages()
  assert.ok((await workspace.boundingBox()).width > initialWidth)
  await click('展开侧边栏')
  await page.waitForFunction(
    () =>
      !document.querySelector('.oc-consent button')?.disabled && document.querySelector('.oc-consent button'),
  )
  for (const [index, route] of ['chat', 'stt', 'tts'].entries()) {
    const card = page.locator('.oc-grid article').nth(index)
    await card.getByLabel('服务地址').fill(model + '/' + route)
    if (route === 'chat') await card.getByLabel('API 密钥').fill('test-chat-key')
    const field = card.getByLabel('模型名称')
    await field.fill('mock')
    await card.getByRole('option', { name: 'mock-' + route, exact: true }).click()
    assert.equal(await field.inputValue(), 'mock-' + route)
  }
  if (local) {
    await page.getByLabel('语音识别引擎').selectOption(english ? 'parakeet-v2' : 'sensevoice')
    await page.getByLabel('语音合成引擎').selectOption(english ? 'piper' : 'melo')
    await page.getByText('已安装，可离线使用').nth(1).waitFor()
    await shot('settings-' + local)
  }
  await page.locator('.oc-consent input').check()
  await click('保存设置')
  await visible('模型设置已保存')
  await page.reload()
  await visible('已获取 2 个模型')
  const chat = page.locator('.oc-grid article').first()
  assert.equal(await chat.getByLabel('API 密钥').inputValue(), '')
  assert.equal(await chat.getByLabel('模型名称').inputValue(), 'mock-chat')
  await page.getByRole('link', { name: '岗位发现' }).click()
  await click('导入岗位')
  for (const [k, v] of Object.entries({
    company: '示例科技',
    title: '搜索工程师',
    description: jd,
    city: '杭州',
  }))
    await page.locator('dialog [name="' + k + '"]').fill(v)
  await click('保存岗位')
  await page.locator('.jr-item').first().waitFor()
  await page.getByRole('link', { name: '岗位雷达' }).click()
  await page.getByLabel('求职方向').fill('搜索 Python')
  await page.getByLabel('工作城市').fill('杭州')
  await page.getByText('高级设置').click()
  await page.getByLabel('订阅名称').fill('杭州搜索')
  await page.getByLabel('扫描频率').selectOption('6')
  await shot('radar-create')
  await click('订阅并扫描')
  await page.locator('.jr-item').first().waitFor()
  await visible('命中订阅 · 杭州搜索')
  await page.getByLabel('筛选订阅').selectOption({ label: '杭州搜索' })
  await page.waitForURL('**/#radar/*')
  await click('新建订阅')
  await page.getByLabel('求职方向').fill('Python')
  await click('订阅并扫描')
  await page.locator('.radar-reason small').filter({ hasText: 'Python' }).waitFor()
  assert.equal(await page.getByLabel('筛选订阅').inputValue(), '0')
  assert.equal(await page.locator('.jr-item').count(), 1)
  await click('收藏')
  await page.getByRole('button', { name: '已收藏', exact: true }).waitFor()
  await click('加入投递')
  await page.getByLabel('投递进度').selectOption('面试')
  await page.getByLabel('投递备注').fill('周三下午复试')
  await click('保存备注')
  await page.getByRole('button', { name: '备注已保存' }).waitFor()
  await click('标为已读')
  await page.locator('.radar-unread').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: /^未读/ }).click()
  await visible('没有未读机会')
  await click('查看全部机会')
  await visible('命中订阅')
  await click('不感兴趣')
  await visible('暂无匹配机会')
  await click('已忽略')
  await click('恢复到收件箱')
  await visible('没有已忽略的岗位')
  await click('查看全部机会')
  await visible('命中订阅')
  await click('管理订阅')
  await click('删除订阅')
  await click('确认删除')
  await page.waitForFunction(() => document.querySelectorAll('.radar-rule').length === 1)
  await visible('新增 1 个')
  await click('立即扫描')
  await visible('新增 0 个')
  await click('暂停')
  await page.getByRole('button', { name: '启用' }).waitFor()
  await page.reload()
  await click('管理订阅')
  await page.getByRole('button', { name: '启用' }).waitFor()
  await click('启用')
  await page.getByRole('button', { name: '暂停' }).waitFor()
  await click('关闭')
  await page.locator('.jr-item').first().waitFor()
  await shot('radar')
  await fits()
  await page.setViewportSize({ width: 375, height: 812 })
  await fits()
  await page.getByRole('button', { name: '打开导航' }).waitFor()
  await fits()
  await shot('radar-mobile')
  await page.locator('.jr-item').first().click()
  await click('返回列表')
  await click('管理订阅')
  await click('编辑订阅')
  await page.getByLabel('订阅名称').fill('杭州研发')
  await click('保存修改')
  await page.getByRole('option', { name: '杭州研发' }).waitFor({ state: 'attached' })
  await click('管理订阅')
  await click('删除订阅')
  await click('确认删除')
  await page.getByLabel('求职方向').waitFor()
  await fits()
  await shot('radar-create-mobile')
  await page.setViewportSize({ width: 1440, height: 940 })
  for (const name of ['我的收藏', '投递管理']) {
    await page.getByRole('link', { name }).click()
    await page.getByRole('heading', { name, level: 1 }).waitFor()
    await page.getByRole('heading', { name: '搜索工程师' }).waitFor()
    assert.equal(await page.getByLabel('投递进度').inputValue(), '面试')
    assert.equal(await page.getByLabel('投递备注').inputValue(), '周三下午复试')
  }
  await page.getByRole('link', { name: '岗位发现' }).click()
  await page.getByRole('heading', { name: '岗位发现', level: 1 }).waitFor()
  await page.getByLabel('搜索岗位').fill('Python')
  await visible('1 个岗位')
  await click('折叠侧边栏')
  assert.equal(await page.getByLabel('搜索岗位').inputValue(), 'Python')
  await shot('collapsed')
  await click('展开侧边栏')
  await shot('jobs')
  await click('定制简历')
  await page.locator('input[type=file]').setInputFiles({
    name: 'sample.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('合成候选人\n开发检索模块，Python SQL，负责索引优化'),
  })
  await page.getByLabel('用 AI 按').check()
  await click('进入简历编辑器')
  await click('按 JD 改写')
  await visible('已完成 2 步')
  await visible('采纳所选')
  assert.equal(await current.getAttribute('href'), '#library')
  await page.setViewportSize({ width: 1024, height: 768 })
  await fits()
  await shot('resume-small')
  await page.setViewportSize({ width: 1440, height: 940 })
  await shot('resume')
  await click('采纳所选 1 项')
  await page.waitForFunction(() => !document.body.innerText.includes('采纳所选'))
  for (const format of ['Word', 'PDF']) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 35000 }),
      click('导出 ' + format),
    ])
    assert.equal(await download.failure(), null)
    if (process.env.CAPTURE_DIR) await download.saveAs(join(process.env.CAPTURE_DIR, 'example.' + format))
  }
  await click('模拟面试')
  await page.getByText('核对岗位要求和简历').click()
  assert.equal(await current.getAttribute('href'), '#history')
  await visible(revised)
  await page.getByLabel('面试题数').selectOption('3')
  await page.getByLabel('使用 AI 出题').check()
  if (local) {
    await page.evaluate(
      async (text) => {
        const response = await fetch('/api/interviews/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        })
        if (!response.ok || !response.headers.get('Content-Type').includes('audio/wav'))
          throw Error(await response.text())
        window.sample = await response.arrayBuffer()
      },
      english
        ? 'I worked on the search engine and improved the response time by twenty percent.'
        : '我在实习中负责优化搜索系统，提高了查询速度。',
    )
  }
  await click('开始语音面试')
  await visible(english ? 'Welcome to the interview' : '欢迎参加今天的面试')
  assert.equal(await page.getByRole('navigation').isVisible(), false)
  await visible(questions[0])
  await visible(followup)
  assert.equal(await page.evaluate(() => window.interrupted), true)
  assert.ok(received.includes('ready') && received.includes('audio') && received.includes('final'))
  assert.ok(sent.includes('stop') && sent.filter((kind) => kind === 'audio').length > 12)
  assert.ok(sent.indexOf('start') < sent.indexOf('end'))
  if (local === 'zh') assert.ok(received.includes('partial'))
  assert.equal(await page.locator('.iv-bars i').count(), 5)
  await shot('voice')
  await page.getByLabel('调整面试官语速').selectOption('1.3')
  await click('关闭麦克风')
  assert.equal(await page.evaluate(() => window.mic.getAudioTracks()[0].enabled), false)
  await click('开启摄像头')
  await page.waitForFunction(() => window.camera?.active)
  await click('关闭摄像头')
  await page.waitForFunction(() => !window.camera.active)
  await click('结束并生成报告')
  await click('继续面试')
  await click('展开对话记录')
  await visible(local ? (english ? 'search engine' : '搜索系统') : '我在实习中优化了倒排索引')
  await page.getByLabel('文字回答').fill('由我独立负责落地')
  await click('关闭对话记录')
  await click('下一题')
  await visible(questions[1])
  await click('下一题')
  await visible(questions[2])
  await click('展开对话记录')
  await page.getByLabel('文字回答').fill('用固定样本对比延时')
  await click('关闭对话记录')
  await click('结束并生成报告')
  await page.waitForFunction(() => !window.mic.active)
  await visible('复盘完成')
  await page.reload()
  await click('查看报告')
  await visible('复盘完成')
  const [record] = await (await page.request.get(url + '/api/interviews')).json()
  const result = await (await page.request.get(url + '/api/interviews/' + record.id)).json()
  const answer = result.turns[0].text
  if (local) {
    assert.match(answer, english ? /search engine/i : /搜索系统/)
    assert.equal(result.language, local)
    assert.ok(calls.every((path) => path === '/chat/chat/completions'))
    console.log('Local speech round trip:', answer)
  }
  assert.deepEqual(
    result.turns.filter((t) => t.role === 'candidate').map((t) => [t.index, t.text]),
    [
      [0, local ? answer : '我在实习中优化了倒排索引'],
      [0, '由我独立负责落地'],
      [2, '用固定样本对比延时'],
    ],
  )
  await page.setViewportSize({ width: 390, height: 844 })
  if (!local) {
    await click('练习记录')
    await page.getByLabel('面试题数').selectOption('3')
    await page.getByLabel('使用 AI 出题').check()
    await page.evaluate(() => {
      window.denyMic = true
    })
    await click('开始语音面试')
    await visible('请允许访问麦克风')
    assert.equal(await page.getByRole('button', { name: '打开导航' }).isVisible(), false)
    await page.getByLabel('文字回答').waitFor()
    await click('关闭对话记录')
    await page.evaluate(() => {
      window.denyMic = false
    })
    await click('重试语音')
    await visible(followup)
    await shot('mobile')
    assert.ok(await page.evaluate(() => document.querySelector('.iv-stage').scrollWidth <= innerWidth))
    // Reply to the follow-up hands-free. The room should advance by itself.
    await page.evaluate(() => {
      const tone = window.talk()
      setTimeout(() => tone.stop(), 550)
    })
    await visible(questions[1])
    await page.evaluate(() => {
      window.tone = window.talk()
    })
    await page.waitForFunction(() => document.querySelector('.iv-bars').dataset.phase === 'listening')
    await click('下一题')
    await page.evaluate(() => window.tone.stop())
    await visible(questions[2])
    await click('返回选择')
    await page.waitForFunction(() => !window.mic.active)
    await click('继续练习')
    await visible(questions[2])
    await page.waitForFunction(() => window.mic.active)
    // The resumed microphone answers the final question. Respond to its
    // follow-up and wait for the report without pressing finish.
    await visible(followup)
    await page.evaluate(() => {
      const tone = window.talk()
      setTimeout(() => tone.stop(), 550)
    })
    await visible('复盘完成')
    const [second] = await (await page.request.get(url + '/api/interviews')).json()
    const persisted = await (await page.request.get(url + '/api/interviews/' + second.id)).json()
    assert.deepEqual(
      persisted.turns.filter((t) => t.role === 'candidate').map((t) => t.index),
      [0, 0, 1, 2, 2],
    )
    assert.equal(persisted.finished, true)
    await page.waitForFunction(() => !window.mic.active)
    await click('练习记录')
    await click('文字练习')
    await page.getByLabel('文字回答').fill('我使用合成数据做性能回归')
    await click('关闭对话记录')
    await click('结束并生成报告')
    await click('仍然结束')
    await visible('复盘完成')
    await visible('我使用合成数据做性能回归')
  }
  const drawer = page.getByRole('dialog', { name: '导航菜单' })
  await click('打开导航')
  await drawer.waitFor()
  await checkStages()
  await shot('drawer')
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
  await click('打开导航')
  await page.getByRole('link', { name: '岗位发现' }).click()
  await drawer.waitFor({ state: 'hidden' })
  await visible('1 个岗位')
  await fits()
  await page.locator('.jr-item').first().click()
  await click('返回列表')
  assert.deepEqual(errors, [])
  console.log('Journey passed', calls)
} catch (e) {
  if (page) console.error((await page.locator('body').innerText()).slice(-1100))
  throw e
} finally {
  await browser?.close()
  app.kill()
  mock.close()
  await rm(dir, { recursive: true, force: true })
}
