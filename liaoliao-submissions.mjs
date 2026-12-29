// 仅对了了的水友投稿生效。省略配置时沿用直接上架，后台和自动同步另走原流程。
const galleryKinds = new Set(['wallpaper', 'fanart', 'sticker']);
const validTypes = new Set(['all', 'wall', 'clip', 'meme', 'gallery', ...galleryKinds]);

function parseReview(value) {
  if (!value.trim()) return new Set();
  const types = value.toLowerCase().split(/[,，\s]+/).filter(Boolean);
  return types.length && types.every(type => validTypes.has(type)) ? new Set(types) : null;
}

// 配错不能悄悄变成直接上架，也不能影响其他分站。启动时只提示一次，不打印配置原文。
const configured = process.env.LIAOLIAO_REVIEW_TYPES || '';
const initial = parseReview(configured);
if (!initial) process.emitWarning('LIAOLIAO_REVIEW_TYPES 配置无效，了了分站六类水友投稿均转待审。请修正配置并重启 API。',
  { code: 'LIAOLIAO_REVIEW_INVALID' });

export function submissionStatus(slug, kind, policy = process.env.LIAOLIAO_REVIEW_TYPES || '') {
  if (slug !== 'liaoliao') return 'approved';
  const review = policy === configured ? initial : parseReview(policy);
  if (!review) return 'pending';
  const pending = review.has('all') || review.has(kind) || (galleryKinds.has(kind) && review.has('gallery'));
  return pending ? 'pending' : 'approved';
}
