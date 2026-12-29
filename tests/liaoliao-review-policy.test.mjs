import test from 'node:test';
import assert from 'node:assert/strict';
import { submissionStatus } from '../liaoliao-submissions.mjs';

const kinds = ['wall', 'clip', 'meme', 'wallpaper', 'fanart', 'sticker'];

test('非空预审配置拼错、混入未知项或仅含分隔符时，了了全部待审，其他分站不变', () => {
  for (const value of ['alll', 'meme,galllery', 'clip;wall', '， , ', 'false']) {
    for (const kind of kinds) {
      assert.equal(submissionStatus('liaoliao', kind, value), 'pending', value + ' ' + kind);
      assert.equal(submissionStatus('bangbang', kind, value), 'approved');
    }
  }
});

test('空值保留直接上架，合法配置继续支持大小写、混合分隔符与图片细分', () => {
  for (const kind of kinds) {
    for (const value of ['', ' \t ']) assert.equal(submissionStatus('liaoliao', kind, value), 'approved');
    assert.equal(submissionStatus('liaoliao', kind, ' ALL '), 'pending');
    assert.equal(submissionStatus('liaoliao', kind, ' CLIP，meme gallery, clip '), kind === 'wall' ? 'approved' : 'pending');
    for (const type of kinds) {
      assert.equal(submissionStatus('liaoliao', kind, type), kind === type ? 'pending' : 'approved');
    }
  }
});

test('启动时提示错误一次，不记录原文，实际环境变量决定待审状态', async t => {
  const before = process.env.LIAOLIAO_REVIEW_TYPES;
  t.after(() => {
    if (before === undefined) delete process.env.LIAOLIAO_REVIEW_TYPES;
    else process.env.LIAOLIAO_REVIEW_TYPES = before;
  });
  const warnings = [];
  t.mock.method(process, 'emitWarning', (message, options) => warnings.push({ message, code:options?.code }));
  process.env.LIAOLIAO_REVIEW_TYPES = 'meme,unexpected-example';
  const api = await import('../liaoliao-submissions.mjs?invalid-policy');
  assert.equal(warnings.length, 1);
  for (const kind of kinds) assert.equal(api.submissionStatus('liaoliao', kind), 'pending');
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, 'LIAOLIAO_REVIEW_INVALID');
  assert.match(warnings[0].message, /LIAOLIAO_REVIEW_TYPES/);
  assert.doesNotMatch(warnings[0].message, /unexpected-example/);
  process.env.LIAOLIAO_REVIEW_TYPES = 'clip';
  const valid = await import('../liaoliao-submissions.mjs?valid-policy');
  assert.equal(valid.submissionStatus('liaoliao', 'wall'), 'approved');
  assert.equal(valid.submissionStatus('liaoliao', 'clip'), 'pending');
  assert.equal(warnings.length, 1);
});
