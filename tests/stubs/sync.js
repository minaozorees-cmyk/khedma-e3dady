export const logOpen=()=>{}; export const finishDiag=()=>{}; export const flush=async()=>({state:'off'});
export const resultDiag=async()=>null; export const getFinishDiag=async()=>null;
export const enabled=()=>true; export const resultsFirst=async()=>globalThis.__RF;
export const staffApi=async(path,opts)=>{ const r=await globalThis.__REST(path,opts); return {ok:r.status<400,status:r.status,json:async()=>r.body}; };
export const staffAdmin=async()=>({ok:false}); export const resetPassword=async()=>({ok:false,reason:'nofn'});
export const pushMyMissed=async()=>({ok:false,reason:'nofn'});
export const changePassword=async()=>({ok:true}); export const myAssignedCount=async()=>3;
export const accountArchived=async()=>globalThis.__ARCH??null;
export const linkStatus=async()=>globalThis.__LINK??null;   // (v9.497)
// (v9.502) مواعيد الإصحاحات: الاختبار بيضبط globalThis.__ACC_ROWS (أو null = أوفلاين)
export const accessSyncTimes=async()=>globalThis.__ACC_ROWS??null; export const accessSyncCodes=async()=>null; export const serverNow=async()=>globalThis.__SERVER_NOW??null;   // (v9.571)
// (v9.505) ids الأسفار على السيرفر (جدول books): الاختبار بيضبط globalThis.__BOOKS_LIST (مصفوفة {id}) أو null = أوفلاين
export const booksList=async()=>globalThis.__BOOKS_LIST??null;
// (v9.516) booksGet للاختبارات: globalThis.__BOOKS_GET(id) (async) يرجّع {chapters,lib,qn} أو null
export const booksGet=async(id)=>typeof globalThis.__BOOKS_GET==='function'?globalThis.__BOOKS_GET(id):null;
// (v9.523) الثلاثة الأوائل: الاختبار بيضبط globalThis.__TOP3 (async ids → {bookId:[rows]} أو null أو يرمي خطأ)
export const top3Fetch=async(ids)=>typeof globalThis.__TOP3==='function'?globalThis.__TOP3(ids):null;
// (v9.549) الرصيد: globalThis.__COUPON (async id → رد أو null أو false)
export const couponFetch=async(id)=>typeof globalThis.__COUPON==='function'?globalThis.__COUPON(id):null;
