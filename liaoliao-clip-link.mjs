import { extractBvidFromUrl } from './bili-sync.mjs';

// 正式投稿和离线预览共用。只按主机名识别平台，不展开短链或读取落地页。
export function clipLink(url) {
  const host = new URL(url).hostname.toLowerCase();
  const on = domain => host === domain || host.endsWith('.' + domain);
  const bvid = extractBvidFromUrl(url);
  if (on('bilibili.com') || on('b23.tv')) {
    return { bvid, platform: 'bilibili', title: bvid ? 'B站切片 · ' + bvid : 'B站切片' };
  }
  if (on('douyin.com') || on('iesdouyin.com')) return { bvid, platform: 'douyin', title: '抖音切片' };
  if (on('huya.com')) return { bvid, platform: 'huya', title: '虎牙切片' };
  if (on('xiaohongshu.com') || on('xhslink.com')) return { bvid, platform: 'xhs', title: '小红书切片' };
  return { bvid, platform: 'other', title: '水友切片' };
}

// fetchVideoBrief 的 2 秒超时不含首次准备请求。限制投稿的总等待，迟到的数据不再改稿。
export async function briefForClip(engine, bvid) {
  let timer;
  try {
    return await Promise.race([
      engine.fetchVideoBrief(bvid),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 2100); })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
