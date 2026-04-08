/**
 * Content Script - 在小红书发布页面执行表单自动填充
 */

// ============================================================================
// CSS 选择器常量定义
// ============================================================================

const SELECTORS = {
  // 标题输入框选择器
  TITLE_INPUT: 'input.d-text, .d-text, input[placeholder*="填写标题"]',

  // 正文编辑器容器（排除 input 元素，只匹配 div）
  CONTENT_CONTAINER: '.editor-container .ProseMirror, .tiptap-container .ProseMirror, div[contenteditable="true"], div.ProseMirror[contenteditable="true"]',

  // 正文文本区域（可能的多个选择器）
  CONTENT_TEXTAREA: '#post-textarea, textarea[placeholder*="正文"], textarea[placeholder*="填写正文"], div.tiptap.ProseMirror',

  // 图片上传区域
  UPLOAD_AREA: '.upload-input .img-upload-area, [data-draggable="true"], .pr[data-draggable="true"]',

  // 图片上传触发按钮
  UPLOAD_TRIGGER: 'button[class*="upload"], .upload-btn, [aria-label*="上传"], [aria-label*="添加图片"]',

  // 图片列表容器（用于验证图片是否上传成功）
  IMAGE_LIST: '[class*="image-list"], .uploaded-images, [class*="gallery"]',

  // 合集选择按钮
  COLLECTION_BUTTON: '.collection-plugin-button, [class*="collection-plugin-button"]',

  // 合集下拉框
  COLLECTION_DROPDOWN: '.collection-plugin-popover, [class*="collection-plugin-popover"], .d-popover',

  // 地点输入框（地址卡片选择器）
  LOCATION_INPUT_WRAPPER: '.address-card-select, .d-select-wrapper.address-card-select',

  // 地点下拉框
  LOCATION_DROPDOWN: '.d-dropdown-content',

  // 定时发布开关
  SCHEDULED_SWITCH: '.post-time-switch-container .custom-switch-wrapper',

  // 定时时间输入框
  SCHEDULED_TIME_INPUT: '.date-picker-container .d-text'
};

// ============================================================================
// 工具函数
// ============================================================================

/**
 * 获取带毫秒的时间戳
 * @returns {string} 格式：YYYY-MM-DD HH:mm:ss:SSS
 */
function getTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const milliseconds = String(now.getMilliseconds()).padStart(3, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}:${milliseconds}`;
}

/**
 * 带时间戳的日志输出
 * @param {string} message - 日志消息
 */
function log(message) {
  console.log(`${getTimestamp()} ${message}`);
}

/**
 * 延迟函数
 * @param {number} ms - 延迟毫秒数
 * @returns {Promise}
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 查找元素（支持多个备选选择器）
 * @param {string} selector - CSS 选择器字符串，多个选择器用逗号分隔
 * @param {number} timeout - 超时时间（毫秒）
 * @returns {Promise<HTMLElement>}
 */
async function findElement(selector, timeout = 10000) {
  const selectors = selector.split(',').map(s => s.trim());
  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    await delay(100);
  }

  throw new Error(`未找到元素: ${selector}`);
}

/**
 * 模拟人类打字效果
 * @param {HTMLElement} element - 输入元素
 * @param {string} text - 要输入的文本
 * @param {number} interval - 每个字符的间隔（毫秒）
 */
async function simulateTyping(element, text, interval = 50) {
  element.value = '';
  element.focus();

  for (let i = 0; i < text.length; i++) {
    element.value += text[i];
    // 触发 React 的 input 事件
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));

    // 偶尔暂停一下，模拟人类操作
    if (Math.random() < 0.1) {
      await delay(100 + Math.random() * 200);
    }
    await delay(interval);
  }

  // 最后触发一次 blur，模拟失去焦点
  element.dispatchEvent(new Event('blur', { bubbles: true }));
}

/**
 * 模拟键盘按键
 * @param {string} key - 按键名称
 * @param {HTMLElement} target - 目标元素
 */
function simulateKeyPress(key, target = document.activeElement) {
  const keyEvent = new KeyboardEvent('keydown', {
    key: key,
    code: key === ' ' ? 'Space' : key,
    keyCode: key === ' ' ? 32 : key === 'Enter' ? 13 : key.charCodeAt(0),
    which: key === ' ' ? 32 : key === 'Enter' ? 13 : key.charCodeAt(0),
    bubbles: true,
    cancelable: true
  });
  target?.dispatchEvent(keyEvent);

  const keyUpEvent = new KeyboardEvent('keyup', {
    key: key,
    code: key === ' ' ? 'Space' : key,
    keyCode: key === ' ' ? 32 : key === 'Enter' ? 13 : key.charCodeAt(0),
    which: key === ' ' ? 32 : key === 'Enter' ? 13 : key.charCodeAt(0),
    bubbles: true,
    cancelable: true
  });
  target?.dispatchEvent(keyUpEvent);
}

/**
 * 模拟图片拖拽上传
 * @param {string} dataUrl - 图片的 Data URL
 * @param {string} fileName - 文件名
 * @param {string} mimeType - 文件类型
 * @param {HTMLElement} targetEl - 目标元素
 * @param {number} index - 图片索引（用于日志显示）
 */
async function simulateImageDrop(dataUrl, fileName, mimeType, targetEl, index = 0) {
  try {
    // 将 Data URL 转换为 Blob
    const response = await fetch(dataUrl);
    const blob = await response.blob();

    // 创建 File 对象
    const file = new File([blob], fileName, { type: mimeType });

    // 创建 DataTransfer 对象
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);

    // 创建 drop 事件
    const dropEvent = new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer: dataTransfer
    });

    // 创建 dragover 事件（先触发）
    const dragOverEvent = new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
      dataTransfer: dataTransfer
    });

    // 先触发 dragover
    targetEl.dispatchEvent(dragOverEvent);
    await delay(50);

    // 延迟后触发 drop
    targetEl.dispatchEvent(dropEvent);
    await delay(50);

    // 尝试触发 change 事件（针对 input[type="file"]）
    const fileInput = targetEl.querySelector('input[type="file"]');
    if (fileInput) {
      const dataTransferForInput = new DataTransfer();
      dataTransferForInput.items.add(file);
      fileInput.files = dataTransferForInput.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    await delay(1500); // 等待上传处理，确保图片出现在页面上

  } catch (error) {
    console.error('模拟图片拖拽失败:', error);
    throw error;
  }
}

/**
 * 批量上传图片
 * @param {Array} images - 图片数据数组，每项包含 {dataUrl, name, type}
 */
async function uploadImagesBatch(images) {
  // 将所有 Data URLs 转换为 File 对象
  const files = await Promise.all(
    images.map(async (imgData) => {
      const response = await fetch(imgData.dataUrl);
      const blob = await response.blob();
      return new File([blob], imgData.name, { type: imgData.type });
    })
  );

  // 找到页面上原有的 file input
  // 优先查找带有 upload-input 类的 input
  let targetInput = document.querySelector('input[type="file"].upload-input');

  // 如果没找到，查找所有 file input 并选择最合适的
  if (!targetInput) {
    const fileInputs = document.querySelectorAll('input[type="file"]');

    for (const input of fileInputs) {
      // 检查 accept 属性是否包含图片格式
      const accept = input.getAttribute('accept') || '';
      if (accept.match(/\.(jpg|jpeg|png|webp|gif)/i)) {
        targetInput = input;
        break;
      }
    }
  }

  if (!targetInput) {
    throw new Error('未找到页面的图片上传 input');
  }

  // 创建 DataTransfer 并批量设置所有文件
  const dataTransfer = new DataTransfer();
  files.forEach(file => {
    dataTransfer.items.add(file);
  });
  targetInput.files = dataTransfer.files;

  // 触发 change 事件
  targetInput.dispatchEvent(new Event('change', { bubbles: true }));
  targetInput.dispatchEvent(new Event('input', { bubbles: true }));

  // 等待所有图片上传完成
  await delay(1000);
}

/**
 * 在富文本编辑器中插入文本
 * @param {string} text - 要插入的文本
 * @param {HTMLElement} container - 富文本容器
 */
async function insertTextIntoEditor(text, container) {
  container.focus();

  // 方法1: 尝试使用 execCommand（已废弃但仍然有效）
  try {
    document.execCommand('insertText', false, text);
    await delay(100);

    // 模拟输入事件
    container.dispatchEvent(new Event('input', { bubbles: true }));
    container.dispatchEvent(new Event('change', { bubbles: true }));

    // 模拟空格键，确保 React 状态更新
    simulateKeyPress(' ', container);
    await delay(50);

  } catch (error) {
    // 方法2: 模拟逐字符输入
    await simulateTyping(container, text, 30);
  }

  // 最终模拟回车，确保内容被保存
  await delay(100);
  simulateKeyPress('Enter', container);
}

/**
 * 模拟逐字符输入话题，触发小红书话题选择
 * @param {string} topics - 话题字符串，格式：#壁纸 #风景 #小红书
 * @param {HTMLElement} container - 富文本容器
 */
async function insertTopics(topics, container) {
  container.focus();

  // 先插入两个换行，与正文分隔
  await simulateKeyStrokes('\n\n', container);
  await delay(200);

  // 解析话题：按 # 分割
  const topicList = topics.split('#').filter(t => t.trim()).map(t => t.trim());

  // 逐个输入话题
  for (let i = 0; i < topicList.length; i++) {
    const topicName = topicList[i];

    // 每次输入话题前重新聚焦编辑器
    container.focus();
    await delay(100);

    // 1. 输入 #
    await simulateKeyStrokes('#', container);
    await delay(150);

    // 2. 逐字符输入话题名称
    await simulateKeyStrokes(topicName, container);
    await delay(400);

    // 3. 等待话题下拉框出现
    const dropdownEl = await waitForTopicDropdown(3000);

    if (dropdownEl) {
      // 4. 获取下拉列表中的第一个选项
      // 尝试找到第一个话题选项（可能是包含 .name 的 div，或者直接是 .name）
      let firstOption = dropdownEl.querySelector('[class*="name"]');
      if (firstOption) {
        // 如果找到的是 .name span，尝试点击它的父元素
        firstOption = firstOption.closest('div, li, [class*="item"], [role="option"]');
      }

      if (!firstOption) {
        firstOption = dropdownEl.querySelector('div, li, [class*="item"], [role="option"]');
      }

      if (firstOption) {
        // 5. 模拟点击第一个选项
        firstOption.click();
        await delay(400);
      } else {
        // 回退到键盘方式
        simulateKeyPress('ArrowDown', container);
        await delay(150);
        simulateKeyPress('Enter', container);
        await delay(400);
      }
    }

    // 6. 在话题后输入空格（最后一个话题除外）
    if (i < topicList.length - 1) {
      await simulateKeyStrokes(' ', container);
      await delay(200);
    } else {
      // 最后一个话题，额外等待确保完成
      await delay(300);
    }
  }

  // 触发输入事件
  container.dispatchEvent(new Event('input', { bubbles: true }));
  container.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * 模拟逐字符输入（包含 keydown → input → keyup）
 * @param {string} text - 要输入的文本
 * @param {HTMLElement} target - 目标元素
 */
async function simulateKeyStrokes(text, target) {
  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    // keydown
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key: char,
      code: char === ' ' ? 'Space' : `Key${char.toUpperCase()}`,
      keyCode: char === ' ' ? 32 : char === '\n' ? 13 : char.charCodeAt(0),
      which: char === ' ' ? 32 : char === '\n' ? 13 : char.charCodeAt(0),
      bubbles: true,
      cancelable: true
    }));

    // 模拟输入（用于 contenteditable）
    document.execCommand('insertText', false, char);

    // input 事件
    target.dispatchEvent(new Event('input', { bubbles: true }));

    // keyup
    target.dispatchEvent(new KeyboardEvent('keyup', {
      key: char,
      code: char === ' ' ? 'Space' : `Key${char.toUpperCase()}`,
      keyCode: char === ' ' ? 32 : char === '\n' ? 13 : char.charCodeAt(0),
      which: char === ' ' ? 32 : char === '\n' ? 13 : char.charCodeAt(0),
      bubbles: true,
      cancelable: true
    }));

    await delay(50);
  }
}

/**
 * 等待话题下拉框出现
 * @param {number} timeout - 超时时间（毫秒）
 * @returns {HTMLElement|null} - 找到的下拉框元素
 */
async function waitForTopicDropdown(timeout = 3000) {
  const startTime = Date.now();
  const dropdownSelectors = [
    '#creator-editor-topic-container',
    '[id*="topic-container"]',
    '[class*="topic-dropdown"]',
    '[class*="topic-list"]',
    '.items',
    '[class*="dropdown-menu"]',
    '.tiptap-dropdown',
    '.suggestion-list',
    '.mention-list',
    '[role="listbox"]',
    '[class*="mention"]'
  ];

  while (Date.now() - startTime < timeout) {
    for (const selector of dropdownSelectors) {
      const el = document.querySelector(selector);
      if (el && el.offsetParent !== null) { // 确保元素可见
        return el;
      }
    }
    await delay(100);
  }

  return null;
}

/**
 * 选择合集
 * @param {string} collectionName - 合集名称
 */
async function selectCollection(collectionName) {
  log(`选择合集: ${collectionName}`);

  // 1. 找到合集按钮并点击
  const collectionBtn = await findElement(SELECTORS.COLLECTION_BUTTON);
  log('找到合集按钮');

  collectionBtn.click();
  await delay(500);

  // 2. 等待合集下拉框出现
  log('等待合集下拉框出现...');
  const dropdownEl = await waitForCollectionDropdown(3000);

  if (dropdownEl) {
    log('合集下拉框已出现');

    // 3. 找到匹配的合集选项
    const options = dropdownEl.querySelectorAll('.item, [class*="item"]');
    log(`找到合集选项数量: ${options.length}`);

    for (const option of options) {
      const label = option.querySelector('.item-label, [class*="label"], [class*="name"]');
      if (label && label.textContent.trim() === collectionName) {
        log(`找到合集选项: ${label.textContent}`);

        // 点击选项
        option.click();
        await delay(500);
        return;
      }
    }

    log(`未找到匹配的合集选项: ${collectionName}`);
  } else {
    log('未检测到合集下拉框');
  }
}

/**
 * 等待合集下拉框出现
 * @param {number} timeout - 超时时间（毫秒）
 * @returns {HTMLElement|null} - 找到的下拉框元素
 */
async function waitForCollectionDropdown(timeout = 3000) {
  const startTime = Date.now();
  let lastLogTime = 0;

  while (Date.now() - startTime < timeout) {
    // 优先查找合集下拉框
    let el = document.querySelector('.collection-plugin-popover');

    if (el) {
      // 检查是否真正可见
      const isHidden = el.style.display === 'none' ||
                      el.style.visibility === 'hidden' ||
                      el.style.opacity === '0' ||
                      !el.offsetParent;

      if (!isHidden) {
        return el;
      }
    }

    // 如果没找到合集下拉框，等待一段时间再检查
    await delay(100);
  }

  return null;
}

/**
 * 选择地点
 * @param {string} locationName - 地点名称
 */
// async function selectLocation(locationName) {
//   console.log('选择地点:', locationName);

//   // 1. 直接查找地点输入框 input 元素
//   const locationInput = await findElement('.address-card-select input[type="text"]');
//   console.log('找到地点 input:', locationInput);

//   if (!locationInput) {
//     throw new Error('未找到地点输入框');
//   }

//   // 2. 聚焦并输入地点名称
//   locationInput.focus();
//   await delay(100);

//   // 清空并输入新地点
//   locationInput.value = '';
//   await simulateTyping(locationInput, locationName, 50);
//   console.log('地点名称输入完成');

//   // 3. 等待地点下拉框出现
//   console.log('等待地点下拉框出现...');
//   const dropdownEl = await waitForLocationDropdown(3000);

//   if (dropdownEl) {
//     console.log('地点下拉框已出现:', dropdownEl);

//     // 4. 找到并点击第一个选项
//     const options = dropdownEl.querySelectorAll('.d-grid-item, [class*="grid-item"]');
//     console.log('找到地点选项数量:', options.length);

//     if (options.length > 0) {
//       const firstOption = options[0];
//       console.log('点击第一个地点选项:', firstOption);

//       firstOption.click();
//       await delay(500);
//       console.log('地点选择完成');
//       return;
//     } else {
//       console.log('未找到地点选项');
//     }
//   } else {
//     console.log('未检测到地点下拉框');
//   }
// }

async function selectLocation(locationName) {
  log(`选择地点: ${locationName}`);

  const locationInput = await findElement('.address-card-select input[type="text"]');
  log('找到地点 input');

  if (!locationInput) {
    throw new Error('未找到地点输入框');
  }

  // 聚焦
  locationInput.focus();
  await delay(300);

  // 清空（用选中删除方式）
  locationInput.select();
  document.execCommand('delete');
  await delay(200);

  // 用真实键盘方式输入
  for (const char of locationName) {
    locationInput.dispatchEvent(new KeyboardEvent('keydown', {
      key: char,
      bubbles: true
    }));

    document.execCommand('insertText', false, char);

    locationInput.dispatchEvent(new Event('input', { bubbles: true }));

    locationInput.dispatchEvent(new KeyboardEvent('keyup', {
      key: char,
      bubbles: true
    }));

    await delay(120 + Math.random() * 80);
  }

  log('地点文字输入完成，等待下拉刷新...');
  await delay(800);

  // 等待 dropdown
  const dropdown = await waitForLocationDropdown(4000);

  if (!dropdown) {
    log('未检测到地点下拉框');
    // 尝试键盘方式作为回退
    log('尝试使用键盘方式选择地点...');
    simulateKeyPress('ArrowDown', locationInput);
    await delay(150);
    simulateKeyPress('Enter', locationInput);
    await delay(500);
    return;
  }

  log('下拉框元素已找到');

  // 选择第一个选项 - 尝试多种选择器
  const selectors = [
    '[role="option"]',
    '.d-grid-item',
    '[class*="grid-item"]',
    'li',
    '[class*="option"]',
    '[class*="item"]'
  ];

  let firstOption = null;
  for (const sel of selectors) {
    firstOption = dropdown.querySelector(sel);
    if (firstOption) {
      log(`使用选择器 "${sel}" 找到选项`);
      break;
    }
  }

  if (firstOption) {
    log(`点击第一个地点选项: ${firstOption.innerText || firstOption.textContent}`);
    firstOption.click();
    await delay(500);
    log('地点选择完成');
    return;
  }

  log('未找到可点击的地点选项，尝试键盘方式...');
  // 回退到键盘方式
  simulateKeyPress('ArrowDown', locationInput);
  await delay(150);
  simulateKeyPress('Enter', locationInput);
  await delay(500);
  log('键盘方式完成');
}


/**
 * 等待地点下拉框出现
 * @param {number} timeout - 超时时间（毫秒）
 * @returns {HTMLElement|null} - 找到的下拉框元素
 */
async function waitForLocationDropdown(timeout = 4000) {
  return new Promise(resolve => {
    const start = Date.now();
    let resolved = false;

    // 立即检查一次（防止下拉框已经存在）
    const checkNow = () => {
      const dropdowns = document.querySelectorAll(
        '.d-popover.d-dropdown, .d-dropdown-content, .address-card-dropdown, [class*="dropdown"][class*="address"]'
      );

      for (const dropdown of dropdowns) {
        // 检查是否可见且有内容
        const isHidden = dropdown.style.display === 'none' ||
                        dropdown.style.visibility === 'hidden' ||
                        dropdown.style.opacity === '0' ||
                        !dropdown.offsetParent;

        if (!isHidden && dropdown.innerText.trim().length > 0) {
          if (!resolved) {
            resolved = true;
            resolve(dropdown);
          }
          return dropdown;
        }
      }
      return null;
    };

    // 先立即检查
    const existingDropdown = checkNow();
    if (existingDropdown) {
      if (!resolved) {
        resolved = true;
        resolve(existingDropdown);
      }
      return;
    }

    const observer = new MutationObserver(() => {
      if (resolved) return;

      const found = checkNow();
      if (found) {
        resolved = true;
        observer.disconnect();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true  // 监听所有子树变化，包括嵌套元素
    });

    // 设置超时
    const timeoutId = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        observer.disconnect();
        resolve(null);
      }
    }, timeout);
  });
}


/**
 * 设置定时发布
 * @param {string} scheduledTime - 定时发布时间，格式：2026-02-11 15:15
 */
async function enableScheduledPublish(scheduledTime) {
  log(`设置定时发布: ${scheduledTime}`);

  // 1. 找到所有开关
  const allSwitches = document.querySelectorAll('.post-time-switch-container .custom-switch-wrapper');
  log(`找到开关数量: ${allSwitches.length}`);

  // 2. 找到包含"定时发布"文字的开关
  let targetSwitch = null;
  for (const switchWrapper of allSwitches) {
    const textContent = switchWrapper.querySelector('.custom-switch-text-content')?.textContent;
    if (textContent && textContent.includes('定时发布')) {
      // 找到 .d-switch-simulator 元素
      targetSwitch = switchWrapper.querySelector('.d-switch-simulator');
      log('找到定时发布开关');
      break;
    }
  }

  if (!targetSwitch) {
    throw new Error('未找到定时发布开关');
  }

  // 3. 检查当前状态
  const isSwitchedOn = targetSwitch.classList.contains('checked');
  log(`当前开关状态: ${isSwitchedOn ? '已开启' : '已关闭'}`);

  // 4. 如果未开启，则点击开关
  if (!isSwitchedOn) {
    log('点击开启定时发布...');
    targetSwitch.click();
    await delay(1000); // 等待渲染
  }

  // 5. 等待时间输入框出现
  log('等待时间输入框出现...');
  const timeInput = await findElement(SELECTORS.SCHEDULED_TIME_INPUT, 5000);
  log('找到时间输入框');

  // 6. 填写时间
  // 清空现有值
  timeInput.value = '';
  timeInput.focus();
  await delay(100);

  // 逐字符输入时间
  await simulateTyping(timeInput, scheduledTime, 30);
  await delay(500);

  // 7. 触发 change 事件
  timeInput.dispatchEvent(new Event('input', { bubbles: true }));
  timeInput.dispatchEvent(new Event('change', { bubbles: true }));

  log('定时发布设置完成');
}

// ============================================================================
// 核心填充逻辑
// ============================================================================

/**
 * 自动填充表单
 * @param {Object} data - 包含 config 和 images 的数据对象
 */
async function autoFillForm(data) {
  try {
    log('自动填充开始');

    const { config, images } = data;

    // ===== 步骤1: 批量上传图片 =====
    // 某些页面（如 ?target=image）需要先上传图片才会显示标题和正文表单
    if (images.length > 0) {
      log(`上传图片开始: 共 ${images.length} 张`);

      // 尝试找到上传区域，如果找到则使用拖拽方式上传
      let uploadArea = null;
      try {
        uploadArea = await findElement(SELECTORS.UPLOAD_AREA);
        log('找到上传区域，将使用拖拽方式');
      } catch (e) {
        log('未找到上传区域，将使用 input 方式');
      }

      if (uploadArea) {
        // 使用拖拽方式批量上传
        for (let i = 0; i < images.length; i++) {
          const imgData = images[i];
          log(`上传图片开始: 第 ${i + 1}/${images.length} 张 - ${imgData.name}`);

          try {
            await simulateImageDrop(imgData.dataUrl, imgData.name, imgData.type, uploadArea, i);
            log(`上传图片完成: 第 ${i + 1}/${images.length} 张`);

            // 图片之间设置间隔
            await delay(800 + Math.random() * 200);

          } catch (error) {
            log(`上传图片失败: 第 ${i + 1}/${images.length} 张 - ${error.message}`);
            await delay(500);
          }
        }
      } else {
        // 使用 input 方式批量上传
        await uploadImagesBatch(images);
        log('上传图片完成: 批量上传');
      }
    }

    // ===== 等待表单出现 =====
    // 上传图片后，需要等待标题和正文表单渲染出来
    log('等待表单元素出现...');
    await delay(2000);

    // ===== 步骤2: 填充标题 =====
    log('填充标题开始');
    const titleInput = await findElement(SELECTORS.TITLE_INPUT);
    log('找到标题输入框');
    await simulateTyping(titleInput, config.title, 30);
    log('填充标题完成');
    await delay(500);

    // ===== 步骤3: 填充正文 =====
    log('填充正文开始');
    const contentEl = await findElement(`${SELECTORS.CONTENT_CONTAINER}, ${SELECTORS.CONTENT_TEXTAREA}`);
    log('找到正文编辑器');

    await insertTextIntoEditor(config.content, contentEl);
    log('填充正文完成');
    await delay(500);

    // ===== 步骤4: 填充话题（如果有） =====
    if (config.topics && config.topics.trim()) {
      log('填充话题开始');
      await insertTopics(config.topics, contentEl);
      log('填充话题完成');
      await delay(500);
    }

    // ===== 步骤5: 选择合集（如果有） =====
    if (config.collection && config.collection && config.collection.trim()) {
      log('选择合集开始');
      await selectCollection(config.collection);
      log('选择合集完成');
      await delay(500);
    }

    // ===== 步骤6: 选择地点（如果有） =====
    if (config.location && config.location && config.location.trim()) {
      log('选择地点开始');
      await selectLocation(config.location);
      log('选择地点完成');
      await delay(500);
    }

    // ===== 步骤7: 设置定时发布（如果有） =====
    if (config.scheduledTime && config.scheduledTime.trim()) {
      log('设置定时发布开始');
      await enableScheduledPublish(config.scheduledTime);
      log('设置定时发布完成');
      await delay(500);
    }

    log('自动填充完成');
    return { success: true };

  } catch (error) {
    log(`自动填充失败: ${error.message}`);
    console.error('自动填充失败:', error);
    return { success: false, error: error.message };
  }
}

// ============================================================================
// 消息监听
// ============================================================================

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'AUTO_FILL_FORM') {
    log('收到自动填充请求');

    // 异步执行填充
    autoFillForm(request.data)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, error: error.message }));

    // 返回 true 表示异步响应
    return true;
  }

  return false;
});

// ============================================================================
// 页面加载完成提示
// ============================================================================

log('小红书发布助手 Content Script 已加载');
