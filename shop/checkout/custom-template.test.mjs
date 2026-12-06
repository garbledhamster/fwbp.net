import test from 'node:test';import assert from 'node:assert/strict';
import {approvedTemplate,createConfiguredCustomPrint} from './custom-template.mjs';
const runtime={service:{},reserveUpload(){},reserveRender(){},consumeRender(){},composite(){},renders:{}};
test('checkout requires the exact independently verified template and explicit flag',()=>{
 assert.equal(createConfiguredCustomPrint({},runtime),null);
 const env={CUSTOMER_ART_CHECKOUT_ENABLED:'true',CUSTOMER_ART_TEMPLATE_JSON:JSON.stringify(approvedTemplate)};
 assert.deepEqual([approvedTemplate.widthPixels,approvedTemplate.heightPixels,approvedTemplate.minDpi],[2400,3200,200]);
 assert.ok(createConfiguredCustomPrint(env,runtime));
 env.CUSTOMER_ART_TEMPLATE_JSON=JSON.stringify({...approvedTemplate,widthPixels:1800,heightPixels:2400,minDpi:150});
 assert.equal(createConfiguredCustomPrint(env,runtime),null);
 env.CUSTOMER_ART_TEMPLATE_JSON=JSON.stringify({...approvedTemplate,widthPixels:3600});
 assert.equal(createConfiguredCustomPrint(env,runtime),null);
});
