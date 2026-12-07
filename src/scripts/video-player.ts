/**
 * 视频四级级联加载（通用弹窗与作品弹窗共用）：
 *   1) 有 embed 直接用；否则按 url 域名匹配本地播放器规则生成 iframe（可只加载首帧）
 *   2) 规则匹配失败 → 有 poster 则显示封面，点击后再尝试直接加载
 *   3) 上一步失败 → <video src="url"> 直链尝试
 *   4) 全部失败 → 三语失败占位图 + 「跳转原始来源」提示
 *
 * 该模块只负责渲染单个媒体到给定容器，并暴露 destroy() 清理 iframe / 全屏 / 事件。
 */
import { assetPath } from '../lib/paths';
import { matchVideoProvider } from '../lib/video-providers';
import type { MediaItem } from './types';

export interface VideoUiText {
  playVideo: string;
  videoFailed: string;
  viewOnProvider: string;
}

/** 图片加载失败占位图（卡片 / 封面图共用） */
const PLACEHOLDER = assetPath('/images/placeholder-failed.webp');
/** 视频加载失败占位图：三语提示「视频加载失败，请查看原始来源」 */
const VIDEO_PLACEHOLDER = assetPath('/images/placeholder-video-failed.webp');

/** 给图片贴统一的失败兜底：加载失败时替换为三语占位图，避免死循环 */
function attachImageFallback(img: HTMLImageElement): void {
  img.addEventListener(
    'error',
    () => {
      if (img.dataset.fallbackApplied) return;
      img.dataset.fallbackApplied = '1';
      img.src = PLACEHOLDER;
    },
    { once: true },
  );
}

/** 创建 iframe 播放器 */
function createIframe(src: string, title: string): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.title = title;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'no-referrer';
  return frame;
}

/** 创建失败兜底区块：只展示三语视频失败图，提示与跳转入口都在图内 */
function createFailure(text: VideoUiText): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'video-fallback';
  const img = document.createElement('img');
  img.src = VIDEO_PLACEHOLDER;
  img.alt = text.videoFailed;
  img.className = 'video-fallback__image';
  wrap.append(img);
  return wrap;
}

/** 以封面图作为「点击后再加载」的中间步骤 */
function createPosterStage(poster: string, title: string, playLabel: string, onClick: () => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'video-poster';
  const img = document.createElement('img');
  img.src = poster;
  img.alt = title;
  img.className = 'video-poster__image';
  attachImageFallback(img);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'video-poster__play';
  button.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d="M9 6 L22 14 L9 22 Z" fill="currentColor"/></svg>';
  button.setAttribute('aria-label', playLabel);
  button.addEventListener('click', onClick, { once: true });
  wrap.append(img, button);
  return wrap;
}

/** 尝试 <video> 直链；error 时回调失败 */
function createDirectVideo(url: string, title: string, onError: () => void): HTMLVideoElement {
  const video = document.createElement('video');
  video.src = url;
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('aria-label', title);
  video.addEventListener('error', onError, { once: true });
  return video;
}

export interface RenderedVideo {
  /** 销毁时清理 iframe / video / 全屏 */
  destroy: () => void;
  /** 当前是否处于 iframe 播放态（供双击全屏判断） */
  isEmbed: boolean;
}

/**
 * 渲染一个视频媒体到容器。
 * @param container 媒体容器
 * @param media 视频媒体项
 * @param title 无障碍标题
 * @param text UI 文案
 */
export function renderVideo(
  container: HTMLElement | null,
  media: MediaItem,
  title: string,
  text: VideoUiText,
): RenderedVideo {
  let frame: HTMLIFrameElement | null = null;
  let video: HTMLVideoElement | null = null;
  let destroyed = false;

  const clear = (): void => {
    frame?.remove();
    video?.pause();
    video?.remove();
    frame = null;
    video = null;
  };

  const fail = (): void => {
    if (destroyed) return;
    clear();
    container?.replaceChildren(createFailure(text));
  };

  const direct = (): void => {
    if (destroyed) return;
    clear();
    video = createDirectVideo(media.url, title, fail);
    container?.replaceChildren(video);
  };

  const withPosterThen = (): void => {
    if (destroyed) return;
    if (media.poster) {
      clear();
      container?.replaceChildren(
        createPosterStage(media.poster, title, text.playVideo, direct),
      );
    } else {
      direct();
    }
  };

  // 步骤 1：embed 优先，否则本地规则匹配
  const embed = media.embed || matchVideoProvider(media.url)?.embedUrl || null;
  if (embed) {
    clear();
    frame = createIframe(embed, title);
    container?.replaceChildren(frame);
  } else {
    // 步骤 2/3：封面 → 直链 → 兜底
    withPosterThen();
  }

  return {
    destroy: () => {
      destroyed = true;
      clear();
    },
    isEmbed: Boolean(frame),
  };
}

/** 渲染图片媒体（含失败占位图） */
export function renderImage(
  container: HTMLElement | null,
  url: string,
  title: string,
): void {
  if (!container) return;
  const existing = container.querySelector('img');
  const img = existing ?? document.createElement('img');
  // 重置失败标记，避免复用节点时跳过占位图
  delete img.dataset.fallbackApplied;
  img.src = url;
  img.alt = title;
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  attachImageFallback(img);
  if (!existing) container.replaceChildren(img);
}
