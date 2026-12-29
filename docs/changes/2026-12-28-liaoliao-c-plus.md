# 了了 C+ 收藏、历史分页与投稿审核

## 阶段和范围

来自 wanjac 的 C+，由团队整合。共享接口、后台、数据库和部署配置已确认分开评审，当前未发布。见[模型索引](../DATABASE.md)、[接口](../API.md#了了分站)及[运维手册](../../deploy/ops-README.md#了了投稿预审与回退)。`db.mjs` 的 `initPgSchema` 由 API、采集器和后台任务调用。后台任务即使跳过重索引也执行本次变化。`cosmos.mjs` 及 `liaoliao-*.mjs` 负责业务读写。

## 差异

| 对象 | 旧定义 | 候选定义及用途 | 对旧版影响 |
| --- | --- | --- | --- |
| `liaoliao_favorites` | 无 | `member_id BIGINT NOT NULL` 外键引用 member_users，`photo_key TEXT` 和 `gallery_id BIGINT` 二选一且必须选一，后者引用 gallery_items。两外键均 ON DELETE CASCADE。`created_at BIGINT NOT NULL` 为毫秒时间戳。各列均无默认值。唯一键为 (member_id, photo_key) 和 (gallery_id, member_id)。 | 旧版不查询。下架保留引用，彻底删除会员或图库作品会清理相关行。 |
| `idx_ll_gallery_history` | 无 | gallery_items 按 star_slug、created_at 降序、id 降序，仅 approved 的 wallpaper、fanart、sticker | 旧查询可继续使用原索引。 |
| `idx_ll_notes_history` | 无 | wall_notes 按 star_slug、pinned 降序、created_at 降序、id 降序，仅 approved | 置顶和同毫秒时顺序稳定。 |
| `idx_ll_memes_history` | 无 | memes 按 star_slug、id 降序，仅 approved | 不改原有排序。 |
| `idx_wall_notes_pending`、`idx_memes_pending`、`idx_clips_pending`、`idx_gallery_items_pending` | 无 | 各表按 star_slug、created_at 降序、id 降序，仅 pending，供授权统计和列表使用 | 索引覆盖各分站，写入与审核会维护对应条目。 |
| 四表 status | 已有 pending、approved、rejected | 了了新水友稿可按配置进入 pending。留空沿用直发。无新枚举、无历史数据重写。 | 旧界面可能将收稿误解为公开。 |

## 升级与回退

1. 先记录脱敏的各站状态计数、表大小、索引定义、有效性与可用磁盘，备份会员、四张投稿表、已有收藏与上传目录，验证备份可恢复。新增收藏表初始 0 行。索引条目规模按上述筛选条件估算，每条符合条件的记录对应一个索引项，生产字节数和耗时须按实际数据预估。
2. 低峰由一个实例先初始化。收藏表和每条新索引分别以事务级咨询锁串行，同一数据库内按 schema 区分，防止并行升级时抢建同名对象。索引沿用逐项检查。普通建索引可能暂时阻塞所在表写入，不能假设无锁。建议先以 8 秒锁等待上限演练，按维护窗口设语句超时。出现超时、死锁、写入堆积或采集延迟告警即停止后续发布，检查锁与实际对象状态。
3. 核对新表约束、七个索引和旧表计数后再滚动启动其他服务。没有回填、批次或删除任务。失败的单条 DDL 随事务回滚，已完成的对象保留，核对后可重跑。验证游客、本人、他人、切号、限额、下架恢复、跨页定位和待审统计。
4. 回退前暂停新写入，切回配套前端和旧 API。保留表和索引以及历史审核状态。再次升级后核对收藏及待审数。删除收藏表、永久删除作品或会员会失去相关数据，须另行审批和备份。切回代码无法撤销此类删除。

## 本地验收

PostgreSQL 16 回环临时库验证空库、旧版初始化后升级、重复初始化、并发收藏及同源投稿去重。图库和留言各 24,000 条、收藏 500 条，重复初始化后计数不变。`EXPLAIN (ANALYZE, BUFFERS)` 对首段和深页均按主键读取 1 个锚点，主查询读取 26 行。置顶、同毫秒和失效锚点通过。回执每表先限 11 条，精确待审总数仍需统计授权范围内全部待审行。可用 tests/liaoliao-pg-integration.test.mjs 在独立库复测并发初始化。未做生产备份恢复、故障注入或线上负载测试。发布后由维护者补实际批次、验收结果和关联 PR。
