import collection from './stars/liaoliao/collection98.js';

export const FAVORITES_LIMIT = 500;
const photoKeys = new Set(collection.catalog.map(([id, , key]) => key || 'portrait-' + id));
for (const [key] of collection.extras) photoKeys.add(key);

function fail(status, message, code) {
  throw Object.assign(new Error(message), { favoriteStatus: status, favoriteCode: code });
}

function requireMember(memberId) {
  if (!Number.isSafeInteger(memberId) || memberId <= 0) fail(401, '请先登录水友账号');
}

export function isFavoriteGallery(row) {
  return row?.star_slug === 'liaoliao' && row.status === 'approved'
    && (row.kind === 'wallpaper' || row.kind === 'fanart');
}

// memberId 来自会话。前端传来的编号只用于识别切号前发出的旧请求。
export function validateFavorite(memberId, body) {
  requireMember(memberId);
  if (!body || !Number.isSafeInteger(body.memberId)) fail(400, '请提供当前水友编号');
  if (body.memberId !== memberId) fail(409, '账号已切换，请重新打开收藏');
  const { item, active } = body;
  if (typeof active !== 'boolean' || typeof item !== 'string') fail(400, '收藏参数有误');
  if (item.startsWith('photo:') && photoKeys.has(item.slice(6))) {
    return { item, active, photoKey: item.slice(6), galleryId: null };
  }
  const match = /^gallery:([1-9]\d{0,15})$/.exec(item);
  if (!match || !Number.isSafeInteger(Number(match[1]))) fail(400, '没有这张写真');
  return { item, active, photoKey: null, galleryId: Number(match[1]) };
}

export async function readFavorites(db, memberId) {
  requireMember(memberId);
  // 从收藏引用直接取作品，早于分站最近 120 张的稿件仍可显示。
  const rows = await db.qAll(`
    SELECT f.photo_key, g.id, g.star_slug, g.status, g.kind, g.title,
           g.aspect, g.image_url, g.author_nick, g.created_at
    FROM liaoliao_favorites f
    LEFT JOIN gallery_items g ON g.id = f.gallery_id
    WHERE f.member_id = ?
    ORDER BY f.created_at DESC, f.gallery_id DESC, f.photo_key
  `, memberId);
  const items = [], gallery = [];
  for (const row of rows) {
    if (photoKeys.has(row.photo_key)) {
      items.push('photo:' + row.photo_key);
    } else if (isFavoriteGallery(row)) {
      const { id, title, kind, aspect, image_url, author_nick, created_at } = row;
      items.push('gallery:' + id);
      gallery.push({ id, title, kind, aspect, image_url, author_nick, created_at });
    }
  }
  return { memberId, items, gallery };
}

export async function updateFavorite(db, memberId, body) {
  const { active, photoKey, galleryId } = validateFavorite(memberId, body);
  return db.withTx(async tx => {
    // 同一会员的收藏写入串行，避免两端在临近上限时同时添加。
    const member = await tx.qGet('SELECT id FROM member_users WHERE id = ? AND disabled = 0 FOR UPDATE', memberId);
    if (!member) fail(401, '请重新登录水友账号');
    if (galleryId !== null) {
      const work = await tx.qGet('SELECT star_slug, status, kind FROM gallery_items WHERE id = ? FOR SHARE', galleryId);
      if (!isFavoriteGallery(work)) fail(404, '作品暂时不可用');
    }
    if (active) {
      const inserted = await tx.qGet(`
        INSERT INTO liaoliao_favorites (member_id, photo_key, gallery_id, created_at)
        VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING member_id
      `, memberId, photoKey, galleryId, Date.now());
      // 隐藏项不占名额。恢复公开后可暂时超过新增上限，不能裁掉用户原有的收藏。
      const result = await readFavorites(tx, memberId);
      if (inserted && result.items.length > FAVORITES_LIMIT) fail(409, '收藏已满，请先整理收藏', 'limit');
      return result;
    }
    await tx.qRun('DELETE FROM liaoliao_favorites WHERE member_id = ? AND (photo_key = ? OR gallery_id = ?)',
      memberId, photoKey, galleryId);
    return readFavorites(tx, memberId);
  });
}
