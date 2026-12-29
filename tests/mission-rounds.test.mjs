import assert from 'node:assert';
import {roundsHtml,ownerRoundsHtml} from '../modules/me/goals.js';
const h=roundsHtml([{mission:'score',round:2,need:10,have:4,coupons:5}]); assert.ok(h.includes('width:40%')&&h.includes('4 من 10'));
assert.ok(roundsHtml([{mission:'book',round:1,need:1,have:3,coupons:5}]).includes('انتظار الاعتماد'));
assert.equal(roundsHtml(null),'');
const o=ownerRoundsHtml({cfg:{},ready:[{name:'<x>',mission:'chapters',round:1,need:3,have:3,coupons:2}]}); assert.ok(o.includes('rdOk')&&!o.includes('<x>'));
console.log('ok');
