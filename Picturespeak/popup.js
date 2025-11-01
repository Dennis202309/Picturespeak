// 存储播报状态和语言设置
let isSpeaking = true;
let currentLanguage = "en"; // 默认英语
const statusElement = document.getElementById('status');
const toggleButton = document.getElementById('toggleBtn');
const languageSelect = document.getElementById('languageSelect');

// 多语言支持
const uiText = {
  en: {
    pause: "Pause",
    resume: "Resume",
    waiting: "Extension activated, waiting for images to load"
  },
  zh: {
    pause: "暂停播报",
    resume: "恢复播报",
    waiting: "扩展已激活，等待图像加载"
  }
};

// 初始化状态显示
function updateStatus() {
  chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
    chrome.tabs.sendMessage(tabs[0].id, {action: "getStatus"}, function(response) {
      if (response && response.status) {
        statusElement.textContent = response.status;
      } else {
        statusElement.textContent = uiText[currentLanguage].waiting;
      }
    });
  });
}

// 切换播报状态
function toggleSpeaking() {
  isSpeaking = !isSpeaking;
  toggleButton.textContent = isSpeaking ? uiText[currentLanguage].pause : uiText[currentLanguage].resume;
  
  chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: "toggleSpeaking",
      speaking: isSpeaking
    });
  });
}

// 切换语言
function changeLanguage() {
  currentLanguage = languageSelect.value;
  
  // 更新UI文本
  toggleButton.textContent = isSpeaking ? uiText[currentLanguage].pause : uiText[currentLanguage].resume;
  
  // 发送消息到content script更新语言
  chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: "changeLanguage",
      language: currentLanguage
    });
  });
  
  // 更新状态显示
  updateStatus();
}

// 初始化
document.addEventListener('DOMContentLoaded', function() {
  // 获取当前语言设置
  chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
    chrome.tabs.sendMessage(tabs[0].id, {action: "getLanguage"}, function(response) {
      if (response && response.language) {
        currentLanguage = response.language;
        languageSelect.value = currentLanguage;
        toggleButton.textContent = isSpeaking ? uiText[currentLanguage].pause : uiText[currentLanguage].resume;
      }
      updateStatus();
    });
  });
  
  // 设置按钮点击事件
  toggleButton.addEventListener('click', toggleSpeaking);
  
  // 设置语言选择事件
  languageSelect.addEventListener('change', changeLanguage);
});