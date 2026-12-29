import { isIP } from 'node:net';

// 仅合并当前水友已有的了了投稿。小课堂使用自己原有的送审与版本记录。
const PAGE_SIZE = 10;
const sources = {
  wall:    { table: 'wall_notes',    text: 'content', size: 32, rank: 4, fallback: '应援信' },
  meme:    { table: 'memes',         text: 'term',    size: 40, rank: 3, fallback: '新梗' },
  gallery: { table: 'gallery_items', text: 'title',   size: 60, rank: 2, fallback: '图片作品' },
  clip:    { table: 'clips',         text: 'title',   size: 80, rank: 1, fallback: '切片' },
};
const statuses = ['pending', 'approved', 'rejected'];
const galleryKinds = ['wallpaper', 'fanart', 'sticker'];

function fail(receiptStatus, message) {
  throw Object.assign(new Error(message), { receiptStatus });
}

// 四张表的 ID 各自生成。同一毫秒且同号时固定按来源排序，允许锚点在翻页前被移除。
function cursor(memberId, row) {
  return Buffer.from(JSON.stringify([memberId, row.created_at, row.id, row.type])).toString('base64url');
}
function position(memberId, before) {
  if (!Number.isSafeInteger(memberId) || memberId <= 0) fail(401, '请先登录水友账号');
  if (before == null || before === '') return null;
  if (typeof before === 'string' && before.length <= 128) {
    let parts;
    try { parts = JSON.parse(Buffer.from(before, 'base64url').toString('utf8')); } catch {}
    if (Array.isArray(parts)) {
      const [owner, created_at, id, type] = parts;
      const row = { created_at, id, type };
      if (owner === memberId && Number.isSafeInteger(created_at) && created_at >= 0 &&
          Number.isSafeInteger(id) && id > 0 && typeof type === 'string' && Object.hasOwn(sources, type) &&
          cursor(memberId, row) === before) return row;
    }
  }
  fail(400, '投稿记录的分页位置无效，请重新打开');
}

function compare(a, b) {
  return b.created_at - a.created_at || b.id - a.id || sources[b.type].rank - sources[a.type].rank;
}

function summary(row) {
  const { size, fallback } = sources[row.type];
  // SQL 和本地预览都只取标题或来信开头，不回传附件、作品地址或整段留言。
  const text = Array.from(String(row.title ?? '')).slice(0, size + 1).join('')
    .replace(/(?:(?:[a-z][\w+.-]*:)?\/\/|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}\b)\S*/gi, '[链接]')
    .replace(/[a-f0-9:.]+/gi, token => isIP(token) ? '[地址]' : token)
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[地址]')
    .replace(/\s+/g, ' ').trim();
  const chars = Array.from(text || fallback);
  return chars.length > size ? chars.slice(0, size - 1).join('') + '…' : chars.join('');
}

function page(memberId, rows, anchor) {
  const visible = rows.filter(row => row?.star_slug === 'liaoliao' && row.member_id === memberId &&
    typeof row.type === 'string' && Object.hasOwn(sources, row.type) && statuses.includes(row.status) &&
    (row.type !== 'gallery' || galleryKinds.includes(row.kind)) &&
    Number.isSafeInteger(row.id) && row.id > 0 && Number.isSafeInteger(row.created_at) && row.created_at >= 0 &&
    (!anchor || compare(row, anchor) > 0)).sort(compare);
  const items = visible.slice(0, PAGE_SIZE).map(row => ({
    id: row.id, type: row.type, kind: row.type === 'gallery' ? row.kind : '',
    title: summary(row), status: row.status, created_at: row.created_at,
  }));
  return { memberId, items, next: visible.length > PAGE_SIZE ? cursor(memberId, items.at(-1)) : null };
}

export function pageReceipts(memberId, rows, before) {
  return page(memberId, rows, position(memberId, before));
}

export async function readReceipts(db, memberId, before) {
  const anchor = position(memberId, before);
  // 每张表最多贡献 11 行。相同时间与编号下，只有排序靠后的类型仍可见。
  const args = [];
  const fields = 'member_id, star_slug, id, type, kind, title, status, created_at';
  const queries = Object.entries(sources).map(([type, source]) => {
    args.push(memberId);
    let boundary = '';
    if (anchor) {
      const op = source.rank < sources[anchor.type].rank ? '<=' : '<';
      boundary = 'AND (created_at, id) ' + op + ' (?, ?)';
      args.push(anchor.created_at, anchor.id);
    }
    return `
      SELECT ${fields}, source_rank FROM (
        SELECT member_id, star_slug, id, '${type}' AS type, ${source.rank} AS source_rank,
               ${type === 'gallery' ? 'kind' : "''"} AS kind,
               substr(${source.text}, 1, ${source.size + 1}) AS title, status, created_at
        FROM ${source.table}
        WHERE star_slug = 'liaoliao' AND member_id = ? AND member_id > 0
          AND status IN ('pending', 'approved', 'rejected')
          ${type === 'gallery' ? "AND kind IN ('wallpaper', 'fanart', 'sticker')" : ''}
          ${boundary}
        ORDER BY created_at DESC, id DESC LIMIT ${PAGE_SIZE + 1}
      ) AS recent_${type}`;
  });
  const rows = await db.qAll(`
    SELECT ${fields} FROM (${queries.join(' UNION ALL ')}) AS receipts
    ORDER BY created_at DESC, id DESC, source_rank DESC
    LIMIT ${PAGE_SIZE + 1}
  `, ...args);
  return page(memberId, rows, anchor);
}
