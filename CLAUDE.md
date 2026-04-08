# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

小红书半自动化发布助手（XHS-Helper）是一个 Chrome 浏览器扩展，用于自动化填充小红书创作者后台的发布表单。

**核心原则**：仅操作 DOM，不绕过登录，不模拟 API 请求，最终必须由用户手动点击"发布"按钮。

## 安装与开发

### 安装扩展
1. 打开 Chrome 浏览器，访问 `chrome://extensions/`
2. 开启"开发者模式"
3. 点击"加载已解压的扩展程序"
4. 选择项目根目录（`XHS-Helper`）

### 重新加载扩展
- 在 `chrome://extensions/` 页面点击扩展卡片上的刷新按钮
- 修改 `manifest.json` 后必须重新加载扩展
- 修改 `content.js` 或 `popup.js` 后只需刷新小红书发布页面即可生效（无需重新加载扩展）

### 调试方法
1. **Content Script 调试**：打开小红书发布页 `https://creator.xiaohongshu.com/publish/publish`，按 `F12` 打开开发者工具，Console 中查看日志
2. **Popup 调试**：右键点击扩展图标，选择"检查弹出内容"

## 架构说明

### 扩展结构
```
XHS-Helper/
├── manifest.json       # Chrome 扩展配置文件（Manifest V3）
├── content.js          # 注入到小红书发布页的内容脚本
├── popup.js            # 弹窗脚本，处理文件选择
├── popup.html          # 弹窗界面
├── icon.png / .svg     # 扩展图标
├── README.md           # 用户文档
└── prd.md             # 产品需求文档
```

### 核心通信流程
1. 用户在 Popup 中选择文件（task.json + 图片）
2. Popup 读取并解析 JSON，将图片转换为 Data URL
3. Popup 通过 `chrome.tabs.sendMessage()` 发送 `AUTO_FILL_FORM` 消息到 Content Script
4. Content Script 接收消息，执行自动填充逻辑

### 技术关键点

#### 1. React 应用状态触发
小红书页面使用 React，需要通过触发标准 DOM 事件来同步状态：
```javascript
// 触发 input 事件
element.dispatchEvent(new Event('input', { bubbles: true }));
// 触发 change 事件
element.dispatchEvent(new Event('change', { bubbles: true }));
// 触发 blur 事件
element.dispatchEvent(new Event('blur', { bubbles: true }));
```

#### 2. 图片上传策略
- **优先方式**：使用 `DataTransfer` 模拟拖拽上传
- **回退方式**：直接设置 `<input type="file">` 的 files 属性并触发 change 事件
- 批量上传时需等待每张图片上传完成（约 800ms 间隔）

#### 3. 富文本编辑器操作
正文编辑器是 `contenteditable` 元素（ProseMirror/TipTap），需要：
- 使用 `document.execCommand('insertText', false, text)` 插入文本
- 模拟键盘事件（keydown → keyup）触发 React 状态更新
- 话题需要逐个输入并等待下拉框出现后选择

#### 4. 元素选择器策略
小红书页面 DOM 结构不稳定，需使用多个备选选择器：
```javascript
const SELECTORS = {
  TITLE_INPUT: 'input.d-text, .d-text, input[placeholder*="填写标题"]',
  CONTENT_CONTAINER: '.editor-container .ProseMirror, .tiptap-container .ProseMirror, div[contenteditable="true"]',
  // ...
};
```

## 配置文件格式

用户需要提供 `task.json` 文件，格式如下：
```json
{
  "title": "笔记标题",
  "content": "正文内容，支持换行",
  "topics": "#壁纸 #风景 #小红书",
  "collection": "合集名称",
  "location": "上海",
  "scheduledTime": "2026-02-11 15:15",
  "images": ["pic1.jpg", "pic2.jpg"]
}
```

## 重要约束

1. **不允许绕过登录**：所有操作必须基于已登录的页面
2. **不允许模拟 API 请求**：仅通过 DOM 操作实现自动填充
3. **不允许自动点击发布**：必须由用户手动点击"发布"按钮
4. **必须等待页面渲染**：某些表单元素需要在上传图片后才出现，需要适当的延迟等待

## 常见问题排查

1. **元素未找到**：检查 CSS 选择器是否因页面更新而失效，查看 Console 日志中的选择器错误
2. **图片未上传**：检查是否找到正确的 `<input type="file">` 元素，确认 accept 属性包含图片格式
3. **正文未显示**：富文本编辑器可能需要更复杂的事件触发序列
4. **话题/地点选择失败**：下拉框选择器可能需要更新，或等待时间不足

## 代码规范

- 所有注释和文档使用简体中文
- 函数和变量使用 camelCase
- 常量使用 UPPER_SNAKE_CASE
- 复杂逻辑必须添加注释解释"为什么这样设计"
