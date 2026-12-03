# 九域图志

六角策略地图、地区档案、城市视角、顾问内阁、全国报告、专题和搜索均在端侧离线运行。主包包含页面、底图和索引，原生分包按需加载，读取包内 `.bin` 数据并在本地解码。总包体上限为 19.0 MB。单个分包的 `.bin` 数据不超过 1.75 MB（十进制 MB）。导出图片、复制 CSV 和分享视角使用微信原生能力。

## 微信开发者工具

直接导入 `miniprogram/` 作为项目目录。`project.config.json` 中的 `touristappid` 可用于本地模拟器预览和调试。正式上传前，将 `appid` 替换为已注册小程序的 AppID。打包配置显式包含 `.bin` 文件，并排除本 README。

## 重建与验证

在仓库根目录执行下列命令。构建需要 Python 3、Node.js 和 `libdeflate-gzip`，按 `datasets/registry.json` 接入地区指标，及 `datasets/resources.json` 同步生成网页资源和小程序数据包。包体接近上限时需要为构建所用的 Python 安装 `zopfli`，也可用 `uv run --with zopfli python tools/build_registered_data.py` 执行构建。

```sh
python3 tools/build_registered_data.py
node tools/verify_miniprogram_m1.mjs
node tools/verify_miniprogram_m2.mjs
node tools/verify_miniprogram_m3.mjs
node tools/verify_miniprogram_m4.mjs
```

M1 验证包体、资源与解码，M2 验证区划、指标与地图交互，M3 验证专题、对象、数据探索及导出分享。M4 验证策略地图、设施、城市视角、顾问内阁、全国报告、数值筛选、图志百科及分享恢复，并检查离线 API 和包体预算。M2、M3、M4 使用本机微信开发者工具的 `wcc` 和 `wcsc` 编译 WXML、WXSS，无需启动界面。可通过 `WECHAT_COMPILER_DIR` 指定编译器目录。
