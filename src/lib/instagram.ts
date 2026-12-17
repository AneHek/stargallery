/**
 * Instagram 帖子链接规则与提示图常量（v4.24）。
 * 服务端 schema / 数据序列化 / 前端内嵌共用，避免各文件重复维护正则。
 */

/** IG 帖子链接：/p/<短码>/、/reel/<短码>/、/reels/<短码>/、/tv/<短码>/（允许 www、查询串、结尾斜杠） */
export const INSTAGRAM_POST_PATTERN =
  /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;

/** 首项 IG 帖子未填 poster 时展示的三语提示图（public 下本地资源） */
export const IG_HINT_IMAGE = '/images/placeholder-ig-post.webp';

/**
 * 判断链接是否为 Instagram 帖子链接。
 * @param url 待判断链接
 * @returns 命中 IG 帖子规则返回 true
 */
export function isInstagramPost(url: string): boolean {
  return typeof url === 'string' && INSTAGRAM_POST_PATTERN.test(url);
}
