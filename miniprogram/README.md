# 九域图志

六角策略地图、地区档案、城市视角、顾问内阁、全国报告、专题和搜索均在端侧离线运行。主包包含页面、底图和索引，原生分包按需加载，读取包内 `.bin` 数据并在本地解码。总包体上限为 19.0 MB。单个分包的 `.bin` 数据不超过 1.75 MB（十进制 MB）。导出图片、复制 CSV 和分享视角使用微信原生能力。

## 微信开发者工具

直接导入 `miniprogram/` 作为项目目录。`project.config.json` 中的 `touristappid` 可用于本地模拟器预览和调试。正式上传前，将 `appid` 替换为已注册小程序的 AppID。打包配置显式包含 `.bin` 文件，并排除本 README。

## 重建与验证

在仓库根目录执行下列命令。构建需要 Python 3、Node.js、`brotli` 和 `libdeflate-gzip`，按 `datasets/registry.json` 接入地区指标，及 `datasets/resources.json` 同步生成网页资源和小程序数据包。包体接近上限时需要为构建所用的 Python 安装 `zopfli`，也可用 `uv run --with zopfli python tools/build_registered_data.py` 执行构建。

```sh
python3 tools/build_registered_data.py
node tools/verify_miniprogram_m1.mjs
node tools/verify_miniprogram_m2.mjs
node tools/verify_miniprogram_m3.mjs
node tools/verify_miniprogram_m4.mjs
```

M1 验证包体、资源与解码，M2 验证区划、指标与地图交互，M3 验证专题、对象、数据探索及导出分享。M4 验证策略地图、设施、城市视角、顾问内阁、全国报告、数值筛选、图志百科及分享恢复，并检查离线 API 和包体预算。M2、M3、M4 使用本机微信开发者工具的 `wcc` 和 `wcsc` 编译 WXML、WXSS，无需启动界面。可通过 `WECHAT_COMPILER_DIR` 指定编译器目录。

## 微信 AI 图志查询

技能 `regionalAtlas` 注册三个原子接口。它直接读取构建时生成的包内查询表，不需要联网查数、登录或模型密钥。地图侧保留原数据结构，大型专题资源用微信文件系统的 Brotli 读取接口解压。更新区域数据时通过原构建流程同时重建两侧，不要手工编辑生成表。

| 接口 | 可复测的输入 |
| --- | --- |
| searchAtlas | `{"query":"人口密度","region":"四川省"}` |
| queryIndicators | `{"metric":"census","regions":["成都","杭州"],"operation":"change","orderBy":"changePercent"}` |
| queryIndicators | `{"metric":"budgetRevenue","scope":"四川省","level":"county","operation":"rank","period":"latestComparable","limit":5}` |
| queryFeatures | `{"type":"airport","scope":"四川省","operation":"count"}` |
| queryFeatures | `{"type":"earthquake","scope":"四川省","fromYear":2010,"toYear":2020,"minMagnitude":6}` |

目录提供指标 ID、口径和实际可用层级；按地区查目录时只返回该地区有值的指标。一般公共预算收支在财政批次覆盖的年份默认查询全辖值，单位为亿元。选择“财政本级或单列范围”系列可以查询本级数，旧县域专题仍可按原图层 ID 打开。不同年度或口径的图层分别保留。查询系列可使用目录中的系列 ID，指定具体年份图层 ID 则限定为该图层。多地区比较默认选共同有值的最新年份；范围排名默认取该范围有值的最新年度，返回参与地区与缺数分母。两者都不会把不同年份的地区排在一列。统计期不能还原为单一年份的数据仅供按原口径查值。区划仍以图志区划为准。

民用机场按点位坐标匹配图志区划，返回单条详情可定位机场。地震按原目录 UTC 年份和震级筛选；无法可靠归属所选层级的记录不计入该地区，并单列归属不确定数。地震链接打开专题页。来源优先回传图志已绑定的出处，无法追到原表时明确回落至图志档案。

在仓库根目录运行 `node tools/verify_atlas_ai.mjs` 核对三个接口、原始数据和缺测边界；`node tools/verify_city_census_ai.mjs` 核对原人口查询迁移；`node tools/verify_miniprogram_m4.mjs` 包含机场详情链接还原检查。微信开发者工具中使用绑定正式 AppID 的隔离副本，选择「小程序 AI 编译 → 原子接口」，输入上表的参数。正式评测和发布另行进行。

## 多年趋势与地区对照

在地图主搜索中查地区、指标或地图对象。选择指标会进入地图和地区排行。对于同一口径的年度系列，排名页可以切换年份、选择当前范围覆盖最全的年份，或只保留系列各年都有记录的地区。并列覆盖时取较新的年份。覆盖分母始终是当前区划范围。

在地点档案或排行行旁选择「加入对比」，也可以从「数据探索」打开「多年趋势与地区对照」。同层级的所选地区保存在本机，可跨省对照。选定指标和起止期后显示逐年值、首末期差和统一刻度的趋势图。缺测保留为空，保留结束期指标可在切换指标后继续并排比较。「复制分析说明」包含当前统计期、覆盖或所选数值、已绑定的来源和本地版本。
