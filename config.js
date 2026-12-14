// ===== إعدادات الربط =====
// الرابط لازم يكون رابط النشر (Deploy) اللي بينتهي بـ /exec
// وإعدادات النشر: Execute as: Me | Who has access: Anyone
// أي تعديل في Code.gs لازم تعملي له Deploy جديد بـ "New version" والرابط ده يفضل نفسه
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbwHg57XShci0YxcCVAhq8RVqo_3dSaK-6FpzBdnsLoW11S-Df7gODrUfOyGJpQITePpxw/exec',
  POLL_SECONDS: 15   // كل كام ثانية صفحة الإدارة تشيك على حجوزات جديدة
};
