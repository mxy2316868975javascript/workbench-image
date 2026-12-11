# workbench-image 项目约定

## 代码阅读纪律

目标是避免在同一个会话里反复打开同一批文件。

- 定位先读 `docs/architecture.md`（约 350 行）：路由表、IndexedDB 表结构、各模块职责都在里面，多数定位需求读完就不必再翻源码。
- 禁止整文件读取。先用 `grep -n "<符号>"` 定位，再读命中行前后 40 行。
- 单次任务里同一个文件最多读两次：第一次定位，第二次改前确认。要读第三次说明第一次读错了，停下来重新定位。
- 查调用关系用 `codegraph explore "<问题或符号>"`，索引在 `.codegraph/`；改完代码跑 `codegraph sync` 增量更新。
- 探测范围超过 3 个文件时派 Explore subagent，只把结论带回主会话，不要在主线里逐个打开。

## 提交

- commit message 用中文。
