import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guidePreview } from '../dev/guide-preview.mjs';

test('攻略账号、权限、草稿与发布流程（仅用临时目录）', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'll-guides-'));
  const file = join(dir, 'guides.local.json');
  let serve;
  const server = createServer((req, res) => serve(req, res, new URL(req.url, origin).pathname));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  serve = guidePreview(dir, port);
  t.after(() => {
    server.close();
    try { unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    rmdirSync(dir);
  });
  const base = '/api/liaoliao/guides';
  function client() {
    let cookie = '';
    return async (body, status = 200, path = base, from = origin) => {
      if (body && path === base && !Object.hasOwn(body, 'actor')) {
        const current = await fetch(origin + base, { headers: { cookie } });
        body = { ...body, actor: (await current.json()).actor };
      }
      const res = await fetch(origin + path, {
        method: body ? 'POST' : 'GET', body: JSON.stringify(body),
        headers: { cookie, origin:from, 'Content-Type':'application/json' },
      });
      const data = await res.json();
      assert.equal(res.status, status, data.error || path);
      if (res.headers.has('set-cookie')) {
        const header = res.headers.get('set-cookie');
        assert.match(header, /Path=\/api\/; HttpOnly;/);
        cookie = header.split(';')[0];
      }
      return data;
    };
  }
  const guest = client(), owner = client(), member = client(), other = client();
  const login = { username:'测试作者', password:randomBytes(16).toString('hex') };
  const article = { title:'示例', category:'测试', summary:'说明', steps:['第一步','第二步'] };
  const publish = { ...article, action:'publish' };
  const submit = { ...article, action:'submit' };
  const grant = { action:'grant', username:login.username };
  assert.equal((await guest()).articles.length, 6);
  const me = who => who(undefined, 200, '/api/member/me');
  assert.equal((await me(guest)).logged_in, false);
  await guest(publish, 401);
  await guest(login, 404, base + '/login');
  await guest({}, 404, '/api/member/owner');
  await guest({}, 403, base + '/owner', 'https://example.invalid');
  await member(login, 400, '/api/member/register');
  async function register(who, data) {
    const challenge = await who(undefined, 200, '/api/member/captcha');
    const [a, op, b] = challenge.question.split(' ');
    await who({ ...data, captcha_id:challenge.captcha_id, captcha_answer:op === '+' ? +a + +b : a - b }, 200, '/api/member/register');
  }
  await register(member, { ...login, display_name:'小课堂作者' });
  await register(other, { ...login, username:'另一位会员' });
  const profile = await me(member);
  assert.equal(profile.member.username, (await member()).username);
  assert.equal(profile.member.display_name, '小课堂作者');
  assert.ok(!('hash' in profile.member));
  assert.equal((await member()).reviewing, false);
  await member({}, 200, '/api/member/logout');
  assert.equal((await me(member)).logged_in, false);
  assert.equal((await member()).username, '');
  await member({ ...login, password:'different' }, 401, '/api/member/login');
  await member(login, 200, '/api/member/login');
  await member(grant, 403);
  await member(publish, 403);
  await owner({}, 200, base + '/owner');
  assert.equal((await me(owner)).is_super_admin, true);
  await owner(grant);
  await owner(grant, 409);
  const [editor] = (await owner()).editors;
  assert.equal(editor.username, login.username);
  assert.equal((await member()).reviewing, true);
  const { actor } = await member(undefined, 200, base + '?session');
  assert.ok(actor);
  await owner({ ...publish, actor }, 409);
  await member({}, 200, '/api/member/logout');
  await member(publish, 401);
  assert.equal((await member()).reviewing, false);
  await member(login, 200, '/api/member/login');
  assert.equal((await member()).reviewing, true);
  assert.deepEqual((await member()).editors, []);
  await member(grant, 403);
  await member(publish, 403, base, 'https://example.invalid');
  await guest(submit, 401);
  await member(publish, 403);
  await owner(publish, 403);
  await other({ ...submit, steps:['  '] }, 400);
  const partial = { title:article.title, category:'', summary:'', steps:[''] };
  await other({ ...partial, action:'submit' }, 400);
  const { id } = await other({ ...partial, action:'draft', pending:true, author:actor }, 201);
  const get = async who => (await who()).articles.find(r => r.id === id);
  assert.equal((await get(other)).ownDraft, true);
  assert.equal(await get(member), undefined);
  assert.equal(await get(guest), undefined);
  assert.equal(await get(owner), undefined);
  await owner({ action:'approve', id, version:1 }, 409);
  await member({ ...submit, id, version:1 }, 403);
  await other({ ...submit, id, version:1 });
  assert.equal(await get(guest), undefined);
  assert.equal((await get(member)).draft.submittedBy, '另一位会员');
  assert.equal((await get(owner)).draft.pending, true);
  await other({ action:'approve', id, version:2 }, 403);
  await other({ ...submit, id, version:2 }, 403);
  await member({ action:'recall', id, version:2 }, 403);
  await other({ action:'recall', id, version:2 });
  await member({ action:'approve', id, version:2 }, 409);
  await other({ ...submit, id, version:3 });
  await member({ action:'reject', id, version:4, feedback:'   ' }, 400);
  await member({ action:'reject', id, version:4, feedback:'请补充说明' });
  assert.equal((await get(other)).draft.feedback, '请补充说明');
  assert.equal(await get(member), undefined);
  assert.equal(await get(guest), undefined);
  await other({ ...submit, id, version:5 });
  await member({ action:'approve', id, version:6, title:'不能改稿' });
  await owner({ action:'reject', id, version:6, feedback:'过时的审核' }, 409);
  const visible = await get(guest);
  assert.equal(visible.published.title, article.title);
  assert.deepEqual(Object.keys(visible).sort(), ['id', 'published']);
  assert.deepEqual(Object.keys(visible.published).sort(), ['category','steps','summary','title','updated']);
  await other({ action:'delete', id, version:7 }, 403);
  await other({ action:'withdraw', id, version:7 }, 403);
  await other({ ...article, id, version:7, action:'draft', title:'私有草稿' });
  assert.equal((await get(owner)).draft, undefined);
  await other({ action:'discard', id, version:8 });
  await other({ ...submit, id, version:9, title:'更新后的攻略' });
  assert.deepEqual(await get(guest), visible);
  await owner({ action:'revoke', id:editor.id });
  assert.equal((await member()).reviewing, false);
  assert.deepEqual(await get(member), visible);
  await member({ action:'approve', id, version:10 }, 403);
  await member({ ...submit, id, version:10 }, 403);
  await owner({ action:'approve', id, version:10 });
  assert.equal((await get(guest)).published.title, '更新后的攻略');
  await member({ ...submit, id, version:11 }, 403);
  await owner({ action:'withdraw', id, version:11 });
  assert.equal(await get(guest), undefined);
  assert.equal((await get(other)).draft.title, '更新后的攻略');
  await other({ action:'delete', id, version:12 });
  assert.equal(await get(other), undefined);
  const direct = await member({ ...submit, actor }, 201);
  assert.equal((await guest()).articles.length, 6);
  await owner({ action:'approve', id:direct.id, version:1 });
  assert.equal((await guest()).articles.length, 7);
  await owner({ action:'delete', id:direct.id, version:2 });
  assert.ok(!readFileSync(file, 'utf8').includes(login.password));
  serve = guidePreview(dir, port);
  assert.equal((await owner()).owner, false);
  await member(login, 200, '/api/member/login');
  assert.equal((await member()).username, login.username);
});
