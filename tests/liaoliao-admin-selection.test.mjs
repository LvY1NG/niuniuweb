import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate as tick } from 'node:timers/promises';

const script = readFileSync(new URL('../public/assets/admin.js', import.meta.url), 'utf8');

async function review(moderate = async () => true) {
  const nav = { getAttribute: () => 'content' };
  const root = { querySelectorAll: selector => selector === '[data-nav]' ? [nav] : [] };
  const form = { star: 'liaoliao', status: 'pending' };
  const nodes = { adminRoot: root, contentFilterForm: form, adminToast: { style: {} } };
  const rows = [
    { _type: 'clip', id: 7, tags: '户外', title: '切片', author_nick: '甲' },
    { _type: 'meme', id: 7, category: '日常<梗>', term: '词条', meaning: '释义', author_nick: '乙' }
  ].map(row => ({ ...row, star_slug: 'liaoliao', status: 'pending' }));
  const batches = [];
  const response = (payload, ok = true) => ({ ok, json: async () => payload });
  const fetch = async (url, options) => {
    const { pathname, searchParams } = new URL(url, 'https://admin.invalid');
    const pending = rows.filter(row => row.status === 'pending');
    if (pathname === '/api/admin/me') return response({
      admin: { role: 'editor', display_name: '测试' }, manageable_stars: [{ slug: 'liaoliao', name: '了了' }]
    });
    if (pathname === '/api/admin/pending') return response({ total: pending.length });
    if (pathname === '/api/admin/content') return response({
      items: rows.filter(row => row.status === searchParams.get('status')).map(row => ({ ...row }))
    });
    const body = JSON.parse(options.body);
    if (pathname === '/api/admin/moderate') {
      if (!await moderate()) return response({ error: '操作未完成' }, false);
      rows.find(row => row._type === body.type && row.id === body.id).status = body.action === 'reject' ? 'rejected' : 'approved';
    } else if (pathname === '/api/admin/content/batch') {
      batches.push(body);
      for (const item of body.items) rows.find(row => row._type === item.type && row.id === item.id).status = 'approved';
    } else throw new Error(pathname);
    return response({ ok: true });
  };
  runInNewContext(script, {
    fetch, document: { getElementById: id => nodes[id], querySelector: () => null },
    FormData: class { get(key) { return form[key]; } },
    setTimeout() {}, clearTimeout() {}, confirm: () => true
  });
  await tick();
  nav.onclick();
  await tick();
  form.onsubmit({ preventDefault() {} });
  await tick();
  function click(attr, value) {
    const target = { checked: true, getAttribute: () => value, closest: selector => selector === '[' + attr + ']' ? target : null };
    return root.onclick({ target });
  }
  return { root, click, rows, batches };
}

test('单独驳回后移除旧选择，保留同编号的其他类型，批量通过时同步刷新角标', async () => {
  const { root, click, rows, batches } = await review();
  assert.match(root.innerHTML, /分类 · 户外/);
  assert.match(root.innerHTML, /分类 · 日常&lt;梗&gt;/);
  assert.match(root.innerHTML, /class="a-badge">2</);
  await click('data-sel-item', 'clip|7');
  await click('data-sel-item', 'meme|7');
  await click('data-mod', 'clip|7|reject');
  assert.match(root.innerHTML, /class="a-badge">1</);
  assert.match(root.innerHTML, /已选中 <b>1<\/b>/);
  assert.doesNotMatch(root.innerHTML, /data-sel-item="clip\|7"/);
  await click('data-batch', 'approve');
  assert.deepEqual(batches, [{ action: 'approve', items: [{ type: 'meme', id: 7 }] }]);
  assert.equal(rows[0].status, 'rejected');
  assert.doesNotMatch(root.innerHTML, /class="a-badge"|data-batch=/);
});

test('等待单条审核时不重复批量提交，单条失败后保留勾选', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const { root, click, batches } = await review(() => pending);
  await click('data-sel-item', 'clip|7');
  const saving = click('data-mod', 'clip|7|reject');
  await click('data-batch', 'approve');
  assert.equal(batches.length, 0);
  resolve(false);
  await saving;
  assert.match(root.innerHTML, /已选中 <b>1<\/b>/);
  await click('data-batch', 'approve');
  assert.deepEqual(batches[0].items, [{ type: 'clip', id: 7 }]);
});
