// ===== إعدادات الربط =====
// الرابط لازم يكون رابط النشر (Deploy) اللي بينتهي بـ /exec
// وإعدادات النشر: Execute as: Me | Who has access: Anyone
// أي تعديل في Code.gs لازم تعملي له Deploy جديد بـ "New version" والرابط ده يفضل نفسه
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxcaIqzQS834d_k6CfVmNnBYR4udpP45V5Su118_aTAbS2wGq_yxgevSaOmfJQG7pIz6A/exec',
  POLL_SECONDS: 15   // كل كام ثانية صفحة الإدارة تشيك على حجوزات جديدة
};

// تحذير لو الرابط غلط (غالباً بيحصل لما ينسخوا رابط الشيت بدل رابط الـ Deploy)
(function () {
  const u = window.APP_CONFIG && window.APP_CONFIG.API_URL;
  if (!u || !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(\?|$)/.test(u)) {
    console.error('⚠️ API_URL لازم يكون رابط Deploy بينتهي بـ /exec');
  }
})();
