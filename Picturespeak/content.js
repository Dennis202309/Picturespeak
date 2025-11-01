// 全局变量
let isSpeaking = true; // 控制是否播报
let processedImages = new Set(); // 存储已处理的图片URL
let currentStatus = "Ready";
let isOfflineMode = false; // 离线模式标志
let currentLanguage = "en"; // 默认语言为英语 (en: 英语, zh: 中文)

// 语音选择缓存
let voicesByLang = { en: null, zh: null };

// 按语言选择最合适的语音
function pickVoice(langKey) {
    const voices = window.speechSynthesis.getVoices() || [];
    if (voices.length === 0) return null;

    // 优先 en-US / zh-CN
    const preferredTag = langKey === 'en' ? 'en-us' : 'zh-cn';
    const preferred = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(preferredTag));
    if (preferred) return preferred;

    // 其次任意 en* / zh*
    const prefix = langKey === 'en' ? 'en' : 'zh';
    const any = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(prefix));
    return any || voices[0];
}

// 声音列表加载时预取
window.speechSynthesis.onvoiceschanged = () => {
    voicesByLang.en = pickVoice('en');
    voicesByLang.zh = pickVoice('zh');
};

// 多语言支持
// 顶部：languages 配置
const languages = {
  en: {
    ready: "Ready",
    analyzing: "Analyzing image: ",
    skippedBase64: "Skipped base64 encoded image",
    invalidUrl: "Invalid image URL format",
    processingError: "Error processing image: ",
    offlineMode: "Switched to offline mode",
    // 加强提示，确保英文输出
    imagePrompt: "Describe this image in English only, in one concise sentence (≤15 words). Return only the sentence.",
    defaultDesc: "This is a web image"
  },
  zh: {
    ready: "准备就绪",
    analyzing: "正在分析图片: ",
    skippedBase64: "跳过base64编码的图片",
    invalidUrl: "图片URL格式不正确",
    processingError: "处理图片时出错: ",
    offlineMode: "已切换到离线模式",
    imagePrompt: "请仅用中文、用一句简洁的话描述图片的核心内容（≤30字），只返回这句话。",
    defaultDesc: "这是一张网页图片"
  }
}

// 生成简单的图片描述（离线模式使用）
function generateSimpleDescription(imgElement) {
  // 根据当前语言选择前缀文本
  const prefix = currentLanguage === 'en' ? 
    { alt: "Image shows: ", title: "Image title: ", filename: "Image filename: " } : 
    { alt: "图片显示: ", title: "图片标题: ", filename: "图片文件名: " };
  
  // 尝试从图片的alt属性、title属性或文件名获取信息
  if (imgElement.alt && imgElement.alt.trim() !== '') {
    return `${prefix.alt}${imgElement.alt}`;
  }
  
  if (imgElement.title && imgElement.title.trim() !== '') {
    return `${prefix.title}${imgElement.title}`;
  }
  
  // 从URL中提取文件名
  try {
    const url = new URL(imgElement.src);
    const pathParts = url.pathname.split('/');
    const fileName = pathParts[pathParts.length - 1];
    if (fileName) {
      return `${prefix.filename}${decodeURIComponent(fileName)}`;
    }
  } catch (e) {
    // URL解析错误，忽略
  }
  
  // 如果没有有用的信息，返回默认描述
  return languages[currentLanguage].defaultDesc;
}

// 处理单个图片
async function processImage(img) {
  if (!img.src || !isSpeaking) return; // 如果没有src或暂停播报则跳过
  
  // 避免重复处理同一图片（按语言区分）
  const imgKey = `${img.src}|${currentLanguage}`;
  if (processedImages.has(imgKey)) return;
  processedImages.add(imgKey);
  
  try {
    // 检查图片URL是否有效
    let imageUrl = img.src;
    
    // 检查URL是否为相对路径，如果是则转换为绝对路径
    if (imageUrl.startsWith('/')) {
      imageUrl = window.location.origin + imageUrl;
    }
    
    // 检查URL是否为data:URL (base64编码的图片)
    if (imageUrl.startsWith('data:')) {
      console.log(languages[currentLanguage].skippedBase64);
      currentStatus = languages[currentLanguage].skippedBase64;
      return;
    }

    // 检查URL是否为有效的HTTP/HTTPS URL
    if (!imageUrl.startsWith('http://') && !imageUrl.startsWith('https://')) {
      console.log(languages[currentLanguage].invalidUrl, imageUrl);
      currentStatus = languages[currentLanguage].invalidUrl;
      return;
    }

    console.log('Processing image:', imageUrl.substring(0, 100) + '...');
    currentStatus = `${languages[currentLanguage].analyzing}${imageUrl.substring(0, 30)}...`;
    let imgDesc = '';
    
    // 始终先尝试 API，失败才按图片降级（不再开启全局离线）
    try {
      // 构建API请求体（使用当前语言的提示）
      const requestBody = {
        model: "glm-4v",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: languages[currentLanguage].imagePrompt },
              { type: "image_url", image_url: { url: imageUrl } }
            ]
          }
        ],
        stream: false
      };
      
      console.log('尝试API调用...');
      
      // 设置超时
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10秒超时
      
      // 调用智谱GLM-4V-Flash API生成图片描述（中文）
      const response = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer 2702f6a0a46a4b11a49055ed0400c935.yZUBYFdD35PqOEH6' // 替换成你的智谱API密钥
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      // 检查响应状态
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`API请求失败: ${response.status} ${response.statusText}`, errorText);
        throw new Error(`API请求失败: ${response.status} ${response.statusText}`);
      }
      
      // 解析JSON响应
      const data = await response.json();
      
      // 检查API返回的数据格式是否正确
      if (!data) {
        throw new Error('API返回数据为空');
      }
      
      if (data.error) {
        throw new Error(`API错误: ${data.error.message || JSON.stringify(data.error)}`);
      }
      
      if (!data.choices || !Array.isArray(data.choices) || data.choices.length === 0) {
        throw new Error('API返回数据中没有choices数组或数组为空');
      }
      
      const choice = data.choices[0];
      if (!choice.message) {
        throw new Error('API返回数据中没有message字段');
      }
      
      // 安全地获取图片描述
      imgDesc = choice.message.content || languages[currentLanguage].defaultDesc;
      console.log('获取到的图片描述:', imgDesc);
    } catch (apiError) {
      console.error('API调用失败:', apiError);
      imgDesc = generateSimpleDescription(img);
      showNotification(languages[currentLanguage].offlineMode, 3000);
    }

    // 如果已暂停播报，则不播放
    if (!isSpeaking) return;

    // 把描述转成语音播出来（按语言切换 + 明确绑定 voice）
    const utterance = new SpeechSynthesisUtterance(imgDesc);
    utterance.lang = currentLanguage === "en" ? "en-US" : "zh-CN";

    // 若缓存里没有就临时挑选
    const voice = voicesByLang[currentLanguage] || pickVoice(currentLanguage);
    if (voice) {
        utterance.voice = voice;
    }

    speechSynthesis.speak(utterance);

    // 更新状态（按语言）
    const statusPrefix = currentLanguage === "en" ? "Played: " : "已播报: ";
    currentStatus = `${statusPrefix}${imgDesc}`;

    // 如果图片没有alt属性，添加生成的描述作为alt
    if (!img.alt || img.alt.trim() === '') {
      img.alt = imgDesc;
    }
    
  } catch (error) {
    console.error(`处理图片失败:`, error);
    currentStatus = `处理图片时出错: ${error.message}`;
    
    // 显示错误通知
    if (typeof showNotification === 'function') {
      showNotification(`处理图片时出错: ${error.message}`, 3000);
    }
  }
}

// 处理页面上的所有图片
async function processAllImages() {
    const allImages = document.querySelectorAll('img');
  currentStatus = currentLanguage === "en"
    ? `Found ${allImages.length} images`
    : `发现 ${allImages.length} 张图片`;
  
  // 批量处理图片，避免同时发送太多请求
  const batchSize = 3;
  for (let i = 0; i < allImages.length; i += batchSize) {
    if (!isSpeaking) break; // 如果暂停播报则停止处理
    
    const batch = Array.from(allImages).slice(i, i + batchSize);
    await Promise.all(batch.map(img => processImage(img)));
  }
}

// 监听来自popup的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "getStatus") {
    sendResponse({status: currentStatus});
  } else if (message.action === "toggleSpeaking") {
    isSpeaking = message.speaking;
    if (isSpeaking) {
      processAllImages();
    } else {
      window.speechSynthesis.cancel();
      currentStatus = currentLanguage === "en" ? "Paused" : "已暂停播报";
    }
    sendResponse({success: true});
  } else if (message.action === "changeLanguage") {
    currentLanguage = message.language;
    processedImages.clear(); // 允许同一图片按新语言重生成
    currentStatus = languages[currentLanguage].ready;
    console.log(`Language changed to: ${currentLanguage}`);
    window.speechSynthesis.cancel();
    // 尝试预选当前语言的 voice
    voicesByLang[currentLanguage] = pickVoice(currentLanguage);
    sendResponse({success: true});
  } else if (message.action === "getLanguage") {
    sendResponse({language: currentLanguage});
  }
  return true; // 保持消息通道开放，支持异步响应
});

// 记录右键点击时间，用于检测双击
let lastRightClickTime = 0;
let currentHoverImage = null;

// 添加鼠标事件处理
function setupHoverListeners() {
  const allImages = document.querySelectorAll('img');
  
  // 为所有图片添加事件监听
  allImages.forEach(img => {
    // 鼠标悬停事件
    img.addEventListener('mouseenter', () => {
      // 记录当前悬停的图片
      currentHoverImage = img;
    });
    
    // 鼠标离开事件
    img.addEventListener('mouseleave', () => {
      currentHoverImage = null;
    });
  });
  
  // 监听全局右键点击事件
  document.addEventListener('contextmenu', (event) => {
    // 如果当前有悬停的图片
    if (currentHoverImage) {
      const now = new Date().getTime();
      if (now - lastRightClickTime < 500) {
        // 双击右键 - 停止播报
        isSpeaking = false;
        window.speechSynthesis.cancel();
        currentStatus = currentLanguage === "en" ? "Stopped" : "已停止播报";
        const stopMsg = currentLanguage === "en" ? "Stopped speaking" : "已停止播报";
        showNotification(stopMsg, 2000);
        event.preventDefault();
      } else {
        // 单击右键 - 开始播报
        isSpeaking = true;
        processImage(currentHoverImage);
        const startMsg = currentLanguage === "en" ? "Started speaking image description" : "开始播报图片描述";
        showNotification(startMsg, 2000);
        event.preventDefault();
      }
      lastRightClickTime = now;
    }
  });
  
  // 监听DOM变化，为新添加的图片添加悬停事件
  const observer = new MutationObserver(mutations => {
    mutations.forEach(mutation => {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach(node => {
          // 检查新添加的节点是否为图像
          if (node.nodeName === 'IMG') {
            node.addEventListener('mouseenter', () => {
              currentHoverImage = node;
            });
            node.addEventListener('mouseleave', () => {
              if (currentHoverImage === node) {
                currentHoverImage = null;
              }
            });
          }
          // 检查新添加的节点内部是否包含图像
          if (node.querySelectorAll) {
            const images = node.querySelectorAll('img');
            images.forEach(img => {
              img.addEventListener('mouseenter', () => {
                currentHoverImage = img;
              });
              img.addEventListener('mouseleave', () => {
                if (currentHoverImage === img) {
                  currentHoverImage = null;
                }
              });
            });
          }
        });
      }
    });
  });
  
  // 配置观察器
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

// 显示临时通知
function showNotification(message, duration) {
  // 创建通知元素
  const notification = document.createElement('div');
  notification.textContent = message;
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background-color: rgba(0, 0, 0, 0.7);
    color: white;
    padding: 10px 15px;
    border-radius: 4px;
    z-index: 9999;
    font-family: 'Microsoft YaHei', sans-serif;
    font-size: 14px;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
  `;
  
  // 添加到页面
  document.body.appendChild(notification);
  
  // 设置定时器，自动移除通知
  setTimeout(() => {
    notification.style.opacity = '0';
    notification.style.transition = 'opacity 0.5s';
    setTimeout(() => {
      document.body.removeChild(notification);
    }, 500);
  }, duration);
}

// 页面加载完成后执行
document.addEventListener('DOMContentLoaded', async () => {
  currentStatus = "开始分析页面图片";
  // 设置鼠标悬停事件监听
  setupHoverListeners();
  // 初始分析页面图片（可选，如果只想在悬停时处理，可以注释掉下面这行）
  // await processAllImages();
});

// 确保在页面完全加载后也设置事件监听
window.addEventListener('load', () => {
  setupHoverListeners();
});