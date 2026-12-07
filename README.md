# 黑夜模式

黑夜模式是一个 Chrome 扩展。它会把亮色网页调成近黑底、浅色字，保留图片和视频的原色。网页已经使用深色配色时，扩展会沿用网站自己的主题。

## 安装

1. 在仓库页面选择 **Code → Download ZIP** 并解压，或克隆本仓库。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择包含 `manifest.json` 的目录，然后刷新已打开的网页。

需要 Chrome 105 或以上版本。也可以参考 [Chrome 官方加载说明](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)。

更新已加载的扩展时，替换原目录中的文件，在 `chrome://extensions/` 点击扩展卡片上的 **重新加载**，然后刷新网页。

## 使用

在 Chrome 工具栏的扩展菜单中打开 **黑夜模式**。

- **所有网站**控制全局开关，安装后默认开启。
- **当前网站**按主机名记住开关，关闭后该网站会恢复原配色。

扩展适用于普通 HTTP 和 HTTPS 网页。浏览器内部页面、跨站嵌入内容和网站强制指定的个别样式可能保留原配色。

## 权限

扩展在浏览器本地读取网页配色和应用样式。`storage` 用于保存开关设置，`activeTab` 和 `scripting` 用于在打开扩展菜单时处理当前已打开的网页。设置保存在本机。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。
