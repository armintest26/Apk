// ===== إعدادات الربط =====
// الرابط لازم يكون رابط النشر (Deploy) اللي بينتهي بـ /exec
// وإعدادات النشر: Execute as: Me | Who has access: Anyone
// أي تعديل في Code.gs لازم تعملي له Deploy جديد بـ "New version" والرابط ده يفضل نفسه
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbw_2Hhac3HWLEP6YU1GXzF5YfbfWFbb_RSrnc8EJ3n4i7tr6zsjaDGQ8f-GMxIgiyhR6g/exec',
  POLL_SECONDS: 15   // كل كام ثانية صفحة الإدارة تشيك على حجوزات جديدة
};

// تحذير لو الرابط غلط (غالباً بيحصل لما ينسخوا رابط الشيت بدل رابط الـ Deploy)
(function () {
  const u = window.APP_CONFIG && window.APP_CONFIG.API_URL;
  if (!u || !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(\?|$)/.test(u)) {
    console.error('⚠️ API_URL لازم يكون رابط Deploy بينتهي بـ /exec');
  }
})();
