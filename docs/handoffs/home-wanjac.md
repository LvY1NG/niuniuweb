# 了了 · 三主题浮光 V9.8.8

wanjac 在 feat/home-wanjac 从团队 dev 导入的独立首页方案，待评审。保留五个板块、三主题切换、写真组图和实况、桌宠衣橱与音频。分站依赖位于 stars/liaoliao 内，不改其他主播和共享模块。

从仓库根目录运行 `node dev/home-wanjac/preview.cjs`，访问 http://127.0.0.1:39496/star/liaoliao?motion=full#/home 。开发预览使用内容快照，直播状态来自上游，互动写入 Git 忽略的 wall.local.json。不要将预览服务用于生产。

JS 语法及 `node dev/home-wanjac/check-media.cjs` 已检查，含 5 组写真、13 个实况文件和 3 条精选切片。接手后请复核手机和桌面效果及实时接口差异。未合并或部署。
