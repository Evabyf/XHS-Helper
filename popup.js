/**
 * Popup 脚本 - 处理文件选择和消息发送
 */

// DOM 元素引用
const fileInput = document.getElementById('fileInput');
const statusEl = document.getElementById('status');

/**
 * 显示状态消息
 * @param {string} message - 状态消息
 * @param {string} type - 状态类型: 'success' | 'error' | 'warning'
 */
function showStatus(message, type = 'success') {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;

  // 3秒后自动隐藏成功消息
  if (type === 'success') {
    setTimeout(() => {
      statusEl.style.display = 'none';
    }, 3000);
  }
}

/**
 * 隐藏状态消息
 */
function hideStatus() {
  statusEl.style.display = 'none';
}

/**
 * 文件选择处理函数
 */
async function handleFileSelect(event) {
  const files = event.target.files;

  if (files.length === 0) {
    showStatus('请选择至少一个文件', 'warning');
    return;
  }

  // 检查当前标签页是否为小红书发布页
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab.url.includes('creator.xiaohongshu.com/publish/publish')) {
    showStatus('请先在小红书发布页面使用此插件', 'error');
    return;
  }

  hideStatus();

  // 将文件列表转换为可传输的格式
  // 由于 File 对象不能直接通过消息传递，我们需要转换处理
  const fileList = [];
  const jsonFiles = [];
  const imageFiles = [];

  // 分拣文件：JSON配置文件 和 图片文件
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.json')) {
      jsonFiles.push(file);
    } else if (fileName.match(/\.(jpg|jpeg|png|gif|webp)$/)) {
      imageFiles.push(file);
    }
  }

  // 验证文件
  if (jsonFiles.length === 0) {
    showStatus('未找到 task.json 配置文件', 'error');
    return;
  }

  if (jsonFiles.length > 1) {
    showStatus('检测到多个 JSON 文件，请只保留 task.json', 'warning');
  }

  // 读取 JSON 配置文件
  const jsonFile = jsonFiles[0];
  const jsonContent = await readFileAsText(jsonFile);

  try {
    const config = JSON.parse(jsonContent);

    // 验证配置格式
    if (!config.title || !config.content || !config.images) {
      throw new Error('配置文件格式不正确，需要包含 title、content 和 images 字段');
    }

    // 构建图片映射表：文件名 -> File 对象
    const imageMap = new Map();
    for (const file of imageFiles) {
      imageMap.set(file.name, file);
    }

    // 按配置中的顺序提取图片
    const orderedImages = [];
    const missingImages = [];

    for (const imageName of config.images) {
      if (imageMap.has(imageName)) {
        orderedImages.push(imageMap.get(imageName));
      } else {
        missingImages.push(imageName);
      }
    }

    if (missingImages.length > 0) {
      showStatus(`警告：缺少以下图片: ${missingImages.join(', ')}`, 'warning');
    }

    // 构建文件数据包（用于传递给 content script）
    const fileData = {
      jsonConfig: config,
      imageFiles: []  // 注意：File 对象无法直接传递，将在 content.js 中处理
    };

    // 由于 File 对象无法通过消息传递，我们采用 URL.createObjectURL 方式
    // 先将所有文件读取为数据 URL，然后传递
    const processedImages = await Promise.all(
      orderedImages.map(async (file) => ({
        name: file.name,
        type: file.type,
        dataUrl: await readFileAsDataURL(file)
      }))
    );

    // 发送消息到 content script
    chrome.tabs.sendMessage(tab.id, {
      type: 'AUTO_FILL_FORM',
      data: {
        config: config,
        images: processedImages
      }
    }, (response) => {
      if (chrome.runtime.lastError) {
        showStatus('发送失败，请刷新页面后重试', 'error');
      } else if (response && response.success) {
        showStatus('正在自动填充...', 'success');
      } else {
        showStatus('填充失败，请检查配置文件', 'error');
      }
    });

  } catch (error) {
    console.error('解析 JSON 失败:', error);
    showStatus('配置文件解析失败: ' + error.message, 'error');
  }

  // 重置文件输入
  fileInput.value = '';
}

/**
 * 读取文件为文本
 * @param {File} file - 文件对象
 * @returns {Promise<string>}
 */
function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsText(file);
  });
}

/**
 * 读取文件为 Data URL
 * @param {File} file - 文件对象
 * @returns {Promise<string>}
 */
function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

// 监听文件选择事件
fileInput.addEventListener('change', handleFileSelect);
