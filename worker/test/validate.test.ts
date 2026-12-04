import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_BODY_BYTES,
  cleanContent,
  cleanEmail,
  cleanName,
  cleanParentId,
  cleanUrl,
  parseCommentId,
  parseLimit,
  parsePage,
  parseSort,
  parseStatus,
  readJsonBody,
  validateAdminPatch,
  validateCommentPayload,
  validateReplyPayload,
  type Result
} from '../src/validate'

function expectOk<T>(result: Result<T>): T {
  if (!result.ok) assert.fail('unexpected failure: ' + result.code)
  return result.value
}

function expectFail(result: Result<unknown>, code: string): void {
  if (result.ok) assert.fail('expected failure, got success')
  assert.equal(result.code, code)
}

function base(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    postSlug: 'article-4',
    postTitle: '文章标题',
    postUrl: 'https://example.com/article/4/',
    name: '访客',
    content: '**你好**',
    ...overrides
  }
}

test('validateCommentPayload 接受最小合法请求', () => {
  const value = expectOk(validateCommentPayload(base()))
  assert.equal(value.postSlug, 'article-4')
  assert.equal(value.name, '访客')
  assert.equal(value.email, null)
  assert.equal(value.url, null)
  assert.equal(value.parentId, null)
  assert.equal(value.turnstileToken, null)
  assert.equal(value.content, '**你好**')
})

test('name：1~24 字符、去控制字符、超长报 invalid_name', () => {
  assert.equal(cleanName('  小明  '), '小明')
  assert.equal(cleanName('a\u0000b'), 'ab')
  assert.equal(cleanName(''), null)
  assert.equal(cleanName('x'.repeat(24)), 'x'.repeat(24))
  assert.equal(cleanName('x'.repeat(25)), null)
  assert.equal(cleanName(123), null)
  expectFail(validateCommentPayload(base({ name: 'x'.repeat(25) })), 'invalid_name')
  expectFail(validateCommentPayload(base({ name: '   ' })), 'invalid_name')
  expectFail(validateCommentPayload(base({ name: undefined })), 'invalid_name')
})

test('email：可选、格式校验、最长 120、统一小写', () => {
  assert.equal(cleanEmail(undefined), null)
  assert.equal(cleanEmail(''), null)
  assert.equal(cleanEmail('A@B.COM'), 'a@b.com')
  assert.equal(cleanEmail('not-an-email'), undefined)
  assert.equal(cleanEmail('a@b'), undefined)
  assert.equal(cleanEmail('a'.repeat(120) + '@b.com'), undefined)
  assert.equal(cleanEmail(42), undefined)

  expectFail(validateCommentPayload(base({ email: 'a@b' })), 'invalid_email')
  assert.equal(expectOk(validateCommentPayload(base({ email: 'A@B.COM' }))).email, 'a@b.com')
})

test('url：可选、仅 http/https、最长 200', () => {
  assert.equal(cleanUrl(''), null)
  assert.equal(cleanUrl('https://a.com'), 'https://a.com')
  assert.equal(cleanUrl('http://a.com/x?y=1'), 'http://a.com/x?y=1')
  assert.equal(cleanUrl('javascript:alert(1)'), undefined)
  assert.equal(cleanUrl('ftp://a.com'), undefined)
  assert.equal(cleanUrl('data:text/html,x'), undefined)
  assert.equal(cleanUrl('https://' + 'a'.repeat(200)), undefined)
  assert.equal(cleanUrl('not a url'), undefined)

  expectFail(validateCommentPayload(base({ url: 'javascript:alert(1)' })), 'invalid_url')
  expectFail(validateCommentPayload(base({ url: 'ftp://a.com' })), 'invalid_url')
  assert.equal(expectOk(validateCommentPayload(base({ url: 'https://a.com' }))).url, 'https://a.com')
})

test('content：trim 后 1~2000，超长报 invalid_content', () => {
  assert.equal(cleanContent('  hi  '), 'hi')
  assert.equal(cleanContent('a'.repeat(2000)), 'a'.repeat(2000))
  assert.equal(cleanContent('a'.repeat(2001)), null)
  assert.equal(cleanContent('   '), null)
  assert.equal(cleanContent(null), null)

  expectFail(validateCommentPayload(base({ content: 'a'.repeat(2001) })), 'invalid_content')
  expectFail(validateCommentPayload(base({ content: '   ' })), 'invalid_content')

  const maxLength = 10
  expectFail(validateCommentPayload(base({ content: 'a'.repeat(11) }), maxLength), 'invalid_content')
  assert.equal(expectOk(validateCommentPayload(base({ content: 'a'.repeat(10) }), maxLength)).content.length, 10)
})

test('postSlug：正则与长度', () => {
  expectFail(validateCommentPayload(base({ postSlug: 'bad slug' })), 'invalid_slug')
  expectFail(validateCommentPayload(base({ postSlug: 'a'.repeat(121) })), 'invalid_slug')
  expectFail(validateCommentPayload(base({ postSlug: '' })), 'invalid_slug')
  assert.equal(
    expectOk(validateCommentPayload(base({ postSlug: 'article-4/sub_1.v2' }))).postSlug,
    'article-4/sub_1.v2'
  )
})

test('parentId：正整数，其余报 invalid_parent', () => {
  assert.equal(cleanParentId(undefined), null)
  assert.equal(cleanParentId(null), null)
  assert.equal(cleanParentId(''), null)
  assert.equal(cleanParentId(3), 3)
  assert.equal(cleanParentId('3'), 3)
  assert.equal(cleanParentId(0), undefined)
  assert.equal(cleanParentId(-1), undefined)
  assert.equal(cleanParentId(1.5), undefined)
  assert.equal(cleanParentId('abc'), undefined)

  expectFail(validateCommentPayload(base({ parentId: 0 })), 'invalid_parent')
  expectFail(validateCommentPayload(base({ parentId: -3 })), 'invalid_parent')
  assert.equal(expectOk(validateCommentPayload(base({ parentId: 3 }))).parentId, 3)
})

test('website 蜜罐由路由层判定，validateReplyPayload 只校验内容', () => {
  const reply = expectOk(validateReplyPayload({ content: '收到', name: '管理员' }))
  assert.equal(reply.name, '管理员')
  assert.equal(expectOk(validateReplyPayload({ content: '收到' })).name, null)
  expectFail(validateReplyPayload({ content: '' }), 'invalid_content')
  expectFail(validateReplyPayload({ content: 'hi', name: 'x'.repeat(25) }), 'invalid_name')
})

test('validateAdminPatch 只接受合法状态与布尔置顶', () => {
  assert.equal(expectOk(validateAdminPatch({ status: 'approved' })).status, 'approved')
  assert.equal(expectOk(validateAdminPatch({ isPinned: true })).isPinned, true)
  expectFail(validateAdminPatch({ status: 'deleted' }), 'invalid_status')
  expectFail(validateAdminPatch({ isPinned: 'yes' }), 'invalid_payload')
  expectFail(validateAdminPatch({}), 'invalid_payload')
})

test('readJsonBody 解析 JSON、拒绝超长与非法结构', async () => {
  const okRequest = new Request('https://example.com/api/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(base())
  })
  assert.equal(expectOk(await readJsonBody(okRequest)).postSlug, 'article-4')

  const bigBody = JSON.stringify({ content: 'x'.repeat(MAX_BODY_BYTES + 1) })
  const tooLarge = await readJsonBody(
    new Request('https://example.com/api/comments', { method: 'POST', body: bigBody })
  )
  expectFail(tooLarge, 'payload_too_large')
  assert.equal(tooLarge.ok ? 200 : tooLarge.status, 413)

  const brokenJson = await readJsonBody(
    new Request('https://example.com/api/comments', { method: 'POST', body: '{' })
  )
  expectFail(brokenJson, 'invalid_body')

  const arrayBody = await readJsonBody(
    new Request('https://example.com/api/comments', { method: 'POST', body: '[]' })
  )
  expectFail(arrayBody, 'invalid_body')

  const emptyBody = await readJsonBody(
    new Request('https://example.com/api/comments', { method: 'POST', body: '' })
  )
  expectFail(emptyBody, 'invalid_body')
})

test('查询参数解析带默认值与上限', () => {
  assert.equal(parsePage(null), 1)
  assert.equal(parsePage('3'), 3)
  assert.equal(parsePage('0'), 1)
  assert.equal(parsePage('-2'), 1)
  assert.equal(parsePage('abc'), 1)

  assert.equal(parseLimit(null, 10, 50), 10)
  assert.equal(parseLimit('20', 10, 50), 20)
  assert.equal(parseLimit('999', 10, 50), 50)
  assert.equal(parseLimit('0', 10, 50), 10)

  assert.equal(parseSort(null), 'new')
  assert.equal(parseSort('hot'), 'hot')
  assert.equal(parseSort('NEW'), 'new')

  assert.equal(parseStatus(null), 'all')
  assert.equal(parseStatus('pending'), 'pending')
  assert.equal(parseStatus('approved'), 'approved')
  assert.equal(parseStatus('spam'), 'spam')
  assert.equal(parseStatus('weird'), 'all')

  assert.equal(parseCommentId('12'), 12)
  assert.equal(parseCommentId('0'), null)
  assert.equal(parseCommentId('1.5'), null)
  assert.equal(parseCommentId('-1'), null)
  assert.equal(parseCommentId('abc'), null)
  assert.equal(parseCommentId(undefined), null)
})
