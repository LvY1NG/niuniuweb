# 了了浮光版整合至 dev

- 整合已完成。负责人 Codex，下一位待定。按维护者要求将本次提交直接快进至 Gitee 的 `dev`，不更新远端首页分支或 `main`，不发布网站。无关联 PR。
- 以 `feat/home-wanjac` 的 `31a2d65` 为基准，保留首页、三主题、写真与手动参数。此前各项记录中的未提交状态仅指当时的工作进度。本次一并纳入账号、小课堂、光标、[桌宠修复](pet-cursor.md)、五款小游戏和湖畔场景。具体改动见[交接入口](../HANDOVER.md)。
- 涉及 `stars/liaoliao/` 下的页面、路由、样式和功能模块，以及会员与攻略接口、部署文件、本地预览、测试和交接文档。未纳入本地数据及旧版工作树的未提交文件。
- 提交前通过 11 个脚本的语法检查、`node --test tests/guides.test.mjs` 及 `node dev/home-wanjac/check-media.cjs`。正式数据库、实体手机和线上环境未联调。窄屏复测范围见[游乐园记录](wanjac-scenery.md)。
- 接手先核对工作树和未提交修改，确认远端 `dev` 的提交后再从最新团队版本继续。沿用 `npm run preview:liaoliao` 预览，优先复测五个游戏在手机上的进出。
