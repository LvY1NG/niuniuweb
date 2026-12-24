# 了了团队交接入口

## 当前起点

- 当前开发版本见[主站同步记录](handoffs/upstream-dev-sync.md)。团队热更新使用 `npm run preview:liaoliao`，主站只读预览使用 `npm run preview`。以下为早期整合记录。

- 团队开发请从 Gitee 的 `dev` 获取[浮光版整合记录](handoffs/dev-integration.md)对应的完整网站。

- 了了分站后续以 `feat/home-wanjac` 的三主题浮光版为页面基准。保留原项目的共享模块与许可证。请先读[首页交接](handoffs/home-wanjac.md)、[账号、小课堂与光标整合记录](handoffs/wanjac-guides.md)、[浮光版复核记录](handoffs/wanjac-parity.md)、[知了游乐园接入记录](handoffs/wanjac-park.md)及[湖畔场景记录](handoffs/wanjac-scenery.md)。
- 重点保护手动调整的页面参数。初始版本的口水巾是 40 × 36 像素，后续以分支最新源码为准。
- 当前没有指定下一项业务功能。先与负责人确认任务，不要根据示例自行开工。
- 首次协作请读 [开发指南](DEVELOPMENT.md)。接手进行中的任务，以交接消息给出的分支、提交号和 [对应记录](handoffs/) 为准。任务未合入前，记录只在任务分支上。

## 给下一位 Codex 的指令

> 先读 AGENTS.md、docs/HANDOVER.md 和本次任务的交接文件。核对远程仓库、当前分支、提交号和工作区修改。总结上一个人已做的工作、待办和风险，再继续我指定的任务。保留已有手动修改，冲突时先询问。结束后更新本任务的交接文件，列出验证结果。未经授权不提交、不推送、不发布。

## 交接约定

一项任务一份记录，一次只由一人写同一分支。交接记录和代码同一次提交，最终提交号通过群消息或 PR 传递，避免把提交号写回该提交本身。记录中只保留继续工作所需的信息。
