/**
 * 海报查看器入口（规范 §6.2.5.7）。
 *
 * 为什么单独成文件：查看器只是「海报轮播的一种打开方式」，
 * 把它与轮播状态机解耦后，轮播脚本不必直接依赖弹窗模块的内部实现，
 * 后续若新增键盘 / 手势 / 点击热区，只需要改这里。
 */
import type { ModalApi } from './modal';
import type { MediaItem } from './types';

export interface LightboxOptions {
  /** 通用弹窗 API（openViewer 复用弹窗壳：遮罩、计数、箭头、关闭、双击全屏、焦点陷阱） */
  api: ModalApi;
  /** 查看器媒体范围：作品详情页传 poster[] 全量，不跨来源 / 不跨作品 */
  media: MediaItem[];
  /** 查看器无障碍名称，同时用作图片 alt */
  label: string;
  /** 打开时停在轮播当前张（由轮播脚本提供，避免两份下标各自漂移） */
  getIndex: () => number;
}

export interface Lightbox {
  /** 以当前轮播张为起点打开查看器；媒体为空时静默返回 */
  open(trigger: HTMLElement): void;
}

/**
 * 创建查看器控制器。
 * 关闭后的焦点归还在弹窗侧完成：trigger 会被记录为触发元素。
 */
export function createLightbox(options: LightboxOptions): Lightbox {
  const { api, media, label, getIndex } = options;

  return {
    open(trigger: HTMLElement): void {
      if (!media.length) return;
      const index = Math.min(Math.max(getIndex(), 0), media.length - 1);
      api.openViewer(media, index, trigger, label);
    },
  };
}
