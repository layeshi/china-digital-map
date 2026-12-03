---
name: hxst-public-data
description: 为华夏数图（九域图志、hxst）查找公开数据、下载原表、补齐缺测并整编为网页和微信小程序共用的项目数据协议。适用于新增指标、更新专题原表或交付可导入的数据批次。
---

# 华夏数图公开数据整编

需要 hxst 仓库、Python 3 和可读取公开来源的网络。回放已有原件可离线执行。两端完整构建另需项目构建依赖。

从用户指定的指标、地区、年份和统计口径出发。只有主题时，先查当前 checkout 的清单和原始观测，列出该主题实际缺项，从中选择与请求一致的批次。仓库根目录应包含 `datasets/registry.json` 和 `tools/build_registered_data.py`。脚本路径相对于本技能目录，与调用者当前目录无关。

## 找到正确的维护入口

读仓库的 `datasets/README.md`，在 `datasets/registry.json` 中按指标 ID、数据集及层级找到已有适配器。网页和小程序共用维护输入；`dist/assets` 和小程序分包由构建生成。

| 目标 | 整编入口与核对要点 |
|---|---|
| 新增地区时序指标 | 使用下方 CLI 生成 v1 的 `sources`、`rows` 和两份登记项。每个地区、年份、范围、原表合为一条。 |
| 区县财政 | 读 `FISCAL_DATA_HANDOFF.md`、`tools/build_fiscal_dataset.py` 和相邻原始批次。按 `tools/data/fiscal-source-*.json` 实例写批次，核对本级／全辖、万元换算、决算／执行、跨年对照列。 |
| 县域经济 | 用 `tools/regional_table.py` 维护清单指向的压缩表，同时更新 table、sourceRefs 和 sources，沿用 publicId。 |
| 跨层级基础指标、省级能源或灾损 | 分别按 region-metrics、province-series 的输入和指标定义更新；快照要保留其他地区和年份。省级明细、电网分区和全国行各按原表处理。 |
| 空气、通勤、交通等专题及空间资源 | 查 `datasets/resources.json` 的 source、format、group 和 `tools/topic_tables.py` 的字段映射。读取同类资源样本，核对坐标系、单位、时序、几何或格网结构后按原编码生成；逐地区来源例外见 `datasets/topic-sources.json`。 |

## 从公开原表到观测

1. 优先检索发布机构的统计年鉴、公报、开放平台或专题数据集；从发布页追到附件或 API 实际响应。核对表头、脚注、观测期、单位、覆盖边界及可再利用条件。对分页 API 核对总页数和各页记录数。
2. 留存原始字节、可复访 URL、机构、标题和表内位置。PDF 用表号、页码和行列；API 用指标、地区和期次。保留原始值及必要的单位换算关系。遇到无法核实的识别结果、重名地区、行政边界变化或冲突口径，单列待核原因。
3. 以仓库区划 ID 匹配层级，零值和缺测分别处理。按当前适配器的优先级保留不同来源。遇到同优先级冲突，报告编译器的冲突项及来源。更新既有数据集时按原有主键合并、核对修订记录和覆盖差异，避免用增量替换完整快照。

## 直接调用

在 hxst 根目录运行以下示例。支持 Agent Skills 的工具可按技能名发现入口；能执行进程的其他 harness 可直接传入下面三个路径参数。标准输出是一条 JSON 结果，失败返回非零退出码。输出目录须为新路径。

```sh
skill=.agents/skills/hxst-public-data
python3 "$skill/scripts/ingest.py" --repo . \
  --recipe "$skill/examples/hong-kong-population.json" \
  --out work/hk-population-batch
```

其他 CSV 或 JSON 表可复制示例配方。设置原始下载 URL、format、expectedRows（当前响应行数）、encoding（默认 UTF-8）和 JSON 记录数组路径 records（键名或数组下标）。match 是每行必须符合的原表维度。dimensions 用 column 或 constant，可用 map 显式转换地区代码。measurements 从列取数，missing 可列举原表缺测标记；列路径支持点分隔的嵌套键。locator 可引用顶层列名。数值应已符合指标单位；多表联接、换算、分页、PDF 和复杂工作簿使用针对原表的提取程序，保留原件与派生表之间的对应记录，按上表选用仓库适配器。

结果目录的 `source.raw`、`recipe.json`、`report.json` 可复核采集与编译。加 `--raw 上次输出/source.raw` 并指定新输出目录可以回放。比较 SHA-256 和 observations.json 可确认输入和整编结果。报告的 compiledRows 为至少含一个有效值的观测行数。

## 交付与接入

只交付数据批次时，给出 `observations.json`、`registry-entry.json`、`resource-entry.json` 或相应专题维护文件，报告来源、地区／年份、有效值、缺口和冲突。当任务包括接入软件时，新数据集按登记项 input 放置观测，将 registry-entry 加入 datasets/registry.json 的 datasets 数组，将 resource-entry 中的键值合入 datasets/resources.json 的 assets 对象，以便网页资源核验及离线下载识别生成的归档。新增通用数据集的 ID 使用小写字母开头及小写字母、数字。已有数据集按原登记项更新。核对稳定 ID、资源键、离线模板名和输入路径在清单中唯一。运行 `python3 tools/build_registered_data.py`，并在生成的来源目录和对应端侧数据中抽查一条值及其出处。涉及离线 HTML 时再运行 `python3 tools/package_web_offline.py` 和仓库说明中的资源校验。报告实际完成的构建、包体或读取检查及尚缺的覆盖范围。
