# 四季来信的修改入口

以下是定位源码的索引。实际数值以当前工作树为准。

| 修改内容 | 文件及入口 |
| --- | --- |
| 页面结构、导航、按钮和弹窗 | `stars/liaoliao/index.html` |
| 季节配色、字号、间距、移动端断点 | `stars/liaoliao/style.css` 中的 `:root`、`[data-season]` 和媒体查询 |
| 季节文案、选图、环境音、拆信 | `stars/liaoliao/app.js` 中的 `seasons`、`applySeason`、`readLetter` |
| 光标与点击特效 | `assets/bunny.svg`、`assets/bib.svg`（均位于分站内）、`.bib-pop` 和 `popBib` |
| 多站共用的栏目 | `public/assets/star-modules.js` 和 `public/assets/star-modules.css` |

页面细节优先在分站目录中调整。需要修改共享模块时，先说明对其他主播页面的影响。保留减少动态效果、键盘操作和移动端可用性。涉及人物照片或投稿时，确认可使用范围，不将私聊或未授权素材放入仓库。
