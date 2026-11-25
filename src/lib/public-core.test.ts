import assert from 'node:assert/strict';
import test from 'node:test';
import { NAV_ITEMS, isFocusRoute } from './navigation';
import { buildHomeOverview } from './home-overview';
import { parseDigitalAssetSource } from './digital-asset-api';

test('public core has only approved destinations and content sources',{skip:process.env.YINGZAO_BUILD_PROFILE==='private'},()=>{
 assert.ok(NAV_ITEMS.some(item=>item.href==='/videos'));
 assert.ok(!NAV_ITEMS.some(item=>['/consulting','/creative'].includes(item.href)));
 assert.equal(isFocusRoute('/videos/example'),true);
 assert.deepEqual(buildHomeOverview({videos:[],prompts:[],articles:[],jobs:[]}),{updates:[],continueItems:[],jobs:[]});
 assert.deepEqual(parseDigitalAssetSource({type:'prompt-result',promptId:'p',resultId:'r'}),{type:'prompt-result',promptId:'p',resultId:'r'});
 assert.throws(()=>parseDigitalAssetSource({type:'creative-preview',projectId:'p',itemId:'i'}));
});
