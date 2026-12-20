# 了了 · 浮光 V9.6

wanjac 在 feat/home-wanjac 基于团队 dev 导入独立首页方案，待团队评审。保留现有五个板块、实况、桌宠衣橱、导航动效和音频，未修改共享模块。分站依赖位于 stars/liaoliao 内。

从仓库根目录运行 `node dev/home-wanjac/preview.cjs`，浏览器打开 http://127.0.0.1:39496/star/liaoliao?motion=full#/home 。该预览使用内容快照，直播状态来自上游，互动只写入忽略的 wall.local.json。不要将预览服务用于生产。

已检查页面本地引用、JS 语法、资源 HTTP 响应和视频范围请求。接手后请复核桌面与手机效果，确认团队实时接口数据与快照的差异。没有合并或部署。
