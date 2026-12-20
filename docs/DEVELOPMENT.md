# 第一次加入和日常接力

仓库地址为 [liaoliaobb/iliao](https://gitee.com/liaoliaobb/iliao)。每人使用自己的 Gitee 账号。维护者邀请成员后，请确认成员对本仓库有读写权限。只有负责合并和管理仓库的人才需要相应管理权限。

## 第一次加入

在准备放项目的目录中运行以下命令。已有项目的维护者跳过本步，避免在项目内嵌套克隆。

```sh
git clone --branch dev https://gitee.com/liaoliaobb/iliao.git
cd iliao
git remote -v
git status -sb
```

VS Code 和 Codex 都打开刚克隆的同一个目录。凭据只在本机 Git 登录框中输入。不要把令牌放进仓库地址、文档或聊天。

下文假设团队远程名为 `origin`。**保留了原作者 GitHub 关联的维护者**请用 `gitee` 代替下文所有 `origin`，包括 `origin/dev`。用 `git remote get-url --push origin` 或 `git remote get-url --push gitee` 先核对目标。维护者本机原有的 `main` 跟踪 GitHub，团队稳定版应以 Gitee 的 `main` 为准。

## 新任务

先在 Gitee Issue 或群里约定负责人、范围和交接文件名。以下用 `feat/music` 举例，换成实际任务名。工作区有未提交修改时先保留并核实归属，不要直接切换分支。

```sh
git status -sb
git switch dev
git pull --ff-only origin dev
git switch -c feat/music
```

## 交给下一位

1. 在同一分支复制 [模板](handoffs/TEMPLATE.md) 为 `docs/handoffs/music.md`。已有记录就更新原文件。并行任务各写各的文件。
2. 检查差异，只选择本次的文件。下面以修改了分站脚本为例。

```sh
git diff
git add -- stars/liaoliao/app.js docs/handoffs/music.md
git diff --cached --stat
git diff --cached --check
git commit -m "记录音乐功能当前进度与待办"
git push -u origin HEAD
git rev-parse --short HEAD
git ls-remote origin refs/heads/feat/music
```

3. 确认远程提交号与本地一致，在群里发出交接消息，例如「交棒给小林，分支 feat/music，提交号填实际短号，先读 docs/handoffs/music.md」。交棒后暂停在该分支写入，等下一位确认接手。未推送的文件对方看不到。

## 接手未完成的任务

核对交接消息，确认前一位已停写。若本地还没有该任务分支，运行以下命令。

```sh
git status -sb
git fetch origin
git switch --track origin/feat/music
git log -1 --oneline
```

已有同名本地分支时，改用 `git switch feat/music` 和 `git pull --ff-only origin feat/music`。若提交号与交接消息不符，或快进失败，先联系上一位核实。不要强推、清理或重置。

## 完成和合并

任务完成后在 Gitee 发起 Pull Request，源为任务分支，目标为 `dev`。说明变更、验证和遗留问题，附交接文件路径。由其他成员复核后合并。维护者从 `dev` 向 `main` 发起稳定版合并，更新变更记录。建议在 Gitee 上保护 `main`，限制直接推送。网站发布单独决定。
