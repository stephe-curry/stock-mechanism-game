# 做空魔王城

基于 TypeScript、Vite 和 Three.js 的浏览器游戏。

## 本地试玩

使用 Node.js 22 和 pnpm 10.32.1：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## 发布到 GitHub Pages

1. 在 GitHub 创建仓库（免费账号建议使用公开仓库），将此项目上传到 `main` 分支，保留 `.github/workflows/deploy-pages.yml`。
2. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 在 **Actions → Deploy game to GitHub Pages → Run workflow** 手动触发首次发布。如果上传前已启用 Pages，推送 `main` 就会自动发布。
4. 等待工作流成功，打开工作流中 `github-pages` 环境的链接，分享给试玩者。通常地址为 `https://你的用户名.github.io/仓库名/`。

以后将更新推送到 `main`，会自动测试、构建并重新发布。部署只上传 `dist` 构建结果；`node_modules`、本地缓存和环境变量文件已加入 Git 忽略列表。

游戏使用相对资源路径，支持仓库子目录和 GitHub Pages 根域名。试玩者需要支持 WebGL 的浏览器，推荐使用电脑键鼠。

GitHub Pages 提供静态托管。每位试玩者独立游玩，存档保存在各自浏览器中；目前没有多人联机或跨设备存档同步。线上地址与本地地址的存档相互独立。

## 验证发布版本

```sh
pnpm test --run
pnpm build
pnpm preview
```

官方参考：[Vite 静态部署](https://vite.dev/guide/static-deploy)、[GitHub Pages 工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
