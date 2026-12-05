# 评论默认头像（素材源）

- 来源帖子：<https://www.miyoushe.com/sr/article/56199085>《【绝区零】绝区零绳网头像无水印版》
- 发帖人：哈尼莱蒙（uid 341516247）
- 内容：该帖子中发帖人发布的 11 张绳网头像图片

## 目录

- `source/NN.jpg`：从帖子下载的原图（1264×1264），**不参与站点构建**
- `source/manifest.json`：帖子 id / 作者 / 原始图片 URL / 下载时间，便于溯源与重新生成
- 线上使用的压缩图在 `public/img/comments/default-avatars/NN.webp`（256×256 WebP）

## 重新抓取

在 Blog 根目录执行：

```bash
pnpm avatars:fetch
```

脚本会重新读取帖子接口、下载全部图片并生成 WebP。**任何一张下载 / 解码失败都会整体退出，不覆盖现有头像池**；
若帖子图片数量变化，脚本会提示同步 `ZZZBlogComments/src/avatars.ts` 的 `DEFAULT_AVATAR_FILES`。

> 素材版权归原帖作者 / 米哈游所有，仅用于本站评论默认头像。
