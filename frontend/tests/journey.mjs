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
  const { messages, stream } = JSON.parse(raw)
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
    for (const content of [
      '建议突出搜索经验。<res',
      'ume_proposal>' + JSON.stringify(patch) + '</resume_proposal>',
    ])
      res.write('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n')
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
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      const out = ctx.createMediaStreamDestination()
      if (window.sample) {
        const audio = ctx.createBufferSource()
        audio.buffer = await ctx.decodeAudioData(window.sample)
        audio.connect(out)
        window.answer = () => audio.start(ctx.currentTime + 0.25)
        return out.stream
      }
      const tone = ctx.createOscillator()
      tone.connect(out)
      tone.start(ctx.currentTime + 0.45)
      tone.stop(ctx.currentTime + 1.1)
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
  await page.goto(url + '/#settings')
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
  await page.getByText('岗位发现', { exact: true }).first().click()
  await click('导入岗位')
  for (const [k, v] of Object.entries({
    company: '示例科技',
    title: '搜索工程师',
    description: jd,
    city: '杭州',
  }))
    await page.locator('dialog [name="' + k + '"]').fill(v)
  await click('保存岗位')
  await page.getByLabel('搜索岗位').fill('Python')
  await visible('1 个岗位')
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
  await visible('采纳所选')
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
  await visible(revised)
  await page.getByLabel('面试题数').selectOption('3')
  await page.getByLabel('使用 AI 出题').check()
  await click('开始面试')
  await visible(questions[0])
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
  await click('开启双向语音')
  await visible(followup)
  assert.equal(await page.evaluate(() => window.interrupted), true)
  await shot('voice')
  await click('关闭语音')
  await page.locator('textarea').fill('由我独立负责落地')
  await click('下一题')
  await visible(questions[1])
  await click('下一题')
  await visible(questions[2])
  await page.locator('textarea').fill('用固定样本对比延时')
  await click('完成面试')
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
  await page.getByRole('link', { name: '岗位发现' }).click()
  await visible('1 个岗位')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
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
