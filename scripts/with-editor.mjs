/**
 * dev / preview 启动包装（v4.26）：自动拉起本地编辑服务并运行 Astro。
 *
 * 用法：node scripts/with-editor.mjs <dev|preview> [...astro 附加参数]
 *  - 先探测 http://127.0.0.1:4329/api/edit/health：已在运行则复用，不重复启动；
 *  - 否则以子进程启动 tools/editor-server.mjs（仅监听 127.0.0.1）；
 *  - Astro 退出或收到 SIGINT / SIGTERM 时回收由本脚本启动的编辑服务子进程。
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] === 'preview' ? 'preview' : 'dev';
const extraArgs = process.argv.slice(3);
const port = Number(process.env.EDITOR_PORT ?? 4329);

/** 探测已运行的本地编辑服务（600ms 超时；任何异常都视为未运行） */
async function editorHealthy() {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/edit/health`, {
      signal: AbortSignal.timeout(600),
    });
    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

let editorChild = null;
let astroChild = null;
let shuttingDown = false;

/** 回收子进程并退出（只执行一次，避免信号重复触发） */
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (astroChild && astroChild.exitCode === null) astroChild.kill();
  if (editorChild && editorChild.exitCode === null) editorChild.kill();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function main() {
  if (await editorHealthy()) {
    console.log(`[edit] 复用已运行的本地编辑服务：http://127.0.0.1:${port}`);
  } else {
    editorChild = spawn(process.execPath, [join(root, 'tools/editor-server.mjs')], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, EDITOR_PORT: String(port) },
    });
    editorChild.on('exit', (code) => {
      if (!shuttingDown && code !== 0) {
        console.warn(`[edit] 本地编辑服务已退出（退出码 ${code}），页面编辑按钮将无法写回`);
      }
    });
    editorChild.on('error', (error) => {
      console.warn(`[edit] 本地编辑服务启动失败：${error.message}`);
    });
  }

  const astroBin = join(root, 'node_modules/astro/bin/astro.mjs');
  astroChild = spawn(process.execPath, [astroBin, mode, ...extraArgs], {
    cwd: root,
    stdio: 'inherit',
  });
  astroChild.on('error', (error) => {
    console.error(`[astro] 启动失败：${error.message}`);
    shutdown(1);
  });
  astroChild.on('exit', (code) => {
    shutdown(code ?? 0);
  });
}

void main();
