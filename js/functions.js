// أسماء الـEdge Functions كما تظهر في روابطها في Supabase: .../functions/v1/<الاسم>
// Supabase أحياناً يولّد اسماً عشوائياً للرابط (مثل hyper-handler) ولا يتغيّر لو غيّرت الاسم المعروض.
// لو الرابط عندك مختلف عن الاسم، اكتب هنا الجزء الأخير من الرابط الفعلي بالظبط (بدون / وبحروف صغيرة).
// الافتراضي (لو دوالك اتنشرت بنفس الأسماء): ما تغيّرش حاجة.
export const FN = {
  'restore': 'clever-function', // (v9.545) الاسم المعروض في الداشبورد "restore" لكن الـslug الحقيقي للرابط "clever-function" (Supabase ما بيغيّرش الـslug لما تغيّر الاسم المعروض)
  'reset-password': 'dynamic-handler', // (v9.558) الـslug الحقيقي للرابط
  'staff-admin': 'clever-service',
  'push-send': 'push-send',          // (v9.45) الإشعارات الفعلية
  'name-check': 'name-check',        // (v9.525) بوابة التسجيل المكرر (نفس الاسم+الصف) بموافقة المالك
};
