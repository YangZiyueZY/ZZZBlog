import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCommentTree, paginate, rowToAdminDTO, rowToDTO } from '../src/db'
import type { CommentRow } from '../src/types'

function makeRow(overrides: Partial<CommentRow> = {}): CommentRow {
  return {
    id: 1,
    post_slug: 'article-4',
    post_title: '文章标题',
    post_url: 'https://example.com/article/4/',
    parent_id: null,
    name: '访客1',
    email: '',
    email_hash: null,
    url: null,
    content: '内容',
    content_html: '<strong>内容</strong>',
    ip_hash: 'ip-hash',
    ua: 'ua',
    status: 'approved',
    is_admin: 0,
    is_pinned: 0,
    likes: 0,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    ...overrides
  }
}

test('buildCommentTree 嵌套回复并写 replyTo', () => {
  const rows = [
    makeRow({ id: 1, created_at: '2026-12-01T00:00:00.000Z' }),
    makeRow({ id: 2, parent_id: 1, name: '访客2', created_at: '2026-12-01T00:01:00.000Z' }),
    makeRow({ id: 3, parent_id: 2, name: '访客3', created_at: '2026-12-01T00:02:00.000Z' }),
    makeRow({ id: 4, created_at: '2026-12-01T00:03:00.000Z' })
  ]
  const tree = buildCommentTree(rows, 'new')
  assert.equal(tree.length, 2)
  assert.deepEqual(tree.map((item) => item.id), [4, 1])

  const first = tree.find((item) => item.id === 1)
  assert.ok(first)
  assert.equal(first.replies.length, 1)
  assert.equal(first.replies[0]?.id, 2)
  assert.equal(first.replies[0]?.replyTo, '访客1')
  assert.equal(first.replies[0]?.replies[0]?.id, 3)
  assert.equal(first.replies[0]?.replies[0]?.replyTo, '访客2')
})

test('buildCommentTree 置顶优先于时间排序', () => {
  const rows = [
    makeRow({ id: 1, created_at: '2026-12-01T00:05:00.000Z' }),
    makeRow({ id: 2, is_pinned: 1, created_at: '2026-12-01T00:01:00.000Z' })
  ]
  assert.deepEqual(buildCommentTree(rows, 'new').map((item) => item.id), [2, 1])
  assert.deepEqual(buildCommentTree(rows, 'hot').map((item) => item.id), [2, 1])
})

test('buildCommentTree 按 sort=hot 以点赞数排序', () => {
  const rows = [
    makeRow({ id: 1, likes: 1, created_at: '2026-12-01T00:03:00.000Z' }),
    makeRow({ id: 2, likes: 5, created_at: '2026-12-01T00:01:00.000Z' }),
    makeRow({ id: 3, likes: 3, created_at: '2026-12-01T00:02:00.000Z' })
  ]
  assert.deepEqual(buildCommentTree(rows, 'hot').map((item) => item.id), [2, 3, 1])
  assert.deepEqual(buildCommentTree(rows, 'new').map((item) => item.id), [1, 3, 2])
})

test('buildCommentTree 父级被过滤时子级降级为顶层，不丢评论', () => {
  const rows = [makeRow({ id: 7, parent_id: 99, created_at: '2026-12-01T00:00:00.000Z' })]
  const tree = buildCommentTree(rows, 'new')
  assert.equal(tree.length, 1)
  assert.equal(tree[0]?.id, 7)
  assert.equal(tree[0]?.replyTo, null)
})

test('paginate 按 1 起始页切分且容错', () => {
  const items = [1, 2, 3, 4, 5]
  assert.deepEqual(paginate(items, 1, 2), [1, 2])
  assert.deepEqual(paginate(items, 2, 2), [3, 4])
  assert.deepEqual(paginate(items, 3, 2), [5])
  assert.deepEqual(paginate(items, 9, 2), [])
  assert.deepEqual(paginate(items, 0, 2), [1, 2])
})

test('rowToDTO 映射头像哈希、纯文本与点赞状态', () => {
  const dto = rowToDTO(
    makeRow({
      email_hash: '55502f40dc8b7c769880b10874abc9d0',
      liked: 1,
      likes: 3,
      is_admin: 1,
      is_pinned: 1,
      content_html: '<strong>你好</strong><br>世界'
    })
  )
  assert.equal(dto.avatarHash, '55502f40dc8b7c769880b10874abc9d0')
  assert.equal(dto.contentText, '你好 世界')
  assert.equal(dto.liked, true)
  assert.equal(dto.likes, 3)
  assert.equal(dto.isAdmin, true)
  assert.equal(dto.isPinned, true)
  assert.deepEqual(dto.replies, [])
  assert.equal(dto.replyTo, null)
})

test('rowToAdminDTO 携带内部字段且不含 replies', () => {
  const admin = rowToAdminDTO(
    makeRow({
      id: 9,
      email: 'a@b.com',
      ip_hash: 'ip',
      ua: 'UA',
      status: 'pending',
      post_title: '标题',
      post_url: 'https://example.com/article/4/'
    })
  )
  assert.equal(admin.email, 'a@b.com')
  assert.equal(admin.ipHash, 'ip')
  assert.equal(admin.ua, 'UA')
  assert.equal(admin.status, 'pending')
  assert.equal(admin.postSlug, 'article-4')
  assert.equal(admin.postTitle, '标题')
  assert.equal(admin.postUrl, 'https://example.com/article/4/')
  assert.equal('replies' in admin, false)
})

test('buildCommentTree 不修改入参顺序', () => {
  const rows = [
    makeRow({ id: 1, created_at: '2026-12-01T00:00:00.000Z' }),
    makeRow({ id: 2, created_at: '2026-12-01T00:01:00.000Z' })
  ]
  buildCommentTree(rows, 'new')
  assert.deepEqual(rows.map((row) => row.id), [1, 2])
})
