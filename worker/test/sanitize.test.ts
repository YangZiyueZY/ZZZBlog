import test from 'node:test'
import assert from 'node:assert/strict'
import {
  constantTimeEqual,
  escapeHtml,
  md5,
  plainText,
  renderMarkdown,
  sha256Hex
} from '../src/sanitize'

test('escapeHtml 转义全部危险字符', () => {
  assert.equal(
    escapeHtml('<script>alert("x" & \'y\')</script>'),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  )
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml(undefined), '')
})

test('md5 与标准向量一致（含 UTF-8 与分组边界）', () => {
  assert.equal(md5(''), 'd41d8cd98f00b204e9800998ecf8427e')
  assert.equal(md5('abc'), '900150983cd24fb0d6963f7d28e17f72')
  assert.equal(md5('The quick brown fox jumps over the lazy dog'), '9e107d9d372bb6826bd81d3542a419d6')
  assert.equal(md5('中文'), 'a7bac2239fcdcb3a067903d8077c4a07')
  // 55/56/64 字节边界，覆盖补位分支
  assert.equal(md5('a'.repeat(55)), 'ef1772b6dff9a122358552954ad0df65')
  assert.equal(md5('a'.repeat(56)), '3b0c8ac703f828b04c6c197006d17218')
  assert.equal(md5('a'.repeat(64)), '014842d480b571495a4a0363793f7367')
})

test('avatarHash 用 md5(lowercase(trim(email)))', () => {
  assert.equal(md5('test@example.com'), '55502f40dc8b7c769880b10874abc9d0')
  assert.equal(md5('  TEST@example.com  '.trim().toLowerCase()), '55502f40dc8b7c769880b10874abc9d0')
})

test('sha256Hex 与标准向量一致', async () => {
  assert.equal(
    await sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  )
  assert.equal((await sha256Hex('')).length, 64)
})

test('constantTimeEqual 正确比较且长度不同返回 false', () => {
  assert.equal(constantTimeEqual('token', 'token'), true)
  assert.equal(constantTimeEqual('token', 'tokeN'), false)
  assert.equal(constantTimeEqual('token', 'token '), false)
  assert.equal(constantTimeEqual('', ''), true)
  assert.equal(constantTimeEqual('中文', '中文'), true)
})

test('renderMarkdown 转义原始 HTML，不产生 script/img', () => {
  const html = renderMarkdown('<script>alert(1)</script>')
  assert.ok(!html.includes('<script'))
  assert.ok(html.includes('&lt;script&gt;'))

  const rawImg = renderMarkdown('<img src=x onerror=alert(1)>')
  assert.ok(!rawImg.toLowerCase().includes('<img'))

  const mdImg = renderMarkdown('![x](https://evil.example/a.png)')
  assert.ok(!mdImg.toLowerCase().includes('<img'))
  assert.ok(!mdImg.includes('onerror'))
})

test('renderMarkdown 只放行 http/https/mailto 链接', () => {
  const ok = renderMarkdown('[站点](https://example.com/a?b=1&c=2)')
  assert.ok(ok.includes('<a href="https://example.com/a?b=1&amp;c=2"'))
  assert.ok(ok.includes('rel="nofollow ugc noopener noreferrer"'))

  const mail = renderMarkdown('[写信](mailto:a@example.com)')
  assert.ok(mail.includes('href="mailto:a@example.com"'))

  const js = renderMarkdown('[x](javascript:alert(1))')
  assert.ok(!js.includes('href='))

  const data = renderMarkdown('[x](data:text/html;base64,PHNjcmlwdD4=)')
  assert.ok(!data.includes('href='))

  const quoteBreak = renderMarkdown('[x](https://a.com/" onmouseover="alert(1))')
  assert.ok(!quoteBreak.includes('onmouseover="'))
})

test('renderMarkdown 支持白名单语法与换行', () => {
  assert.equal(renderMarkdown('**加粗**'), '<strong>加粗</strong>')
  assert.equal(renderMarkdown('*斜体*'), '<em>斜体</em>')
  assert.equal(renderMarkdown('~~删除~~'), '<del>删除</del>')
  assert.equal(renderMarkdown('\u0060code\u0060'), '<code>code</code>')
  assert.equal(renderMarkdown('第一行\n第二行'), '第一行<br>第二行')
  assert.equal(renderMarkdown('> 引用'), '<blockquote>引用</blockquote>')

  const fence = renderMarkdown('\u0060\u0060\u0060js\n<b>x</b>\n\u0060\u0060\u0060')
  assert.ok(fence.includes('<pre><code class="language-js">&lt;b&gt;x&lt;/b&gt;</code></pre>'))
  assert.ok(!fence.includes('<b>x</b>'))

  const fenceNoLang = renderMarkdown('\u0060\u0060\u0060\n1 < 2\n\u0060\u0060\u0060')
  assert.ok(fenceNoLang.includes('<pre><code>1 &lt; 2</code></pre>'))
})

test('renderMarkdown 中代码与链接占位符互不破坏', () => {
  const html = renderMarkdown('\u0060**not bold**\u0060 和 **bold**')
  assert.ok(html.includes('<code>**not bold**</code>'))
  assert.ok(html.includes('<strong>bold</strong>'))
})

test('plainText 去掉标签并解码实体', () => {
  assert.equal(plainText('<strong>你好</strong> &amp; <code>1 &lt; 2</code>'), '你好 & 1 < 2')
  assert.equal(plainText('第一行<br>第二行'), '第一行 第二行')
  assert.equal(plainText(null), '')
  assert.equal(plainText(''), '')
})
