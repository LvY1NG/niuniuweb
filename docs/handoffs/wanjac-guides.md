# 浮光版整合水友账号、了了小课堂与小兔光标

- 本地整合由 Codex 完成。任务分支为 `feat/home-wanjac`，起点为团队 Gitee 的 `31a2d65`。下一位待定，无 PR，未暂存、提交、推送或发布。
- 负责人指定今后以 wanjac 三主题浮光 V9.8.8 为页面基准。保留浮光首页、主题、写真、音频、桌宠、星光交互和现有署名。原 `dev` 工作树的未提交文件保留原位，两个工作树的本地数据独立。
- `stars/liaoliao/index.html`、`app.js`、`guides.js`、`guides.css` 接入独立路由 `#/guides`、手机六栏导航及主站 `/assets/member-ui.js`。小课堂独立取数，支持详情链接、分类、搜索、投稿和管理。从名场面切到小课堂会卸载原播放器。
- `cursor.css`、`cursor.js` 沿用分站已有的小兔与口水巾 SVG，点击尺寸 40 × 36 像素。`effects.js` 改为观察首页容器，避免隐藏的旧图层暂停首页手写标题。
- `liaoliao-guides.mjs`、`cosmos.mjs`、`server.mjs`、`deploy/Dockerfile` 提供正式接口和资源版本。沿用主站会员会话和管理员身份，启动时初始化 PostgreSQL 攻略与授权表。游客可读公开版，会员可存私稿、送审和撤回。总站长可授权或撤权，审核员可退回、发布、下架及删除，修订通过前保留原公开版。
- `dev-preview.mjs`、`dev/guide-preview.mjs` 和 `dev/home-wanjac/preview.cjs` 仅在本地模拟会员和站长。使用测试账号，数据写入忽略的 `data/liaoliao-preview/guides.local.json`，同一工作树的两个预览入口共享本地文件，会话按端口隔离。主站账本等功能在独立预览中不可用。

## 验证和接手

1. 在目标工作树根目录运行 `npm run preview:liaoliao`。原站占用 3000 时先在 PowerShell 设置 `$env:PORT='3001'`。打开 [首页](http://127.0.0.1:3001/star/liaoliao) 和 [小课堂](http://127.0.0.1:3001/star/liaoliao#/guides)。响应头为 snapshot，页面引用的 69 个脚本、样式和 SVG 与磁盘一致。独立预览 39496 的页面、会员脚本、会员和攻略接口均返回 200。
2. `node --test tests/guides.test.mjs` 通过，覆盖注册登录、权限隔离、撤回、退回重投、版本冲突、审核及撤权。`node dev/home-wanjac/check-media.cjs` 通过，含 5 组写真、13 个实况和 3 条精选切片。
3. 内置浏览器检查游客登录弹窗、搜索详情、模拟站长、成员管理、编辑预览和退出，未发布测试稿。登录后在 320 至 1440 像素的 12 个宽度检查页头及横向溢出，检查了桌面小兔光标、文本光标和点击动画。原栏目可切换。
4. 接手先核对远程提交、当前分支和工作区，确认写入人已交接。真实主站会话、PostgreSQL、Docker 及公网尚未联调。正式上线前由总站长同步部署前后端、复核审核权限和六篇示例。仅复制静态页面无法提供多人投稿与审核。
