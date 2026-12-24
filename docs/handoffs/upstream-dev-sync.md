# 同步牛牛宇宙主站到团队 dev

- 负责人为 Codex，下一位为团队维护者。本次只更新 Gitee 的 `dev`，不动 `main`，不部署。
- 来源为 [Soonkeira/niuniuweb 的 c71555e](https://github.com/Soonkeira/niuniuweb/commit/c71555edcc4fcdf9eee991f686928411812bf803)，已包含[了了分站 PR #68](https://github.com/Soonkeira/niuniuweb/pull/68)。上游补充了共建者署名和账号脚本版本号。七首点播歌曲及歌单不在当前分站中，历史提交未改写。
- 两个仓库的历史独立。以团队本地 `dev` 的 `63a9bfc` 为父提交，按主站快照更新。此前远端 `dev` 为 `c7f6570`，可直接快进。分站、公共前端、部署目录、后端模块与主站一致。上游生产代码与数据契约见 [主站开发地图](../README.md)。
- 保留团队交接文档、协作规范、忽略规则和开发工具。主站协作规范另存为 [UPSTREAM-AGENTS.md](../UPSTREAM-AGENTS.md)。package.json 仅增加团队预览命令。开发快照和模拟账号代码均位于 dev 目录内，不复制到生产镜像。
- 用 `npm run preview:liaoliao` 在本机热更新。该入口沿用团队资料、测试账号和本地投稿数据，已适配新审核接口。快照引用的独有封面、头像和表情由 `dev/home-wanjac/snapshot/` 提供。仅限测试账号。使用 `npm run preview` 则走主站的只读预览。
- 通过 `node --test tests/community.test.mjs tests/guides.test.mjs tests/liaoliao-guides.test.mjs` 的 4 个测试和 `node dev/home-wanjac/check-media.cjs`。本地 Chrome 在 390px 和 1440px 下检查了环境音、故事、小课堂、表情和有声切片。70 份脚本与样式和磁盘一致，20 个快照图片地址可读取，七首歌及歌单的旧地址均返回 404。
- 未执行生产部署、完整数据库测试或实体手机测试。后续先检查工作区，再从 Gitee 的 dev 快进更新。若同步前的预览仍在运行，需重启才能加载新的预览服务代码。
