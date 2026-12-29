const { reels } = require('./stars/liaoliao/collection98.js');

// 与 cinema88 的放映台一致，明确指定分 P 的链接只能作为独立切片。
const isOriginal = c => c.platform === 'bilibili' && !/[?&]p=[1-9]\d*(?=[&#]|$)/.test(c.url || '');

const isPublic = c => (c.star_slug == null || c.star_slug === 'liaoliao')
  && (c.status == null || c.status === 'approved');
const ordinary = c => ![true,1,'1'].includes(c.featured) && Number(c.created_at)>0;
const reelKeys = new Set(reels.map(([bv]) => bv));
const recentSize = 3;

// 前 200 条及历史分页按原片顺序。放映台与最近收录只追加缺失的公开 ID，
// 两次查询独立。先取全站最新三条普通稿，再与已有条目去重，不能按缺额补更早的稿。
module.exports = async function withReels(first, total, lookup, latest) {
  if (first.length !== 200 || !(Number(total) > first.length)) return first;
  const missing = new Set(reelKeys);
  for (const clip of first) if (isOriginal(clip)) missing.delete(clip.bvid);
  if (!missing.size && !latest) return first;
  const [candidates, arrivals] = await Promise.all([
    missing.size ? lookup([...missing]) : [],
    latest ? latest(recentSize + reelKeys.size) : []
  ]);
  const extras = [];
  const ids = new Set(first.map(c => String(c.id)));
  const append = clip => {
    if (clip && !ids.has(String(clip.id))) {
      ids.add(String(clip.id));
      extras.push(clip);
    }
  };
  for (const bv of missing) {
    append(candidates.find(c => c.bvid === bv && isOriginal(c) && isPublic(c)));
  }
  // 放映台原片不占新稿名额，明确指定分 P 的片段仍可独立收录。
  arrivals.filter(c => isPublic(c) && ordinary(c) && !(isOriginal(c) && reelKeys.has(c.bvid)))
    .slice(0, recentSize).forEach(append);
  return extras.length ? first.concat(extras) : first;
};
