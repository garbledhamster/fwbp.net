import test from 'node:test';import assert from 'node:assert/strict';
import {approvedTemplate,createConfiguredCustomPrint} from './custom-template.mjs';
const runtime={service:{},reserveUpload(){},reserveRender(){},consumeRender(){},composite(){},renders:{}};
test('checkout requires the exact independently verified template and explicit flag',()=>{
 assert.equal(createConfiguredCustomPrint({},runtime),null);
 const env={CUSTOMER_ART_CHECKOUT_ENABLED:'true',CUSTOMER_ART_TEMPLATE_JSON:JSON.stringify(approvedTemplate)};
 assert.ok(createConfiguredCustomPrint(env,runtime));
 env.CUSTOMER_ART_TEMPLATE_JSON=JSON.stringify({...approvedTemplate,widthPixels:3600});
 assert.equal(createConfiguredCustomPrint(env,runtime),null);
});
