import {existsSync} from 'node:fs';
import {Config} from '@remotion/cli/config';

// 静帧用 JPEG，体积小且逐帧渲染更快
Config.setVideoImageFormat('jpeg');
// 覆盖已有产物，方便反复渲染
Config.setOverwriteOutput(true);

// 本机 Remotion 自带的 headless shell 存在启动后不渲染页面的问题，
// 优先使用系统 Chrome；找不到时保留默认 headless shell。
const browserCandidates = [
  process.env.REMOTION_BROWSER_EXECUTABLE,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter((path): path is string => Boolean(path));

const browserExecutable = browserCandidates.find((path) => existsSync(path));
if (browserExecutable) {
  Config.setBrowserExecutable(browserExecutable);
}
