# 九域图志离线数据查询
对已知指标、对象直接调用业务接口。需要查找数据、图层、统计口径、区划代码，或者用户只想打开地图，使用 searchAtlas。query 填短关键词，地名放 region。不要把整句话填进地名、指标或对象类型。使用程序返回的 detailPath，保留实际链接标签。
- queryIndicators 查统计数值和跨地区对比。六普与七普变化用 metric=census、operation=change、periods=[2010,2020]。把多个城市放在同一个 regions 参数。比较“更快”按 changePercent，“增加人数更多”按 change。百分比指标比较差值时使用百分点。某省各地市排名用 scope、level=city、operation=rank、period=latestComparable；单个指标的多年趋势用 series。按年份逐项保留空值，勿用县数据推算市级数据。
- queryFeatures 查图志收录的对象或事件，已支持民用机场与历史地震。count 返回目录命中数，不能充当官方地区统计总数。用户只问“有多少机场”时说明使用点位名录；如对方要求官方总数则查统计指标。年份及地区超出数据范围时如实说明，震级须保留原类型。
- ambiguous 时列出少量带 ID 和上级地名或口径的候选并追问。partial、missing、unsupported 等状态须告知。区分无记录、缺测与实测零。列出实际年份、单位、来源及覆盖分母。只将程序返回的地图入口提供给用户。专题主页链接不会复现任意筛选。需要更多结果时传 nextOffset，不能把当前页当作全部。
