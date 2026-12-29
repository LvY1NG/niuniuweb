// 公开历史沿用分站首屏的排序与字段，不按最新 ID 假定投稿时间。
const PAGE_SIZE = 24;
const sections = {
  gallery: {
    table: 'gallery_items',
    order: ['created_at', 'id'],
    fields: ['id', 'kind', 'title', 'image_url', 'aspect', 'tags', 'author_nick',
      'source_url', 'downloads', 'likes', 'member_verified', 'created_at'],
  },
  memes: {
    table: 'memes',
    order: ['id'],
    fields: ['id', 'term', 'meaning', 'category', 'example', 'author_nick', 'member_verified', 'created_at'],
  },
  notes: {
    table: 'wall_notes',
    order: ['pinned', 'created_at', 'id'],
    fields: ['id', 'nick', 'content', 'pinned', 'likes', 'member_verified', 'created_at'],
  },
};

// 与星球详情的留言公开条件保持一致。会员编号只用于关联，不能返回给访客。
const publicCosmetics = `, COALESCE((
  SELECT json_agg(json_build_object('item_id', c.item_id, 'category', c.category))
  FROM member_cosmetics c JOIN member_users u ON u.id = c.member_id
  WHERE c.member_id = h.member_id AND c.equipped = 1 AND u.disabled = 0
    AND h.member_verified = 1 AND u.profile_public = 1 AND u.leaderboard_visibility = 'public'
    AND u.huya_uid IS NOT NULL AND u.huya_uid <> ''
    AND NOT EXISTS (SELECT 1 FROM hidden_uids x WHERE x.uid = u.huya_uid)
), '[]'::json) AS cosmetics`;

function fail(historyStatus, message) {
  throw Object.assign(new Error(message), { historyStatus });
}

// 访客收藏只保存在浏览器。按需查公开图，作品下架时不再返回旧图或内部资料。
export const GALLERY_LOOKUP_PATH = '/api/cosmos/star/liaoliao/gallery/lookup';
export const GALLERY_LOOKUP_RATE = 60;
const lookupFields = ['id', 'title', 'kind', 'aspect', 'image_url', 'author_nick', 'created_at'];

export async function lookupGallery(ids, loadPublicRows) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) fail(400, '请提供 1 至 100 个作品编号');
  const keys = [...new Set(ids)];
  if (keys.some(id => !Number.isSafeInteger(id) || id <= 0)) fail(400, '作品编号不正确');
  const rows = await loadPublicRows(keys);
  const available = new Map(rows.map(row => [row.id, row]));
  const gallery = keys.filter(id => available.has(id)).map(id => {
    const row = available.get(id);
    return Object.fromEntries(lookupFields.map(field => [field, row[field]]));
  });
  return { gallery };
}

export function readGalleryLookup(db, ids) {
  return lookupGallery(ids, keys => db.qAll(`
    SELECT ${lookupFields.join(', ')} FROM gallery_items
    WHERE star_slug = 'liaoliao' AND status = 'approved' AND kind IN ('wallpaper', 'fanart')
      AND id IN (${keys.map(() => '?').join(', ')})
  `, ...keys));
}

// 单次直达只补这一条公开记录，沿用历史查询的字段白名单和装扮公开条件。
export async function publicTarget(db, section, id) {
  if (!Object.hasOwn(sections, section) || !Number.isSafeInteger(id) || id <= 0) return null;
  const {table,fields} = sections[section];
  const row = await db.qGet(`SELECT ${fields.map(k=>'h.'+k).join(', ')}${section==='notes'?publicCosmetics:''}
    FROM ${table} h WHERE h.star_slug = ? AND h.status = 'approved' AND h.id = ?`, 'liaoliao', id);
  if (!row || (section === 'gallery' && !['wallpaper','sticker','fanart'].includes(row.kind))) return null;
  return row;
}

// 展开的旧稿可能只是被新稿挤出了首屏。仅回传这一批中仍公开的编号。
export function historyIds(params) {
  const raw = params.get('ids') || '';
  const ids = raw.split(',');
  if (params.has('before') || params.getAll('ids').length !== 1 || ids.length > 100 ||
      ids.some(id => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) {
    fail(400, '请提供 1 至 100 个有效的作品编号');
  }
  return [...new Set(ids.map(Number))];
}

export async function checkHistory(db, section, params) {
  if (!Object.hasOwn(sections, section)) fail(400, '不支持的栏目');
  const ids = historyIds(params);
  const rows = await db.qAll(`
    SELECT id FROM ${sections[section].table}
    WHERE star_slug = 'liaoliao' AND status = 'approved'
      ${section === 'gallery' ? "AND kind IN ('wallpaper', 'fanart', 'sticker')" : ''}
      AND id IN (${ids.map(() => '?').join(', ')})
  `, ...ids);
  const visible = new Set(rows.map(row => Number(row.id)));
  return { ids: ids.filter(id => visible.has(id)) };
}

export async function readHistory(db, section, before) {
  if (typeof section !== 'string' || !Object.hasOwn(sections, section)) fail(400, '不支持的栏目');
  if (!Number.isSafeInteger(before) || before <= 0) fail(400, '无效的分页位置');
  const { table, fields, order } = sections[section];
  const tuple = alias => order.map(column => alias + '.' + column).join(', ');
  const columns = fields.map(column => 'h.' + column).join(', ');
  const sort = order.map(column => 'h.' + column + ' DESC').join(', ');
  // 非关联子查询把锚点变成索引边界。包含锚点和一条前瞻，置顶与普通项共用游标。
  const rows = await db.qAll(`
    SELECT ${columns}${section === 'notes' ? publicCosmetics : ''}
    FROM ${table} h
    WHERE (${tuple('h')}) <= (
      SELECT ${tuple('a')} FROM ${table} a
      WHERE a.id = ? AND a.star_slug = 'liaoliao' AND a.status = 'approved'
        ${section === 'gallery' ? "AND a.kind IN ('wallpaper', 'fanart', 'sticker')" : ''}
    )
      AND h.star_slug = ? AND h.status = 'approved'
      ${section === 'gallery' ? "AND h.kind IN ('wallpaper', 'fanart', 'sticker')" : ''}
    ORDER BY ${sort}
    LIMIT ?
  `, before, 'liaoliao', PAGE_SIZE + 2);

  // 锚点已下架或被移除时，不能安全推断下一条的位置。
  if (Number(rows[0]?.id) !== before) fail(409, '内容已更新，请刷新后再试');
  const items = rows.slice(1, PAGE_SIZE + 1).map(row => {
    const item = Object.fromEntries(fields.map(key => [key, row[key]]));
    item.id = Number(row.id);
    item.member_verified = Number(row.member_verified) === 1 ? 1 : 0;
    if (section === 'notes') {
      item.cosmetics = item.member_verified && Array.isArray(row.cosmetics)
        ? row.cosmetics.map(({ item_id, category }) => ({ item_id, category })) : [];
    }
    return item;
  });
  return { items, next: rows.length > PAGE_SIZE + 1 ? items.at(-1).id : null };
}
