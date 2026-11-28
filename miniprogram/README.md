# 华夏数图

地图渲染、地区档案、专题、搜索和数据探索均在端侧离线运行，零外部服务器依赖。主包包含页面、底图和索引，14 个原生分包按需加载，读取包内 `.bin` 数据并在本地解码。合计约 18.50 MB，各包均不超过 1.75 MB（十进制 MB）。导出图片、复制 CSV 和分享视角使用微信原生能力。

## 微信开发者工具

直接导入 `miniprogram/` 作为项目目录。`project.config.json` 中的 `touristappid` 可用于本地模拟器预览和调试。正式上传前，将 `appid` 替换为已注册小程序的 AppID。打包配置显式包含 `.bin` 文件，并排除本 README。

## 重建与验证

在仓库根目录执行下列命令。构建需要 Python 3、Node.js 和 `libdeflate-gzip`，从 `work/huaxia-atlas/dist/assets/` 读取离线源文件，输出到 `miniprogram/`。

```sh
python3 tools/build_miniprogram_data.py
node tools/verify_miniprogram_m1.mjs
node tools/verify_miniprogram_m2.mjs
node tools/verify_miniprogram_m3.mjs
```

M1 验证包体、资源与解码，M2 验证区划、指标与地图交互，M3 验证专题、对象、数据探索及导出分享。M2、M3 使用本机微信开发者工具的 `wcc` 和 `wcsc` 编译 WXML、WXSS，无需启动界面。
