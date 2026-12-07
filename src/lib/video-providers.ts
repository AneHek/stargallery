/**
 * 视频播放器规则表：按来源页 url 匹配域名、提取 ID、生成播放器 iframe 地址。
 * 未匹配域名返回 null，调用方静默进入「poster 封面」级联步骤。
 * duration 等角标由媒体项自带，与播放器无关。
 */

export interface ProviderMatch {
  /** 生成的 iframe 播放器地址 */
  embedUrl: string;
  /** 平台标识（用于 i18n / 日志） */
  provider: 'youtube' | 'bilibili' | 'vimeo' | 'tencent';
}

interface ProviderRule {
  /** 匹配来源页 url 的正则 */
  pattern: RegExp;
  /** 从匹配结果提取视频 ID，参数 raw 为 url 字符串、m 为 pattern 匹配 */
  extract: (raw: string, m: RegExpMatchArray) => string | null;
  /** 用 ID 生成播放器地址 */
  build: (id: string) => string;
}

/** 提取 URL 查询参数 */
function queryParam(url: string, key: string): string | null {
  try {
    return new URL(url).searchParams.get(key);
  } catch {
    return null;
  }
}

const RULES: ProviderRule[] = [
  {
    // youtu.be/<id> 或 youtube.com/watch?v=<id> 或 /embed/<id> / /shorts/<id>
    pattern: /(?:youtube\.com|youtu\.be)\/(?:watch\?|embed\/|shorts\/)?([^/?&#]+)/i,
    extract: (raw) => {
      const v = queryParam(raw, 'v');
      if (v) return v;
      const m = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|shorts\/|v\/))([^/?&#]+)/i);
      return m?.[1] ?? null;
    },
    build: (id) => `https://www.youtube.com/embed/${encodeURIComponent(id)}`,
  },
  {
    // bilibili.com/video/BVxxx 或 b23.tv/xxx；保留 cid/p 参数以定位分 P
    pattern: /bilibili\.com\/video\/(BV[0-9A-Za-z]+)|b23\.tv\//i,
    extract: (raw) => {
      const bv = raw.match(/(BV[0-9A-Za-z]+)/)?.[1] ?? null;
      return bv;
    },
    build: (id) => `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(id)}&autoplay=0`,
  },
  {
    // vimeo.com/<id>
    pattern: /vimeo\.com\/(\d+)/i,
    extract: (raw) => raw.match(/vimeo\.com\/(\d+)/i)?.[1] ?? null,
    build: (id) => `https://player.vimeo.com/video/${encodeURIComponent(id)}`,
  },
  {
    // 腾讯视频：v.qq.com/x/page/<vid>.html（也兼容 /x/cover/ 与已是 iframe?vid= 的地址）
    pattern: /v\.qq\.com\/(?:x\/(?:page|cover)\/|iframe\/player\.html\?vid=)([0-9A-Za-z]+)/i,
    extract: (raw) =>
      queryParam(raw, 'vid') ??
      raw.match(/v\.qq\.com\/x\/(?:page|cover)\/([0-9A-Za-z]+)/i)?.[1] ??
      null,
    build: (id) => `https://v.qq.com/iframe/player.html?vid=${encodeURIComponent(id)}`,
  },
];

/** 按来源页地址匹配播放器；未匹配返回 null */
export function matchVideoProvider(url: string): ProviderMatch | null {
  if (!url) return null;
  for (let i = 0; i < RULES.length; i += 1) {
    const rule = RULES[i];
    if (!rule.pattern.test(url)) continue;
    const match = url.match(rule.pattern);
    if (!match) continue;
    const id = rule.extract(url, match);
    if (!id) continue;
    // 规则顺序与平台标识一一对应；新增规则时需同步补齐此表
    const provider = (['youtube', 'bilibili', 'vimeo', 'tencent'] as const)[i];
    return { embedUrl: rule.build(id), provider };
  }
  return null;
}
