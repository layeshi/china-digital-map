# 地区统计数据接入协议 v1

在 `registry.json` 登记一份数据集后，运行 `python3 tools/build_registered_data.py`。该命令在临时目录生成网页版区划索引、详情块、来源目录与下载档案，构建小程序并检查实际包体，检查通过后更新工作区。需要 Python 3、Node.js、Brotli 和 libdeflate-gzip。若总包超限，使用 `uv run --with zopfli python tools/build_registered_data.py` 启用区划索引无损压缩。运行 `python3 tools/package_release.py` 从同一次构建生成离线 HTML 和本地部署 ZIP，校验通过后更新 `outputs/九域图志-当前版` 及原有下载入口。两端数据目录均显示内容版本号。

## 新增指标

同一数据源增加一项指标，只需向该数据集的 `indicators` 增加字段定义，并在原始观测中提供数值。地区财政已登记省、市、县的税收收入和一般公共预算收支。以下为支出的换算配置。

```json
{"field":"budgetExpenditureWan","name":"一般公共预算支出","unit":"亿元","divisor":10000,"breaks":[10,50,100,500]}
```

四个严格递增的阈值按指标单位划分五档。支出原始档案保留万元，地图以亿元显示。年份和统计范围从非缺失观测生成独立图层，主题选择、地图、排行和来源面板复用现有界面。

## 新增数据集

复制清单中一项，设置唯一的 `id`、名称、指标定义和适用地区层级（province、city 或 county）。v1 的地区统计数据同时供网页与小程序使用。已有标准文件选择 `adapter: "json"`，`input` 填仓库相对路径。财政原始批次使用 `fiscal` 适配器，沿用财政专有校验。新格式可在导入前转换为下列 UTF-8 JSON：

```json
{
  "sources": {
    "table1": {"title":"统计原表","publisher":"示例发布机构","url":"https://example.org/table1"}
  },
  "rows": [
    {"code":340802,"year":2024,"scope":"jurisdiction","status":"final","source":"table1","locator":"第3页第2行","sampleValue":0}
  ]
}
```

`code` 使用图志的数值区划代码，`scope` 使用清单 `scopes` 中的键，`status` 使用 `statusPriority` 中的键。相同地区、年度、范围和来源的各项指标合在一行。字段缺省或 null 表示缺测，数值零单独保留。原始来源必须有 HTTP(S) 链接及表内定位。

同一指标有多条可用观测时，按清单中的状态优先顺序选取。同优先级的数值一致时展示编号排序首位的来源；数值不同则该地区该层留缺。网页数据目录提供 gzip 压缩的 JSON 下载，保留全部匹配观测、来源及冲突清单。小程序随区划包交付地图取值和原表引用。修改数据后重新构建，包体超限会中止发布。

同一指标适用于多个行政层级时，可以在 `levels` 列出这些层级。在其余层级选择专题时，地图切到 `level` 指定的层级。来源记录可以通过 `tableLocator` 指明来源面板显示的表列位置，下载观测仍保留逐条 `locator`。

### 人均预期寿命

`life-expectancy.json` 提取 CHDI 2.0 工作簿的 `lexp` 列，保留原值与单元格位置。2010–2020 年每年覆盖内地 31 个省级地区和 331 个地市，共 3,982 条。底图的三沙市、儋州市及港澳台在该原表中缺测。直辖市按省级收录。2020 年地市原表包含 314 个地方公布值和 17 个插补或外推值，逐行未附来源类型。研究方法和各年份来源数量见论文表 3。[数据集与原表（CC BY 4.0）](https://doi.org/10.5281/zenodo.14747744) · [论文与方法](https://doi.org/10.1038/s41597-025-05745-8)

下载原工作簿后，运行 `uv run --with openpyxl python tools/import_life_expectancy.py <工作簿路径>` 重建观测。导入时核对原文件校验值、区划代码及名称、年份和覆盖数。

## 验证

运行 `python3 tools/test_regional_datasets.py` 验证配置扩展、零值、冲突和重复记录。运行 `node tools/verify_miniprogram_m2.mjs` 验证两端指标定义一致以及小程序的读取与展示。网页版在线及断网单文件回归使用 `tools/verify_web_strategy.cjs`。

## 已迁移的县域经济专题

2024 年县域经济使用 `regional-table` 适配器。清单中每列的 `field` 对应输入表字段，`publicId` 是地图、排行、导出和分享链接使用的稳定标识，例如 `incomeAll2024`。更新显示名称或调整原表列名时保留原有 `publicId`。每张表绑定一个统计年份。阈值可以固定，也可以用 `quintiles` 根据有效观测重新计算五分位分级。

维护输入 `datasets/county-economy.json.gz` 中的三部分：

- `table` 保存专题表、列单位、逐区县观测、注释及覆盖地区。
- `sourceRefs` 按区县代码、原表字段记录来源编号。每个有效值（含零）都要有来源，缺测值留空。
- `sources` 保存来源编号对应的原表名称、发布机构和网址。

两份既有县域导入脚本均更新这份输入。统一构建从它生成地图字段、主题定义、逐项来源、原格式专题下载和两端数据包。清单中的 `defaultIndicator`、`topicId` 和专题资源名沿用旧版约定，已有链接继续使用原来的指标标识。

## 跨层级基础指标

清单中的 `baseIndicators` 使用 `region-metrics` 适配器，同时对应省、市、县三级。人口、教育、经济与就业、住房与公共服务、地形与土地覆盖共用以下两份维护输入。

- `datasets/base-indicators.json` 定义稳定标识 `id`、原始字段 `field`、显示单位、统计期、图例阈值、口径说明和来源规则。人口使用公开标识 `population`，读取 `pop` 字段。统计期与图例均可按 province、city、county 分别指定。
- `datasets/base-values.json.gz` 是完整观测快照。`rows` 以图志地区代码为键，每条记录的 `values` 保存数值，`sources` 可为具体字段指定原表编号。快照顶层的 `sources` 登记这些原表。缺测留空，零值写为数字 0。重建会清除该批字段已撤回的数值与来源。

指标定义中的 `sourceRule` 可以是固定来源编号列表，或是逐条取来源的对象。空对象使用记录来源，`fallback` 指定缺少逐条来源时的出处，`byCodePrefix` 指定区划代码前四位对应的出处，`byLevel` 用于分别描述三级规则。原有就业占比仍依据七普长表的行业人数与有效样本在端侧计算。

修改输入后运行 `python3 tools/build_registered_data.py`。网页和小程序的定义、来源查询和地图数据由同一次构建更新。

## 省级能源和年度灾损

清单中的 `energy` 和 `impact` 使用 `province-series` 适配器。各专题维护一份完整统计表和一份指标定义；构建工具由同一张表生成省级地图值、逐项来源、离线专题包及网页资源。省级缺测和数值零分别处理。保留原指标标识可以继续打开已有分享链接。

- **能源**使用 `datasets/energy.json.gz`。指标定义中的 `path` 依次指定子表、字段及可选的子字段，例如 `["monitoring", "windUtilization", "2024"]`。全国行供明细面板读取；蒙西、蒙东的电网观测保存在 `gridAreas` 中。
- **年度灾损**使用 `datasets/disaster-loss.json.gz`。指标定义的 `column` 按原表列标识关联数值。全国汇总直接取 `national`。修改观测后，构建工具重新计算省级覆盖、印刷零、空白数和省级小计与公布全国值之差。

更新时在专题原表中修改数据及其出处，统计期间或单位变更时同步核对指标定义。运行 `python3 tools/build_registered_data.py` 更新两端。运行 `python3 tools/test_province_series.py` 验证零值、缺测、全国行和单列电网的处理。

## 信仰与宗教场所

维护输入为 `datasets/religion.json`，取自普渡大学中国宗教在线地图的 Province 和 Prefecture 汇总图层。两层使用 2004 年经济普查历史口径，五类场所合计由佛教、道教、伊斯兰教、天主教和基督新教五列求和。用原表省、市名称核对图志区划，历史统计范围随原表保留。原莱芜市并入济南，直辖市按省级展示。省、地市两张原表的汇总值可有差异。 [中国宗教在线地图](https://globaleast.org/osage/China/map_zh.html)

各记录保留源表 FID。复算时对来源对象的 ArcGIS 图层 URL 添加 `/query`，指定 `where=1%3D1&returnGeometry=false&outFields=*&orderByFields=FID&f=json`，分别保存为 `Province-rows.json` 与 `Prefecture-rows.json`，再运行 `python3 tools/import_religion.py 原件目录`。导入器使用 SHA-256 检查原件版本。

## 地方特产

`city-specialties.json` 按六位区划代码保存图志地市级地区的代表性特产。`sources` 登记公开名录或地方发布资料，`cities` 下每个区划以来源编号列出对应的产品名称。收录范围以地级行政区为准，包含辖内区县的特产。常规数据以地理标志公告汇编为底表，按省名和地市名匹配，部分代表性条目及缺项用所列官方资料补充。 [国家知识产权局地理标志产品检索](https://ggfw.cnipa.gov.cn/dlbzsq/dbQuery)

统一构建核对地市覆盖、来源编号、名称去重和每地 1–10 项的上限，将特产写入区划索引及完整区划下载。网页、离线网页和微信小程序在地点档案中显示同一份名单。

## 地市刑事案件

`city-crime.json` 收录全辖公安机关公布的全年刑事案件立案数。立案率按立案数除以同年同一行政范围的年末常住人口，再乘以 10 万，保留两位小数。`source` 和 `locator` 指向立案数出处，`residentPopulation` 和 `populationSource` 保留计算分母及其出处。

地市档案会显示缺测状态。补录时使用全年全辖数据，只有同比变化、约数、分案种、破案数或部分城区统计的地区留空。

## 2025 年地级市法院与检察院统计

[`city-justice-2025.csv`](city-justice-2025.csv) 按区划代码列出 293 个地级市。法院收案、结案以件计，检察院批捕、起诉以人数计。表中保留公开报告的原值、统计口径和出处，未核实的值留空。原文使用「万」或「余」时，数值列保存换算后的整数或下限，精度以公布值为准。

## 全量资源登记

`datasets/registry.json` 关联 `datasets/resources.json`。资源清单声明发布文件名、编码、输入路径，以及网页离线内嵌和小程序分包设置。底图、区划、地理要素、轨迹、线路、格网、城建住房、图层索引和专题表均由统一构建发布。

- `resources/` 保存原有形态的数据。小程序按清单编码和分包，网页版按清单解析并生成离线 HTML。未配置小程序分包的资源供网页使用。
- `definitions/` 存放图层及指标定义、时序与货运索引和全国概况。构建生成网页脚本及小程序指标包，共用公开标识。
- 专题表适配器从空气质量、通勤、货运、交通、公共服务、地方统计和科教文化原表提取地图值，`topic-sources.json` 保存指标来源和逐地区例外。原表中的全国汇总等明细保留在原专题，地图按既有区划和口径取值。
- `resources/regions.bin` 保存区划、画像和其余附属数据。构建叠加已登记的地区观测，再生成完整区划下载、地区索引和详情块。交付目录的大小与 SHA-256 随构建自动刷新。

更新数据时编辑清单指向的输入，执行以下命令发布和核对。

```sh
python3 tools/build_registered_data.py
python3 tools/package_web_offline.py
python3 tools/verify_data_resources.py outputs/九域图志-策略地图.html
```

目录中的外链和观测数据附带的来源信息用于说明原始出处。构建在本地处理已经收录的文件。
